import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { CdpConnection } from './cdp.mjs';
import { defaultTheme, themeIdPattern, type ActiveTheme, type ThemeOption } from './theme-assets.mjs';
import { installPicker, pickerBinding, pickerWorld, type PickerRequest, type PickerState } from './theme-picker.mjs';
import { installWallpaperRenderer, syncBrowserWallpaperMask, syncThemeBodyMarker, type StagedWallpaper } from './wallpaper-renderer.mjs';

interface TargetInfo {
  targetId: string;
  type: string;
  url: string;
}

interface ThemePage {
  sessionId: string;
  prepared: boolean;
  navigation: number;
  sheetId?: string;
  appliedTheme?: ActiveTheme;
  themeReady?: boolean;
  wallpaper?: string;
  pickerContext?: number;
  pickerState?: PickerState;
  frames: Map<string, string>;
}

interface Evaluation {
  result: { value?: unknown };
  exceptionDetails?: object;
}

interface Frame {
  id: string;
  url: string;
  mimeType?: string;
  unreachableUrl?: string;
}

interface FrameTree {
  frame: Frame;
  childFrames?: FrameTree[];
}

interface SyncResult {
  ready: number;
  hubTargets: number;
  poster?: string;
  error?: string;
}

export function isHubUrl(value: string): boolean {
  const url = URL.parse(value);
  return (url?.protocol === 'https:' || url?.protocol === 'http:')
    && url.hostname === '127.0.0.1'
    && url.port !== '' && url.port !== '0'
    && url.username === '' && url.password === '';
}

export const hubDocument = `(() => {
  const body = document.body;
  if (!body || !document.getElementById('root')) return false;
  const sameOriginPath = (value, pattern) => {
    if (typeof value !== 'string' || !value) return false;
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin && pattern.test(url.pathname);
    } catch {
      return false;
    }
  };
  const hasStandaloneBody = Boolean(
    document.body?.classList.contains('theme-standalone') ||
    body.hasAttribute('data-agy-theme')
  );
  const mainScriptPattern = /^\\/(?:assets\\/)?main(?:[.-][^\\/]+)?\\.js$/i;
  const hubStylePattern = /^\\/(?:assets\\/)?(?:jetbox|compiled_tailwind)(?:[.-][^\\/]+)?\\.css$/i;
  const hasHubScript = Array.from(document.scripts).some((script) => sameOriginPath(script.src, mainScriptPattern));
  const hasHubStyle = Array.from(document.styleSheets).some((sheet) => sameOriginPath(sheet.href, hubStylePattern))
    || Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]'))
      .some((link) => sameOriginPath(link.getAttribute('href'), hubStylePattern));
  const hasHostPreload = Boolean(globalThis.electronNative || globalThis.sshRemote);
  const hasHubUi = Boolean(document.querySelector(
    '[data-testid="sidebar-navigation-items"], [data-testid="conversation-view"], [data-testid="agent-input-box"], '
    + '[data-testid="home-greeting"], [data-testid="title-menu-bar"], .agy-shell, .agy-inset-shell, .onboarding-shell, '
    + 'a[href="/customizations"]'
  ));
  if (hasStandaloneBody && hasHubScript && hasHubStyle) return true;
  if (hasHostPreload && (hasStandaloneBody || hasHubUi || hasHubScript || hasHubStyle)) return true;
  return false;
})()`;

const syncTitleBarOverlayExpression = `(() => {
  try {
    const api = window.electronNative;
    if (!api || typeof api.setTitleBarOverlay !== 'function' || api.customWindowControls === true || !document.body) return;
    const toHex = (value) => {
      const probe = document.createElement('div');
      probe.style.color = value;
      document.body.appendChild(probe);
      const computed = getComputedStyle(probe).color;
      probe.remove();
      if (!computed) return '';
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d');
      if (!context) return '';
      context.fillStyle = computed;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      if (a === 0) return '';
      return '#' + [r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('');
    };
    const color = toHex('var(--sidebar)') || toHex('var(--background)');
    const symbolColor = toHex('var(--secondary-foreground)') || toHex('var(--foreground)');
    if (color && symbolColor) void Promise.resolve(api.setTitleBarOverlay({ color, symbolColor })).catch(() => undefined);
  } catch {}
})()`;

