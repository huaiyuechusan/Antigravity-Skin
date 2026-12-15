import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, cp, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { findAntigravity, powershell } from './antigravity.mjs';
import { preserveLibraryThemes } from './library-theme.mjs';
import { pluginId, readSelection, saveSelection } from './preferences.mjs';
import { configureAntigravityShortcuts, restoreAntigravityShortcuts } from './self-heal.mjs';

const exec = promisify(execFile);
const setupName = 'Antigravity Skin Setup.exe';
const launcherName = 'Launcher.exe';
const sidecarName = 'themes';
const sidecarId = `${pluginId}/${sidecarName}`;
const source = fileURLToPath(new URL('../', import.meta.url));

function object(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  throw new Error('Antigravity 的插件配置格式无效。');
}

function missing(error: NodeJS.ErrnoException): undefined {
  if (error.code !== 'ENOENT') throw error;
}

async function renameWithRetry(from: string, to: string, attempts = 8): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (attempt >= attempts - 1 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) {
        throw error;
      }
      await delay(150);
    }
  }
}

async function writeAtomic(path: string, data: string | Buffer): Promise<void> {
  const temporary = join(dirname(path), `.antigravity-skin-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, data, { flag: 'wx' });
    await renameWithRetry(temporary, path);
  } finally {
    await unlink(temporary).catch(missing);
  }
}

async function register(path: string, install: boolean): Promise<void> {
  const text = await readFile(path, 'utf8').catch(missing);
  const config = text === undefined ? {} : object(JSON.parse(text.replace(/^\uFEFF/, '')));
  const plugins = config.plugins === undefined ? {} : object(config.plugins);
  const sidecars = config.sidecars === undefined ? {} : object(config.sidecars);
  if (install) {
    const previous = plugins[pluginId] === undefined ? {} : object(plugins[pluginId]);
    const previousSidecar = sidecars[sidecarId] === undefined ? {} : object(sidecars[sidecarId]);
    plugins[pluginId] = { ...previous, enabled: true };
    sidecars[sidecarId] = { ...previousSidecar, enabled: true };
    config.plugins = plugins;
    config.sidecars = sidecars;
  } else {
    let changed = Object.hasOwn(plugins, pluginId);
    delete plugins[pluginId];
    for (const name of Object.keys(sidecars)) {
      if (name === pluginId || name.startsWith(`${pluginId}/`)) {
        delete sidecars[name];
        changed = true;
      }
    }
    if (!changed) return;
  }
  await writeAtomic(path, `${JSON.stringify(config, null, 2)}\n`);
}

async function createShortcut(path: string, launcher: string, executable: string, args: string): Promise<void> {
  const command = [
    '$shell = New-Object -ComObject WScript.Shell',
    '$link = $shell.CreateShortcut($env:ANTIGRAVITY_SKIN_SHORTCUT_FILE)',
    '$link.TargetPath = $env:ANTIGRAVITY_SKIN_SHORTCUT_TARGET',
    '$link.Arguments = $env:ANTIGRAVITY_SKIN_SHORTCUT_ARGS',
    '$link.WorkingDirectory = Split-Path -Parent $link.TargetPath',
    '$link.IconLocation = $env:ANTIGRAVITY_SKIN_SHORTCUT_ICON + ",0"',
    '$link.Save()',
  ].join('\n');
  await exec(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], {
    windowsHide: true,
    timeout: 12_000,
    env: {
      ...process.env,
      ANTIGRAVITY_SKIN_SHORTCUT_FILE: path,
      ANTIGRAVITY_SKIN_SHORTCUT_TARGET: launcher,
      ANTIGRAVITY_SKIN_SHORTCUT_ICON: executable,
      ANTIGRAVITY_SKIN_SHORTCUT_ARGS: args,
    },
  });
}

async function stopInstalledProcesses(installed: string): Promise<void> {
  const command = [
    "$ErrorActionPreference = 'Stop'",
    '$session = (Get-Process -Id $PID).SessionId',
    'if (Get-Process -Name Antigravity -ErrorAction SilentlyContinue | Where-Object SessionId -eq $session) { exit 2 }',
    '$root = $env:ANTIGRAVITY_SKIN_INSTALLED_ROOT',
    "$paths = (Join-Path $root 'runtime\\node.exe'), (Join-Path $root 'Launcher.exe')",
    "$workers = Get-Process -Name 'Launcher','node' -ErrorAction SilentlyContinue | Where-Object { $_.Path -in $paths }",
    'foreach ($worker in $workers) {',
    '  try { $worker.Kill() } catch { if (-not $worker.HasExited) { throw } }',
    '}',
    '$wait = [Diagnostics.Stopwatch]::StartNew()',
    'foreach ($worker in $workers) {',
    '  if (-not $worker.WaitForExit([Math]::Max(0, 3000 - [int]$wait.ElapsedMilliseconds))) { exit 3 }',
    '}',
  ].join('\n');
  try {
    await exec(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], {
      windowsHide: true,
      timeout: 12_000,
      env: { ...process.env, ANTIGRAVITY_SKIN_INSTALLED_ROOT: installed },
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 2) {
      throw new Error('Antigravity 仍在运行。请从应用菜单退出后再试。');
    }
    throw new Error('旧版皮肤的后台进程未退出。请关闭 Antigravity Skin 后再试。', { cause: error });
  }
}

async function setup(install: boolean, programs: string): Promise<void> {
  const executable = install ? await findAntigravity() : undefined;
  const configHome = join(homedir(), '.gemini', 'config');
  await mkdir(configHome, { recursive: true });
  const root = await realpath(configHome);
  const plugins = join(root, 'plugins');
  await mkdir(plugins, { recursive: true });
  if ((await realpath(plugins)).toLowerCase() !== plugins.toLowerCase()) {
    throw new Error('无法在重定向的插件目录中安装或卸载主题插件。');
  }
  const installed = join(plugins, pluginId);
  const existing = await lstat(installed).catch(missing);
  if (existing && (!existing.isDirectory()
    || object(JSON.parse(await readFile(join(installed, 'plugin.json'), 'utf8'))).name !== pluginId)) {
    throw new Error('目标插件目录已被其他项目占用。');
  }
  if (resolve(source).toLowerCase() === installed.toLowerCase()) throw new Error('请使用解压后的安装器。');

  await mkdir(programs, { recursive: true });
  const shortcuts = await Promise.all([
    ['Antigravity (Skin).lnk', '--launch'],
    ['Antigravity Skin - 导入主题 ZIP.lnk', '--import-theme'],
  ].map(async ([name, args]) => {
    const path = join(programs, name!);
    return {
      path, args: args!,
      previous: await readFile(path).catch(missing),
      temporary: join(programs, `.antigravity-skin-${randomUUID()}.lnk`),
      changed: false,
    };
  }));
  const stage = await mkdtemp(join(root, '.antigravity-skin-'));
  const payload = join(stage, 'plugin');
  const backup = join(stage, 'previous');
  let moved = false;
  let promoted = false;
  let cleanup = true;
  try {
    if (executable) {
      await cp(source, payload, { recursive: true });
      await copyFile(join(source, '..', setupName), join(payload, launcherName));
      await writeFile(join(payload, 'launch.json'), JSON.stringify({ executable }));
      const sidecar = join(payload, 'sidecars', sidecarName);
      await mkdir(sidecar, { recursive: true });
      await writeFile(join(sidecar, 'sidecar.json'), JSON.stringify({
        command: join(installed, 'runtime', 'node.exe'),
        args: [join(installed, 'app', 'sidecar.mjs')],
        display_name: 'Antigravity Skin',
        restart_policy: 'always',
        has_web_ui: false,
      }, null, 2));
      for (const shortcut of shortcuts) {
        await createShortcut(shortcut.temporary, join(installed, launcherName), executable, shortcut.args);
      }
    }
    if (existing) {
      if (install) {
        await preserveLibraryThemes(
          new URL('assets/', pathToFileURL(`${installed}/`)), new URL('../assets/', import.meta.url),
        );
      }
      await stopInstalledProcesses(installed);
      await renameWithRetry(installed, backup).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'EPERM' || error.code === 'EBUSY' || error.code === 'EACCES') {
          throw new Error('旧版插件目录仍被占用。请关闭正在使用该目录的程序后再试。');
        }
        throw error;
      });
      moved = true;
    }
    if (install) {
      await renameWithRetry(payload, installed);
      promoted = true;
    }
    for (const shortcut of shortcuts) {
      if (install) await renameWithRetry(shortcut.temporary, shortcut.path);
      else if (existing) await unlink(shortcut.path).catch(missing);
      shortcut.changed = install || Boolean(existing);
    }
    await register(join(root, 'config.json'), install);
  } catch (error) {
    try {
      if (promoted) await renameWithRetry(installed, payload);
      if (moved) await renameWithRetry(backup, installed);
      for (const shortcut of shortcuts) {
        if (!shortcut.changed) continue;
        if (shortcut.previous) await writeAtomic(shortcut.path, shortcut.previous);
        else await unlink(shortcut.path).catch(missing);
      }
    } catch {
      cleanup = false;
      throw new Error(`安装状态恢复失败。备份保存在 ${stage}。`);
    }
    throw error;
  } finally {
    await Promise.all(shortcuts.map(({ temporary }) => unlink(temporary).catch(() => undefined)));
    if (cleanup && dirname(await realpath(stage)) === root) {
      await rm(stage, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  if (install) {
    await configureAntigravityShortcuts().catch(() => undefined);
    if (!await readSelection()) {
      const legacy = await readSelection(join(source, '..', '..', 'Antigravity-Skin', 'theme-selection.json'));
      if (legacy) await saveSelection(legacy).catch(() => undefined);
    }
  } else {
    await restoreAntigravityShortcuts().catch(() => undefined);
  }
}

try {
  const [, , mode, programs] = process.argv;
  if ((mode !== 'install' && mode !== 'uninstall') || !programs || !isAbsolute(programs)) {
    throw new Error('请打开 Antigravity Skin Setup.exe。');
  }
  await setup(mode === 'install', programs);
  console.log(mode === 'install'
    ? '主题插件已安装。请先退出仍在运行的 Antigravity，再直接打开 Antigravity，或从开始菜单打开 Antigravity (Skin) 体验启动动效。'
    : '主题插件已卸载。重新打开 Antigravity 后，侧栏入口和应用中的皮肤会移除。');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
