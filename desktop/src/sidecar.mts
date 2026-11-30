import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { attachAntigravity, findAntigravity, launchAntigravity, profile } from './antigravity.mjs';
import type { CdpConnection } from './cdp.mjs';
import { pluginId, readSelection, saveSelection } from './preferences.mjs';
import { defaultTheme, loadCatalog, loadTheme, startupAppearance, type ActiveTheme } from './theme-assets.mjs';
import type { PickerState } from './theme-picker.mjs';
import { ThemeSession } from './theme.mjs';

const key = createHash('sha256').update(`${homedir()}\0${resolve(profile)}`.toLowerCase()).digest('hex').slice(0, 24);
const endpoint = `\\\\.\\pipe\\${pluginId}-${key}`;

function claimSession(): Promise<Server | undefined> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => {
      socket.on('error', () => socket.destroy());
      socket.end();
    });
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(undefined);
      else reject(error);
    });
    server.listen(endpoint, () => resolve(server));
  });
}

async function readThemes() {
  const [catalog, saved] = await Promise.all([loadCatalog(), readSelection()]);
  return { catalog, saved };
}

async function runSession(
  connection: CdpConnection,
  themes: Awaited<ReturnType<typeof readThemes>> | undefined,
  onReady?: () => void,
): Promise<void> {
  const [{ catalog, saved }, pickerCss] = await Promise.all([
    themes ?? readThemes(),
    readFile(new URL('../assets/picker.css', import.meta.url), 'utf8'),
  ]);
  const choices = [...catalog.values()].map(({ id, name, accent, preview, focusX, focusY }) =>
    ({ id, name, accent, preview, focusX, focusY }));
  let requestedId: string | undefined;
  const session = new ThemeSession(connection, [defaultTheme, ...choices], pickerCss, (id) => { requestedId = id; });
  const loaded = new Map<string, ActiveTheme>();

  async function themeFor(id: string): Promise<ActiveTheme | undefined> {
    const entry = catalog.get(id);
    if (!entry) return undefined;
    const cached = loaded.get(id);
    if (cached) return cached;
    const theme = await loadTheme(entry);
    loaded.set(id, theme);
    return theme;
  }

  let state: PickerState = { selectedId: defaultTheme.id };
  let active: ActiveTheme | undefined;
  if (saved && catalog.has(saved)) {
    try {
      active = await themeFor(saved);
      state = { selectedId: saved };
    } catch (error) {
      state.error = error instanceof Error ? error.message : '无法加载上次选择的主题。';
    }
  }
  while (!connection.closed) {
    const id = requestedId;
    requestedId = undefined;
    if (id === undefined) {
      const ready = await session.sync(active, state).catch(() => 0);
      if (onReady && ready > 0) {
        onReady();
        onReady = undefined;
      }
    } else {
      try {
        const nextTheme = await themeFor(id);
        const nextState = { selectedId: id };
        if (await session.sync(nextTheme, nextState) === 0) throw new Error('主题切换失败，请重试。');
        await saveSelection(id).catch(() => { throw new Error('无法保存主题选择。'); });
        active = nextTheme;
        state = nextState;
      } catch (error) {
        state = { selectedId: state.selectedId, error: error instanceof Error ? error.message : '无法切换主题。' };
        await session.sync(active, state).catch(() => undefined);
      }
    }
    await delay(400);
  }
}

async function run(launch: boolean): Promise<void> {
  const settings = JSON.parse(await readFile(new URL('../launch.json', import.meta.url), 'utf8')) as { executable: string };
  const executable = await findAntigravity(settings.executable);
  let themes: Awaited<ReturnType<typeof readThemes>> | undefined;
  let lease = launch ? await claimSession() : undefined;
  try {
    if (launch) {
      if (lease) {
        themes = await readThemes().catch(() => undefined);
        const theme = themes?.saved ? themes.catalog.get(themes.saved) : undefined;
        console.log(`startup ${JSON.stringify(startupAppearance(theme))}`);
      }
      await launchAntigravity(executable);
    }
    const deadline = Date.now() + 15_000;
    for (;;) {
      const connection = await attachAntigravity(executable);
      if (connection) {
        try {
          if (!launch) lease = await claimSession();
          if (lease) await runSession(connection, themes, launch ? () => console.log('ready') : undefined);
        } finally {
          connection.close();
          lease?.close();
          lease = undefined;
        }
        if (launch) return;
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

try {
  await run(process.argv[2] === '--launch');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
