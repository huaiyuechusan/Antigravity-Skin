import { readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { attachAntigravity, launchAntigravity, resolveAntigravityExecutable } from './antigravity.mjs';
import type { CdpConnection } from './cdp.mjs';
import {
  forwardApplication, readApplication, receiveApplication, sessionEndpoint, type ThemeApplication, type ThemeRequest,
} from './community-ipc.mjs';
import {
  installedVersion, loadCommunityThemes, readCommunityVersion, saveCommunityVersion, type CommunityVersion,
} from './community-theme.mjs';
import { readHiddenBuiltIns, readSelection, saveHiddenBuiltIns, saveSelection } from './preferences.mjs';
import { createDebugPortMonitor, hasInteractiveSession } from './self-heal.mjs';
import { defaultTheme, loadCatalog, loadTheme, loadWallpaperTheme, startupAppearance, type ActiveTheme, type ThemeOption } from './theme-assets.mjs';
import type { PickerRequest, PickerState, WallpaperDiscovery, WallpaperOption } from './theme-picker.mjs';
import { ThemeSession } from './theme.mjs';
import { resolveWallpaperAddress, scanWallpapers, type Wallpaper } from './wallpaper-library.mjs';
import { WallpaperMediaServer, type MediaGrant } from './wallpaper-media.mjs';
import { importedOption, loadWallpapers, removeWallpaperRecord, saveWallpaper, type ImportedWallpaper } from './wallpaper-themes.mjs';

export function claimSession(queue: ThemeApplication[], endpoint = sessionEndpoint): Promise<Server | undefined> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => receiveApplication(socket, queue));
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(undefined);
      else reject(error);
    });
    server.listen(endpoint, () => resolve(server));
  });
}

export function isProcessAlive(
  pid: number,
  signal: (id: number, sig: 0) => void = (id, sig) => { process.kill(id, sig); },
): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return true;
  try {
    signal(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    return code !== 'ESRCH';
  }
}

export interface RunSessionOptions {
  shouldStop?: () => boolean;
  onDiagnostic?: (key: string, message: string) => void;
  pickerCss?: string;
}

async function readThemes() {
  const [catalog, selection, imported, community, hiddenBuiltIns] = await Promise.all([
    loadCatalog(), readSelection(), loadWallpapers(), loadCommunityThemes(), readHiddenBuiltIns(),
  ]);
  const saved = selection && catalog.has(selection) && hiddenBuiltIns.includes(selection) ? undefined : selection;
  return { catalog, saved, imported, community, hiddenBuiltIns };
}

function themeError(error: unknown, fallback: string): string {
  if (error instanceof Error && 'code' in error) {
    if (error.code === 'ENOENT') return '找不到壁纸源文件。请确认文件仍在原位置。';
    if (error.code === 'EPERM' || error.code === 'EACCES') return '无法读取或保存壁纸，请检查文件权限。';
  }
  return error instanceof Error ? error.message : fallback;
}

