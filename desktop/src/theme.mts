import type { CdpConnection } from './cdp.mjs';
import type { ActiveTheme, ThemeOption } from './theme-assets.mjs';
import { installPicker, pickerBinding, pickerWorld, type PickerState } from './theme-picker.mjs';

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
  appliedId?: string;
  wallpaper?: string;
  pickerContext?: number;
  pickerState?: PickerState;
}

interface Evaluation {
  result: { value?: unknown };
}

function isHubUrl(value: string): boolean {
  const url = URL.parse(value);
  return url?.protocol === 'https:' && url.hostname === '127.0.0.1'
    && url.port !== '' && url.username === '' && url.password === '';
}

const hubDocument = `Boolean(
  document.body?.classList.contains('theme-standalone') &&
  document.getElementById('root') &&
  Array.from(document.scripts).some(script => script.src === location.origin + '/main.js') &&
  Array.from(document.styleSheets).some(sheet => sheet.href === location.origin + '/jetbox.css')
)`;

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

export class ThemeSession {
  #pages = new Map<string, ThemePage>();
  #installPicker: string;
  #allowedIds: Set<string>;

  constructor(
    private readonly pipe: CdpConnection,
    choices: ThemeOption[],
    private readonly pickerCss: string,
    onSelect: (id: string) => void,
  ) {
    this.#allowedIds = new Set(choices.map(({ id }) => id));
    this.#installPicker = `(${installPicker.toString()}).bind(null,${JSON.stringify(choices)})`;
    pipe.onEvent = ({ method, params, sessionId }) => {
      if (method === 'Target.detachedFromTarget') {
        for (const [targetId, page] of this.#pages) {
          if (page.sessionId === params?.sessionId) this.#pages.delete(targetId);
        }
        return;
      }
      const page = [...this.#pages.values()].find((candidate) => candidate.sessionId === sessionId);
      if (!page) return;
      if (method === 'Page.frameNavigated') {
        const frame = params?.frame as { parentId?: string } | undefined;
        if (!frame || frame.parentId) return;
        page.navigation += 1;
        page.sheetId = undefined;
        page.appliedId = undefined;
        page.wallpaper = undefined;
        page.pickerContext = undefined;
        page.pickerState = undefined;
      }
      if (method === 'CSS.styleSheetRemoved' && page.sheetId === params?.styleSheetId) {
        page.sheetId = undefined;
        page.appliedId = undefined;
      }
      if (method === 'Runtime.bindingCalled' && params?.name === pickerBinding
        && page.pickerContext === params.executionContextId && page.pickerState
        && typeof params.payload === 'string' && this.#allowedIds.has(params.payload)) {
        onSelect(params.payload);
      }
    };
  }

  async sync(theme: ActiveTheme | undefined, state: PickerState): Promise<number> {
    const { targetInfos } = await this.pipe.send<{ targetInfos: TargetInfo[] }>('Target.getTargets');
    const targets = targetInfos.filter(({ type, url }) => type === 'page' && isHubUrl(url));
    const activeIds = new Set(targets.map(({ targetId }) => targetId));
    await Promise.all([...this.#pages].map(async ([targetId, page]) => {
      if (activeIds.has(targetId)) return;
      this.#pages.delete(targetId);
      await this.pipe.send('Target.detachFromTarget', { sessionId: page.sessionId }).catch(() => undefined);
    }));
    const ready = await Promise.all(targets.map(({ targetId }) =>
      this.#syncPage(targetId, theme, state).catch(() => false)));
    return ready.filter(Boolean).length;
  }

  async #syncPage(targetId: string, theme: ActiveTheme | undefined, state: PickerState): Promise<boolean> {
    let page = this.#pages.get(targetId);
    if (!page) {
      const { sessionId } = await this.pipe.send<{ sessionId: string }>('Target.attachToTarget', {
        targetId, flatten: true,
      });
      page = { sessionId, prepared: false, navigation: 0 };
      this.#pages.set(targetId, page);
    }
    if (page.appliedId === state.selectedId && page.pickerState === state) return true;

    const { sessionId } = page;
    const { result } = await this.pipe.send<Evaluation>('Runtime.evaluate', {
      expression: hubDocument,
      returnByValue: true,
    }, sessionId);
    if (result.value !== true) return false;

    if (!page.prepared) {
      await this.pipe.send('Page.enable', undefined, sessionId);
      await this.pipe.send('DOM.enable', undefined, sessionId);
      await this.pipe.send('CSS.enable', undefined, sessionId);
      await this.pipe.send('Runtime.enable', undefined, sessionId);
      await this.pipe.send('Runtime.addBinding', { name: pickerBinding, executionContextName: pickerWorld }, sessionId);
      page.prepared = true;
    }
    const navigation = page.navigation;
    const { frameTree: { frame } } = await this.pipe.send<{ frameTree: { frame: { id: string; url: string } } }>(
      'Page.getFrameTree', undefined, sessionId,
    );
    if (!isHubUrl(frame.url) || page.navigation !== navigation) return false;

    try {
      const contextId = page.pickerContext ?? (await this.pipe.send<{ executionContextId: number }>(
        'Page.createIsolatedWorld', { frameId: frame.id, worldName: pickerWorld }, sessionId,
      )).executionContextId;
      if (page.navigation !== navigation) return false;
      page.pickerContext = contextId;
      if (page.appliedId !== state.selectedId) {
        if (!await this.#setTheme(page, frame, contextId, theme)) return false;
        page.appliedId = state.selectedId;
      }
      if (page.pickerState !== state) {
        const serialized = JSON.stringify(state);
        const expression = page.pickerState
          ? `globalThis.__antigravitySkinSync?.(${serialized})`
          : `typeof ${pickerBinding} === 'function' && ${this.#installPicker}(${serialized},${JSON.stringify(pickerBinding)},${JSON.stringify(this.pickerCss)})`;
        const { result: picker } = await this.pipe.send<Evaluation>('Runtime.evaluate', {
          expression, contextId, returnByValue: true,
        }, sessionId);
        if (picker.value !== true || page.navigation !== navigation) throw new Error('主题菜单连接已失效。');
        page.pickerState = state;
      }
    } catch (error) {
      page.pickerContext = undefined;
      page.pickerState = undefined;
      throw error;
    }
    return this.#pages.get(targetId) === page;
  }

  async #setTheme(
    page: ThemePage,
    frame: { id: string; url: string },
    contextId: number,
    theme: ActiveTheme | undefined,
  ): Promise<boolean> {
    const { sessionId, navigation, wallpaper: previous } = page;
    let wallpaper: string | undefined;
    let text = '';
    let applied = false;
    try {
      if (theme) {
        const { artwork } = theme;
        const { result } = await this.pipe.send<Evaluation>('Runtime.evaluate', {
          expression: `(${decodeWallpaper.toString()})(${JSON.stringify(artwork.mediaType)},${JSON.stringify(artwork.data)})`,
          contextId, awaitPromise: true, returnByValue: true,
        }, sessionId);
        const base = `blob:${new URL(frame.url).origin}/`;
        if (typeof result.value !== 'string' || !result.value.startsWith(base)
          || !/^[a-f\d-]{36}$/.test(result.value.slice(base.length))) {
          throw new Error('Antigravity 无法加载主题壁纸。');
        }
        wallpaper = result.value;
        text = `body.theme-standalone { ${artwork.variable}: url("${wallpaper}"); }\n${theme.stylesheet}`;
        if (page.navigation !== navigation) return false;
        if (!page.sheetId) {
          const { styleSheetId } = await this.pipe.send<{ styleSheetId: string }>('CSS.createStyleSheet', {
            frameId: frame.id, force: true,
          }, sessionId);
          if (page.navigation !== navigation) return false;
          page.sheetId = styleSheetId;
        }
      }
      const { sheetId } = page;
      if (sheetId) {
        await this.pipe.send('CSS.setStyleSheetText', { styleSheetId: sheetId, text }, sessionId);
        if (page.sheetId !== sheetId || page.navigation !== navigation) return false;
      }
      page.wallpaper = wallpaper;
      applied = true;
      return true;
    } finally {
      const unused = applied ? previous : wallpaper;
      if (unused && page.navigation === navigation) {
        await this.pipe.send('Runtime.evaluate', {
          expression: `URL.revokeObjectURL(${JSON.stringify(unused)})`, contextId,
        }, sessionId).catch(() => undefined);
      }
    }
  }
}