async function decodeWallpaper(mediaType: string, encoded: string): Promise<string> {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let offset = 0; offset < binary.length; offset += 1) bytes[offset] = binary.charCodeAt(offset);
  const url = URL.createObjectURL(new Blob([bytes], { type: mediaType }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return url;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function readRequest(payload: unknown): PickerRequest | undefined {
  if (typeof payload !== 'string' || payload.length > 27_000) return;
  try {
    const value = JSON.parse(payload) as Record<string, unknown>;
    if (typeof value?.ticket !== 'string' || !/^[a-f\d-]{36}$/.test(value.ticket)) return;
    const { action, ticket, id, address, kind } = value;
    if (action === 'scan') return { action, ticket };
    if ((action === 'select' || action === 'import' || action === 'delete' || action === 'restore')
      && typeof id === 'string' && themeIdPattern.test(id)) {
      return { action, ticket, id };
    }
    if (action === 'address' && typeof address === 'string' && address.length <= 4096
      && (kind === undefined || kind === 'image' || kind === 'video' || kind === 'web')) {
      return { action, ticket, address, kind };
    }
  } catch {
    return undefined;
  }
}

function findFrame(tree: FrameTree, id: string): Frame | undefined {
  if (tree.frame.id === id) return tree.frame;
  for (const child of tree.childFrames ?? []) {
    const found = findFrame(child, id);
    if (found) return found;
  }
}

export class ThemeSession {
  #pages = new Map<string, ThemePage>();
  #installPicker: string;
  #allowedIds: Set<string>;

  constructor(
    private readonly pipe: CdpConnection,
    choices: ThemeOption[],
    private readonly pickerCss: string,
    onRequest: (request: PickerRequest) => void,
  ) {
    this.#allowedIds = new Set(choices.map(({ id }) => id));
    this.#installPicker = `(${installPicker.toString()}).bind(null,${JSON.stringify(choices)},${JSON.stringify(defaultTheme.id)})`;
    pipe.onEvent = ({ method, params, sessionId }) => {
      if (method === 'Target.detachedFromTarget') {
        for (const [targetId, page] of this.#pages) {
          if (page.sessionId === params?.sessionId) this.#pages.delete(targetId);
          for (const [frameId, frameSession] of page.frames) {
            if (frameSession === params?.sessionId) page.frames.delete(frameId);
          }
        }
        return;
      }
      const page = [...this.#pages.values()].find((candidate) => candidate.sessionId === sessionId);
      if (!page) return;
      if (method === 'Target.attachedToTarget') {
        const target = params?.targetInfo as TargetInfo | undefined;
        if (target?.type === 'iframe' && typeof params?.sessionId === 'string') {
          page.frames.set(target.targetId, params.sessionId);
        }
      }
      if (method === 'Page.frameNavigated') {
        const frame = params?.frame as { parentId?: string } | undefined;
        if (!frame || frame.parentId) return;
        page.navigation += 1;
        page.sheetId = undefined;
        page.themeReady = false;
        page.appliedTheme = undefined;
        page.wallpaper = undefined;
        page.pickerContext = undefined;
        page.pickerState = undefined;
      }
      if (method === 'CSS.styleSheetRemoved' && page.sheetId === params?.styleSheetId) {
        page.sheetId = undefined;
        page.themeReady = false;
      }
      if (method === 'Runtime.bindingCalled' && params?.name === pickerBinding
        && page.pickerContext === params.executionContextId && page.pickerState) {
        const request = readRequest(params.payload);
        if (!request) return;
        const { imported, discovery, hiddenBuiltIns } = page.pickerState;
        if (request.action === 'select' || request.action === 'delete') {
          const available = this.#allowedIds.has(request.id)
            ? !hiddenBuiltIns.includes(request.id)
            : imported.some(({ id }) => id === request.id);
          if (!available || (request.action === 'delete' && request.id === defaultTheme.id)) return;
        }
        if (request.action === 'restore'
          && (!this.#allowedIds.has(request.id) || !hiddenBuiltIns.includes(request.id))) return;
        if (request.action === 'import' && !discovery?.options.some(({ id }) => id === request.id)) return;
        onRequest(request);
      }
    };
  }

  async sync(theme: ActiveTheme | undefined, state: PickerState, capture?: { preview?: string }): Promise<SyncResult> {
    const { targetInfos } = await this.pipe.send<{ targetInfos: TargetInfo[] }>('Target.getTargets');
    const targets = targetInfos.filter(({ type, url }) => type === 'page' && isHubUrl(url));
    const activeIds = new Set(targets.map(({ targetId }) => targetId));
    await Promise.all([...this.#pages].map(async ([targetId, page]) => {
      if (activeIds.has(targetId)) return;
      this.#pages.delete(targetId);
      await this.pipe.send('Target.detachFromTarget', { sessionId: page.sessionId }).catch(() => undefined);
    }));
    const results = await Promise.allSettled(targets.map(({ targetId }) => this.#syncPage(targetId, theme, state, capture)));
    const ready = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
    const failure = results.find((result) => result.status === 'rejected');
    return {
      ready: ready.length,
      hubTargets: targets.length,
      poster: ready.find((result) => result.poster)?.poster,
      error: failure?.reason instanceof Error ? failure.reason.message : undefined,
    };
  }

  async #syncPage(
    targetId: string, theme: ActiveTheme | undefined, state: PickerState, capture?: { preview?: string },
  ): Promise<{ poster?: string } | undefined> {
    let page = this.#pages.get(targetId);
    if (!page) {
      const { sessionId } = await this.pipe.send<{ sessionId: string }>('Target.attachToTarget', {
        targetId, flatten: true,
      });
      page = { sessionId, prepared: false, navigation: 0, frames: new Map() };
      this.#pages.set(targetId, page);
    }
    if (page.themeReady && page.appliedTheme === theme && page.pickerState === state) return {};

    const { sessionId } = page;
    const { result } = await this.pipe.send<Evaluation>('Runtime.evaluate', {
      expression: hubDocument,
      returnByValue: true,
    }, sessionId);
    if (result.value !== true) return;

    if (!page.prepared) {
      await this.pipe.send('Page.enable', undefined, sessionId);
      await this.pipe.send('DOM.enable', undefined, sessionId);
      await this.pipe.send('CSS.enable', undefined, sessionId);
      await this.pipe.send('Runtime.enable', undefined, sessionId);
      await this.pipe.send('Runtime.addBinding', { name: pickerBinding, executionContextName: pickerWorld }, sessionId);
      await this.pipe.send('Target.setAutoAttach', {
        autoAttach: true, waitForDebuggerOnStart: false, flatten: true,
        filter: [{ type: 'iframe' }, { exclude: true }],
      }, sessionId).catch(() => undefined);
      page.prepared = true;
    }
    const navigation = page.navigation;
    const { frameTree: { frame } } = await this.pipe.send<{ frameTree: FrameTree }>(
      'Page.getFrameTree', undefined, sessionId,
    );
    if (!isHubUrl(frame.url) || page.navigation !== navigation) return;

    const contextId = page.pickerContext ?? (await this.pipe.send<{ executionContextId: number }>(
      'Page.createIsolatedWorld', { frameId: frame.id, worldName: pickerWorld }, sessionId,
    )).executionContextId;
    if (page.navigation !== navigation) return;
    page.pickerContext = contextId;
    let poster: string | undefined;
    if (!page.themeReady || page.appliedTheme !== theme) {
      poster = await this.#setTheme(page, frame, contextId, theme, capture);
      if (page.navigation !== navigation) return;
      page.themeReady = true;
      page.appliedTheme = theme;
    }
    if (page.pickerState !== state) {
      try {
        const serialized = JSON.stringify({
          ...state,
          imported: page.pickerState?.imported === state.imported ? undefined : state.imported,
          discovery: page.pickerState?.discovery === state.discovery ? undefined : state.discovery,
        });
        const expression = page.pickerState
          ? `globalThis.__antigravitySkinSync?.(${serialized})`
          : `typeof ${pickerBinding} === 'function' && ${this.#installPicker}(${serialized},${JSON.stringify(pickerBinding)},${JSON.stringify(this.pickerCss)})`;
        const { result: picker } = await this.pipe.send<Evaluation>('Runtime.evaluate', {
          expression, contextId, returnByValue: true,
        }, sessionId);
        if (picker.value !== true || page.navigation !== navigation) throw new Error('主题菜单连接已失效。');
        page.pickerState = state;
      } catch (error) {
        page.pickerContext = undefined;
        page.pickerState = undefined;
        throw error;
      }
    }
    if (this.#pages.get(targetId) === page) return { poster };
  }

  async #evaluate<Value>(expression: string, contextId: number, sessionId: string): Promise<Value | undefined> {
    const { result, exceptionDetails } = await this.pipe.send<Evaluation>('Runtime.evaluate', {
      expression, contextId, awaitPromise: true, returnByValue: true,
    }, sessionId);
    if (exceptionDetails) throw new Error('Antigravity 无法加载主题壁纸。');
    return result.value as Value | undefined;
  }

  async #checkWebFrame(page: ThemePage, id: string, source: string, local: boolean): Promise<void> {
    const { sessionId } = page;
    const { root } = await this.pipe.send<{ root: { nodeId: number } }>('DOM.getDocument', { depth: 0 }, sessionId);
    const { nodeId } = await this.pipe.send<{ nodeId: number }>('DOM.querySelector', {
      nodeId: root.nodeId, selector: `[data-antigravity-skin-wallpaper-frame="${id}"]`,
    }, sessionId);
    const { node: { frameId } } = await this.pipe.send<{ node: { frameId?: string } }>(
      'DOM.describeNode', { nodeId, depth: 0 }, sessionId,
    );
    let frame: Frame | undefined;
    if (frameId) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const frameSession = page.frames.get(frameId) ?? sessionId;
        const tree = await this.pipe.send<{ frameTree: FrameTree }>('Page.getFrameTree', undefined, frameSession)
          .catch(() => undefined);
        frame = tree && findFrame(tree.frameTree, frameId);
        if (frame && frame.url !== 'about:blank') break;
        if (attempt < 7) await delay(125);
      }
      if (!frame) {
        const child = await this.pipe.send<{ sessionId: string }>('Target.attachToTarget', { targetId: frameId, flatten: true })
          .catch(() => undefined);
        if (child) {
          try {
            const result = await this.pipe.send<{ frameTree: FrameTree }>('Page.getFrameTree', undefined, child.sessionId);
            frame = findFrame(result.frameTree, frameId);
          } finally {
            await this.pipe.send('Target.detachFromTarget', { sessionId: child.sessionId }).catch(() => undefined);
          }
        }
      }
    }
    const url = frame && URL.parse(frame.url);
    const allowed = local ? Boolean(url && source.startsWith(`${url.origin}/`) && url.href === source)
      : url?.protocol === 'https:' && !isHubUrl(url.href);
    if (!allowed || frame?.unreachableUrl || !/^(?:text\/html|application\/xhtml\+xml)$/.test(frame?.mimeType ?? '')) {
      throw new Error('网页无法嵌入。请选择允许嵌入的 HTTPS 页面或本地 HTML 壁纸。');
    }
  }

  async #setTheme(
    page: ThemePage, frame: Frame, contextId: number, theme: ActiveTheme | undefined, capture?: { preview?: string },
  ): Promise<string | undefined> {
    const { sessionId, navigation, wallpaper: previous } = page;
    let wallpaper: string | undefined;
    let text = theme?.stylesheet ?? '';
    let stageId: string | undefined;
    let poster: string | undefined;
    let applied = false;
    try {
      const { artwork, media } = theme ?? {};
      if (media) {
        stageId = randomUUID();
        const staged = await this.#evaluate<StagedWallpaper>(
          `(${installWallpaperRenderer.toString()})() && globalThis.__antigravitySkinMedia.stage(${
            JSON.stringify(stageId)},${JSON.stringify(media)},${Boolean(capture)},${JSON.stringify(capture?.preview)})`,
          contextId, sessionId,
        );
        if (!staged || staged.error) throw new Error(staged?.error ?? 'Antigravity 无法加载主题壁纸。');
        if (media.kind === 'web') await this.#checkWebFrame(page, stageId, media.url, media.local);
        poster = staged.poster;
      }
      const art = poster ? { mediaType: 'image/jpeg', data: poster, variable: '--skin-wallpaper' } : artwork;
      if (art) {
        const url = await this.#evaluate<string>(
          `(${decodeWallpaper.toString()})(${JSON.stringify(art.mediaType)},${JSON.stringify(art.data)})`,
          contextId, sessionId,
        );
        const base = `blob:${new URL(frame.url).origin}/`;
        if (typeof url !== 'string' || !url.startsWith(base) || !/^[a-f\d-]{36}$/.test(url.slice(base.length))) {
          throw new Error('Antigravity 无法加载主题壁纸。');
        }
        wallpaper = url;
        text = `body:is(.theme-standalone, [data-antigravity-skin-hub]) { ${art.variable}: url("${wallpaper}"); }\n${text}`;
      }
      if (page.navigation !== navigation) return;
      page.themeReady = false;
      if (theme && !page.sheetId) {
        const { styleSheetId } = await this.pipe.send<{ styleSheetId: string }>('CSS.createStyleSheet', {
          frameId: frame.id, force: true,
        }, sessionId);
        if (page.navigation !== navigation) return;
        page.sheetId = styleSheetId;
      }
      const { sheetId } = page;
      if (sheetId) {
        await this.pipe.send('CSS.setStyleSheetText', { styleSheetId: sheetId, text }, sessionId);
        if (page.navigation !== navigation) return;
        if (page.sheetId !== sheetId) throw new Error('主题样式连接已失效。');
      }
      const finish = stageId ? `commit(${JSON.stringify(stageId)})` : 'clear()';
      const finished = await this.#evaluate<boolean>(
        `(() => {
          const finished = globalThis.__antigravitySkinMedia?.${finish} ?? ${stageId === undefined};
          if (finished) {
            (${syncThemeBodyMarker.toString()})(${Boolean(theme)});
            (${syncBrowserWallpaperMask.toString()})(${Boolean(theme)});
          }
          return finished;
        })()`, contextId, sessionId,
      );
      if (!finished) throw new Error('壁纸背景连接已失效。');
      await this.pipe.send('Runtime.evaluate', {
        expression: syncTitleBarOverlayExpression,
        returnByValue: true,
      }, sessionId).catch(() => undefined);
      page.wallpaper = wallpaper;
      applied = true;
      return poster;
    } finally {
      if (stageId && !applied && page.navigation === navigation) {
        await this.#evaluate(`globalThis.__antigravitySkinMedia?.discard(${JSON.stringify(stageId)})`, contextId, sessionId)
          .catch(() => undefined);
      }
      const unused = applied ? previous : wallpaper;
      if (unused && page.navigation === navigation) {
        await this.pipe.send('Runtime.evaluate', {
          expression: `URL.revokeObjectURL(${JSON.stringify(unused)})`, contextId,
        }, sessionId).catch(() => undefined);
      }
    }
  }
}