export async function runSession(
  connection: CdpConnection,
  themes: Awaited<ReturnType<typeof readThemes>> | undefined,
  onReady?: () => void,
  applications: ThemeApplication[] = [],
  options: RunSessionOptions = {},
): Promise<void> {
  const [{ catalog, saved, imported, community, hiddenBuiltIns }, pickerCss] = await Promise.all([
    themes ?? readThemes(),
    options.pickerCss ?? readFile(new URL('../assets/picker.css', import.meta.url), 'utf8'),
  ]);
  function option({ id, name, accent, preview, focusX, focusY }: ThemeOption): ThemeOption {
    return { id, name, accent, preview, focusX, focusY };
  }
  const choices = [...catalog.values()].map(option);
  const requests: PickerRequest[] = [];
  const session = new ThemeSession(connection, [defaultTheme, ...choices], pickerCss, (request) => {
    if (requests.length < 8) requests.push(request);
  });
  const media = new WallpaperMediaServer();
  let previews = new Map<string, MediaGrant>();
  let candidates = new Map<string, Wallpaper>();
  let active: ActiveTheme | undefined;
  let activeGrant: MediaGrant | undefined;

  function palette(id: string) {
    return catalog.get(id) ?? community.get(id);
  }

  function importedOptions(nextTheme?: ThemeOption) {
    const themes = [...community.values()].filter(({ id }) => !catalog.has(id) && id !== nextTheme?.id).map(option);
    if (nextTheme && !catalog.has(nextTheme.id)) themes.push(option(nextTheme));
    return [...themes, ...[...imported.values()].map((record) => importedOption(record, palette(record.paletteId)?.accent))];
  }

  async function existingTheme(id: string): Promise<ActiveTheme | undefined> {
    if (id === defaultTheme.id) return;
    const entry = palette(id);
    if (!entry) throw new Error('该主题已不在列表中。');
    return loadTheme(entry);
  }

  async function personal(record: ImportedWallpaper, grant?: MediaGrant): Promise<ActiveTheme> {
    return loadWallpaperTheme(record.wallpaper.id, palette(record.paletteId), grant?.media, record.cover?.data);
  }

  let state: PickerState = { selectedId: defaultTheme.id, hiddenBuiltIns, imported: importedOptions() };

  async function discover(items: Wallpaper[], source: WallpaperDiscovery['source'], skipped?: number) {
    const nextPreviews = new Map<string, MediaGrant>();
    const options: WallpaperOption[] = [];
    for (let offset = 0; offset < items.length; offset += 24) {
      const batch = items.slice(offset, offset + 24);
      const prepared = await Promise.all(batch.map(async (item) => {
        const preview = await media.preview(item).catch(() => undefined);
        if (preview || source !== 'address' || item.kind !== 'video') return preview;
        return media.wallpaper(item).catch(() => undefined);
      }));
      for (const [index, { id, name, kind }] of batch.entries()) {
        const preview = prepared[index];
        if (preview) nextPreviews.set(id, preview);
        options.push({ id, name, kind, previewUrl: preview?.media.url, videoPreview: preview?.media.kind === 'video' });
      }
    }
    for (const preview of previews.values()) preview.release();
    previews = nextPreviews;
    candidates = new Map(items.map((item) => [item.id, item]));
    state = { ...state, discovery: { source, options, skipped } };
  }

  async function select(id: string, candidate?: Wallpaper) {
    if (catalog.has(id) && state.hiddenBuiltIns.includes(id)) throw new Error('该主题已隐藏。');
    const previousRecord = imported.get(id);
    const record = candidate ? {
      wallpaper: candidate,
      paletteId: previousRecord?.paletteId ?? imported.get(state.selectedId)?.paletteId ?? state.selectedId,
      cover: previousRecord?.cover,
    } : previousRecord;
    let grant: MediaGrant | undefined;
    let savedRecord: ImportedWallpaper | undefined;
    try {
      if (record) grant = await media.wallpaper(record.wallpaper);
      const theme = record ? await personal(record, grant) : await existingTheme(id);
      const nextState = { ...state, selectedId: id };
      const preview = previews.get(id)?.media;
      const capture = candidate ? { preview: preview?.kind === 'image' ? preview.url : undefined } : undefined;
      const { ready, poster, error } = await session.sync(theme, nextState, capture);
      if (ready === 0) throw new Error(error ?? '主题切换失败，请重试。');
      if (candidate && record) savedRecord = await saveWallpaper(record, poster);
      await saveSelection(id);
      activeGrant?.release();
      activeGrant = grant;
      active = theme;
      if (savedRecord) {
        imported.set(id, savedRecord);
        if (theme && savedRecord.cover) {
          theme.artwork = { data: savedRecord.cover.data, mediaType: 'image/jpeg', variable: '--skin-wallpaper' };
        }
      }
      state = { ...nextState, imported: savedRecord ? importedOptions() : state.imported };
    } catch (error) {
      grant?.release();
      if (savedRecord) {
        if (previousRecord) await saveWallpaper(previousRecord, previousRecord.cover?.data).catch(() => undefined);
        else await removeWallpaperRecord(id).catch(() => undefined);
      }
      throw error;
    }
  }

  async function restoreBuiltIn(id: string) {
    if (!catalog.has(id) || !state.hiddenBuiltIns.includes(id)) return;
    const visible = state.hiddenBuiltIns.filter((hidden) => hidden !== id);
    await saveHiddenBuiltIns(visible);
    state = { ...state, hiddenBuiltIns: visible };
  }

  function resetActiveTheme() {
    activeGrant?.release();
    activeGrant = undefined;
    active = undefined;
    state = { ...state, selectedId: defaultTheme.id };
  }

  async function deleteTheme(id: string) {
    const builtIn = catalog.has(id);
    const wallpaper = imported.get(id);
    if (id === defaultTheme.id || (!builtIn && !wallpaper && !community.has(id))) {
      throw new Error('该主题无法删除。');
    }
    if (builtIn && state.hiddenBuiltIns.includes(id)) return;

    const reset = state.selectedId === id;
    const hidden = builtIn ? [...state.hiddenBuiltIns, id] : state.hiddenBuiltIns;
    const selectedWallpaper = imported.get(state.selectedId);
    const nextActive = !builtIn && !wallpaper && selectedWallpaper?.paletteId === id
      ? await loadWallpaperTheme(selectedWallpaper.wallpaper.id, undefined, active?.media, selectedWallpaper.cover?.data)
      : active;
    // Save a valid selection before removing the active entry from disk.
    if (reset) await saveSelection(defaultTheme.id);
    try {
      if (builtIn) await saveHiddenBuiltIns(hidden);
      else if (wallpaper) await removeWallpaperRecord(id);
      else await saveCommunityVersion(id);
    } catch (error) {
      if (reset) await saveSelection(id).catch(resetActiveTheme);
      throw error;
    }

    if (reset) resetActiveTheme();
    else active = nextActive;
    if (wallpaper) imported.delete(id);
    else if (!builtIn) community.delete(id);
    state = { ...state, hiddenBuiltIns: hidden, imported: builtIn ? state.imported : importedOptions() };
  }

  async function applyCommunity(version: CommunityVersion) {
    const candidate = await readCommunityVersion(version);
    const theme = await loadTheme(candidate);
    const previous = await installedVersion(version.id);
    const next = { ...state, selectedId: version.id, imported: importedOptions(candidate), error: undefined };
    let saved = false;
    try {
      const result = await session.sync(theme, next);
      if (!result.ready) throw new Error(result.error ?? 'Antigravity 未能应用该主题。');
      await saveCommunityVersion(version.id, version.digest);
      saved = true;
      await saveSelection(version.id);
      community.set(version.id, candidate);
      activeGrant?.release();
      activeGrant = undefined;
      active = theme;
      state = next;
    } catch (error) {
      await session.sync(active, state).catch(() => undefined);
      if (saved) await saveCommunityVersion(version.id, previous);
      throw error;
    }
  }

  async function restoreCover(record: ImportedWallpaper, reason: string) {
    activeGrant?.release();
    activeGrant = undefined;
    active = await personal(record);
    state = { ...state, selectedId: record.wallpaper.id, error: reason };
  }

  try {
    if (saved) {
      const record = imported.get(saved);
      if (record) {
        try {
          activeGrant = await media.wallpaper(record.wallpaper);
          active = await personal(record, activeGrant);
          state.selectedId = saved;
        } catch (error) {
          await restoreCover(record, themeError(error, '无法加载上次的壁纸，已显示备用背景。'));
        }
      } else if (palette(saved)) {
        try {
          active = await existingTheme(saved);
          state.selectedId = saved;
        } catch (error) {
          state.error = themeError(error, '无法加载上次选择的主题。');
        }
      }
    }
    while (!connection.closed && !options.shouldStop?.()) {
      const request = requests.shift();
      if (request) {
        state = { ...state, error: undefined };
        try {
          if (request.action === 'scan') {
            const scanned = await scanWallpapers();
            await discover(scanned.items, 'scan', scanned.skipped);
          } else if (request.action === 'address') {
            const wallpaper = await resolveWallpaperAddress(request.address, request.kind);
            await discover([wallpaper], 'address');
          } else if (request.action === 'import') {
            const wallpaper = candidates.get(request.id);
            if (!wallpaper) throw new Error('该壁纸已不在搜索结果中，请重新选择。');
            await select(request.id, wallpaper);
          } else if (request.action === 'delete') {
            await deleteTheme(request.id);
          } else if (request.action === 'restore') {
            await restoreBuiltIn(request.id);
          } else {
            await select(request.id);
          }
        } catch (error) {
          const managing = request.action === 'delete' || request.action === 'restore';
          const message = managing && error instanceof Error && 'code' in error
            ? '无法保存主题更改，请检查插件数据目录的权限。'
            : themeError(error, '无法完成主题操作。');
          state = { ...state, error: message };
        }
        state = { ...state, receipt: request.ticket };
      }
      let synced: Awaited<ReturnType<ThemeSession['sync']>> | undefined;
      try {
        synced = await session.sync(active, state);
        if (synced.ready > 0) {
          options.onDiagnostic?.('ready', '');
        } else if (synced.error) {
          options.onDiagnostic?.(`sync-error:${synced.error}`, `Theme sync error: ${synced.error}`);
        } else if (synced.hubTargets > 0) {
          options.onDiagnostic?.(
            `hub-not-ready:${synced.hubTargets}`,
            `Connected to Antigravity debug port (${synced.hubTargets} loopback target(s)), waiting for Hub document.`,
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        options.onDiagnostic?.(`sync-throw:${message}`, `Theme sync threw: ${message}`);
      }
      const pending = applications[0];
      if (pending && (synced?.ready || pending.expires <= Date.now())) {
        applications.shift();
        try {
          if (pending.expires <= Date.now()) throw new Error('等待 Antigravity 就绪超时。');
          await restoreBuiltIn(pending.id);
          if (pending.digest) await applyCommunity({ id: pending.id, digest: pending.digest });
          else if (catalog.has(pending.id) || pending.id === defaultTheme.id) await select(pending.id);
          else throw new Error('客户端没有这套内置主题。请更新 Antigravity Skin。');
          pending.reply();
        } catch (error) {
          pending.reply(themeError(error, '无法应用社区主题。'));
        }
        if (options.shouldStop?.()) break;
      }
      if (synced?.ready && onReady) {
        onReady();
        onReady = undefined;
      }
      if (synced && !synced.ready && synced.error && active?.media) {
        const record = imported.get(state.selectedId);
        if (record) await restoreCover(record, synced.error);
      }
      await delay(400);
    }
  } finally {
    for (const request of applications.splice(0)) request.reply('Antigravity 已关闭。');
    media.close();
  }
}

async function loadExecutable(): Promise<string> {
  const launchConfig = new URL('../launch.json', import.meta.url);
  let saved: string | undefined;
  try {
    const parsed = JSON.parse(await readFile(launchConfig, 'utf8')) as { executable?: unknown };
    if (typeof parsed.executable === 'string') saved = parsed.executable;
  } catch {
    saved = undefined;
  }
  const executable = await resolveAntigravityExecutable(saved);
  if (!process.env.ANTIGRAVITY_EXE && executable !== saved) {
    await writeFile(launchConfig, JSON.stringify({ executable })).catch(() => undefined);
  }
  return executable;
}

async function run(launch: boolean, application?: ThemeRequest): Promise<void> {
  const executable = await loadExecutable();
  const launcherPath = join(fileURLToPath(new URL('../', import.meta.url)), 'Launcher.exe');
  const monitor = launch ? undefined : createDebugPortMonitor({ executable, launcherPath });
  const parentPid = !launch && hasInteractiveSession(process.env) && process.ppid > 0 && isProcessAlive(process.ppid)
    ? process.ppid
    : undefined;
  let lastDiagnostic: string | undefined;
  const logDiagnostic = (key: string, message: string) => {
    if (lastDiagnostic === key) return;
    lastDiagnostic = key;
    if (message) console.error(`[antigravity-skin] ${message}`);
  };
  let themes: Awaited<ReturnType<typeof readThemes>> | undefined;
  const applications: ThemeApplication[] = [];
  let lease = launch ? await claimSession(applications) : undefined;
  let becameReady = false;
  let launchApplyFailed = false;
  try {
    if (launch) {
      if (application && !lease) {
        await forwardApplication(application);
        console.log('applied');
        return;
      }
      if (lease) {
        themes = await readThemes().catch(() => undefined);
        const saved = themes?.saved;
        const record = saved ? themes?.imported.get(saved) : undefined;
        const themeId = record?.paletteId ?? saved;
        const theme = themeId ? themes?.catalog.get(themeId) ?? themes?.community.get(themeId) : undefined;
        console.log(`startup ${JSON.stringify(startupAppearance(theme, record ? record.cover?.path ?? null : undefined))}`);
      }
      await launchAntigravity(executable);
      if (application) applications.push({
        ...application,
        expires: Date.now() + 20_000,
        reply: (error) => {
          if (error) {
            launchApplyFailed = true;
            console.log(`install-error ${error}`);
          } else {
            console.log('applied');
          }
        },
      });
    }
    const deadline = Date.now() + 15_000;
    for (;;) {
      if (parentPid && !isProcessAlive(parentPid)) {
        logDiagnostic('parent-exit', 'Antigravity host process exited; stopping sidecar.');
        return;
      }
      if (!launch && !lease) {
        lease = await claimSession(applications);
        if (!lease) {
          logDiagnostic('standby', 'Another Antigravity Skin session is active; standing by.');
          await delay(3_000);
          continue;
        }
      }
      const connection = await attachAntigravity(executable);
      if (connection) {
        monitor?.onConnected();
        try {
          if (lease) {
            await runSession(
              connection,
              themes,
              launch ? () => { becameReady = true; console.log('ready'); } : undefined,
              applications,
              {
                shouldStop: () => (launch ? launchApplyFailed && !becameReady : Boolean(parentPid && !isProcessAlive(parentPid))),
                onDiagnostic: logDiagnostic,
              },
            );
          }
        } finally {
          connection.close();
          lease?.close();
          lease = undefined;
        }
        if (launch) return;
      } else {
        for (const pending of applications.splice(0)) {
          pending.reply('Antigravity 未开启调试接口，请从应用菜单退出 Antigravity，再从开始菜单打开 Antigravity (Skin)。');
        }
        await monitor?.onMissing();
      }
      if (launch && Date.now() >= deadline) {
        throw new Error('主题插件未连接。请从应用菜单退出 Antigravity，再从开始菜单打开 Antigravity (Skin)。');
      }
      await delay(1250);
    }
  } finally {
    lease?.close();
  }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const launch = args[0] === '--launch';
    const application = launch && args[1] === '--apply' ? readApplication(args.slice(2).join(' ')) : undefined;
    if (args.length > 1 && !application) throw new Error('主题安装请求无效。');
    await run(launch, application);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
