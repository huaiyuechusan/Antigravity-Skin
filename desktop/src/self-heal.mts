import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { powershell, powertoolsLaunch } from './antigravity.mjs';
import { pluginData, writePreference } from './preferences.mjs';

const exec = promisify(execFile);

export const debugAddressFlag = '--remote-debugging-address=127.0.0.1';
export const debugPortFlag = '--remote-debugging-port=0';
export const hasDebugPortPattern = /(?:^|\s)--remote-debugging-port(?:=\S+|\s+\d+|\b)/;
const hasDebugAddressPattern = /(?:^|\s)--remote-debugging-address(?:=\S+|\s+\S+|\b)/;
const stripDebugAddressPattern = /(?:^|\s+)--remote-debugging-address=127\.0\.0\.1(?=\s|$)/g;
const stripDebugPortPattern = /(?:^|\s+)--remote-debugging-port=0(?=\s|$)/g;

export const promptCooldownMs = 10 * 60 * 1000;
export const defaultMissingPortPolls = 6;

const launcherStateName = 'launcher-state.json';
const relaunchStateName = 'relaunch-state.json';
const relaunchScriptName = 'relaunch-antigravity.ps1';

interface LauncherState {
  shortcuts: string[];
}

interface RelaunchState {
  lastPromptAt?: number;
  lastPromptLsAddress?: string;
  lastRelaunchAt?: number;
}

export type PowerShellRunner = (script: string, env: NodeJS.ProcessEnv) => Promise<string | undefined>;
export type SpawnLike = (
  command: string,
  args: readonly string[],
  options: { windowsHide?: boolean; stdio?: 'ignore'; env?: NodeJS.ProcessEnv },
) => Pick<ChildProcess, 'on' | 'unref'>;

export interface ShortcutOptions {
  home?: string;
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  sandbox?: boolean;
  keepDebugPort?: boolean;
  runPowerShell?: PowerShellRunner;
}

export interface PromptDecisionOptions {
  dataDir?: string;
  home?: string;
  env?: NodeJS.ProcessEnv;
  now?: number;
}

export interface RelaunchOptions {
  executable: string;
  launcherPath?: string;
  dataDir?: string;
  home?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  now?: number;
  spawnProcess?: SpawnLike;
}

export interface PromptRelaunchOptions extends RelaunchOptions {
  healedShortcuts?: number;
  relaunch?: (options: RelaunchOptions) => Promise<{ scheduled: boolean; target: string; viaLauncher: boolean; scriptPath?: string }>;
}

export function injectDebugArgs(args = ''): string {
  const trimmed = args.trim();
  if (hasDebugPortPattern.test(trimmed)) return trimmed;
  const additions = hasDebugAddressPattern.test(trimmed)
    ? [debugPortFlag]
    : [debugAddressFlag, debugPortFlag];
  return [trimmed, ...additions].filter(Boolean).join(' ');
}

export function removeDebugArgs(args = '', keepDebugPort = false): string {
  let next = args.replace(stripDebugAddressPattern, ' ');
  if (!keepDebugPort) next = next.replace(stripDebugPortPattern, ' ');
  return next.replace(/\s{2,}/g, ' ').trim();
}

export function hasInteractiveSession(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.ANTIGRAVITY_LS_ADDRESS) && env.ELECTRON_OZONE_PLATFORM_HINT !== 'headless';
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
}

async function readJsonFile<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

async function defaultRunPowerShell(script: string, env: NodeJS.ProcessEnv): Promise<string | undefined> {
  try {
    const { stdout } = await exec(
      powershell,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 12_000, env },
    );
    return stdout.trim();
  } catch {
    return undefined;
  }
}

function cleanGuiEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const copy: NodeJS.ProcessEnv = { ...env };
  for (const key of Object.keys(copy)) {
    if (
      key === 'ELECTRON_RUN_AS_NODE'
      || key === 'NODE_OPTIONS'
      || key.startsWith('ANTIGRAVITY_SIDECAR_')
      || key === 'ANTIGRAVITY_LS_ADDRESS'
      || key === 'ANTIGRAVITY_CSRF_TOKEN'
      || key === 'ANTIGRAVITY_AGENTAPI_EXE'
    ) {
      delete copy[key];
    }
  }
  return copy;
}

function psSingleQuote(value: string): string {
  if (value.includes('\0')) throw new Error('路径包含无效字符。');
  return `'${value.replace(/'/g, "''")}'`;
}

export async function isPowertoolsActive(home = homedir()): Promise<boolean> {
  const pluginManifest = join(home, '.gemini', 'config', 'plugins', 'agy-powertools', 'plugin.json');
  if (!(await stat(pluginManifest).catch(() => undefined))?.isFile()) return false;

  const config = asObject(await readJsonFile<unknown>(join(home, '.gemini', 'config', 'config.json'), {}));
  const plugins = asObject(config?.plugins);
  const powertoolsPlugin = asObject(plugins?.['agy-powertools']);
  if (powertoolsPlugin?.enabled === false) return false;
  const sidecars = asObject(config?.sidecars);
  const inspector = asObject(sidecars?.['agy-powertools/inspector']);
  if (inspector?.enabled === false) return false;

  const settings = asObject(
    await readJsonFile<unknown>(join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools', 'settings.json'), {}),
  );
  if (settings?.enabled === false) return false;
  return true;
}

export async function hasPowertoolsHandledSession({
  home = homedir(),
  env = process.env,
  now = Date.now(),
}: {
  home?: string;
  env?: NodeJS.ProcessEnv;
  now?: number;
} = {}): Promise<boolean> {
  const statePath = join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools', relaunchStateName);
  const state = asObject(await readJsonFile<unknown>(statePath, undefined));
  if (!state) return false;
  if (
    typeof state.lastPromptLsAddress === 'string'
    && state.lastPromptLsAddress
    && state.lastPromptLsAddress === env.ANTIGRAVITY_LS_ADDRESS
  ) {
    return true;
  }
  if (typeof state.lastPromptAt === 'number' && now - state.lastPromptAt >= -5_000 && now - state.lastPromptAt < promptCooldownMs) {
    return true;
  }
  if (typeof state.lastRelaunchAt === 'number' && now - state.lastRelaunchAt >= -5_000 && now - state.lastRelaunchAt < promptCooldownMs) {
    return true;
  }
  return false;
}

async function windowsShortcutCandidates({
  home,
  env,
  sandbox,
  runPowerShell,
}: {
  home: string;
  env: NodeJS.ProcessEnv;
  sandbox: boolean;
  runPowerShell: PowerShellRunner;
}): Promise<string[]> {
  const appData = sandbox ? join(home, 'AppData', 'Roaming') : (env.APPDATA || join(home, 'AppData', 'Roaming'));
  const dirs = new Set<string>([
    join(home, 'Desktop'),
    join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'),
  ]);
  if (!sandbox) {
    const output = await runPowerShell(
      '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); @([Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Programs")) | ConvertTo-Json -Compress',
      env,
    );
    if (output) {
      try {
        const parsed = JSON.parse(output.replace(/^\uFEFF/, '')) as unknown;
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const folder of list) {
          if (typeof folder === 'string' && folder) dirs.add(folder);
        }
      } catch {
        // Ignore malformed shell folder output.
      }
    }
  }
  const files = new Set<string>();
  for (const dir of dirs) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => undefined);
    if (!entries) continue;
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isFile() && /\.lnk$/i.test(entry.name)) {
        files.add(full);
      } else if (entry.isDirectory() && /^antigravity$/i.test(entry.name)) {
        const nested = await readdir(full, { withFileTypes: true }).catch(() => undefined);
        if (!nested) continue;
        for (const sub of nested) {
          if (sub.isFile() && /\.lnk$/i.test(sub.name)) files.add(join(full, sub.name));
        }
      }
    }
  }
  return [...files];
}

function parseStringArrayJson(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) as unknown;
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export async function configureAntigravityShortcuts({
  home = homedir(),
  dataDir = pluginData,
  env = process.env,
  platform = process.platform,
  sandbox = resolve(home).toLowerCase() !== resolve(homedir()).toLowerCase(),
  runPowerShell = defaultRunPowerShell,
}: ShortcutOptions = {}): Promise<{ updated: string[] }> {
  if (platform !== 'win32') return { updated: [] };
  const candidates = await windowsShortcutCandidates({ home, env, sandbox, runPowerShell });
  if (!candidates.length) return { updated: [] };

  const script = [
    '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)',
    '$paths = @()',
    'foreach ($item in ($env:ANTIGRAVITY_SKIN_LNK_LIST | ConvertFrom-Json)) { if ($item) { $paths += [string]$item } }',
    '$ws = New-Object -ComObject WScript.Shell',
    '$changed = @()',
    'foreach ($p in $paths) {',
    '  try {',
    '    if (-not $p -or -not (Test-Path -LiteralPath $p)) { continue }',
    '    $s = $ws.CreateShortcut($p)',
    '    if (-not $s.TargetPath) { continue }',
    '    $leaf = Split-Path -Leaf $s.TargetPath',
    '    if ($leaf -match "^antigravity\\.exe$") {',
    '      $lnkArgs = [string]$s.Arguments',
    '      if ($lnkArgs -notmatch "(?:^|\\s)--remote-debugging-port(?:=\\S+|\\s+\\d+|\\b)") {',
    '        if ($lnkArgs -notmatch "(?:^|\\s)--remote-debugging-address(?:=\\S+|\\s+\\S+|\\b)") {',
    `          $lnkArgs = ($lnkArgs + " ${debugAddressFlag}").Trim()`,
    '        }',
    `        $s.Arguments = ($lnkArgs + " ${debugPortFlag}").Trim()`,
    '        $s.Save()',
    '        $changed += $p',
    '      }',
    '    }',
    '  } catch {}',
    '}',
    'ConvertTo-Json -Compress -InputObject @($changed)',
  ].join('\n');

  const updated = parseStringArrayJson(
    await runPowerShell(script, { ...env, ANTIGRAVITY_SKIN_LNK_LIST: JSON.stringify(candidates) }),
  );
  if (updated.length && dataDir) {
    const statePath = join(dataDir, launcherStateName);
    const previous = await readJsonFile<LauncherState>(statePath, { shortcuts: [] });
    const shortcuts = Array.isArray(previous.shortcuts) ? [...previous.shortcuts] : [];
    const seen = new Set(shortcuts.map((item) => item.toLowerCase()));
    for (const item of updated) {
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        shortcuts.push(item);
      }
    }
    await writePreference(statePath, `${JSON.stringify({ shortcuts }, null, 2)}\n`).catch(() => undefined);
  }
  return { updated };
}

export async function restoreAntigravityShortcuts({
  home = homedir(),
  dataDir = pluginData,
  env = process.env,
  platform = process.platform,
  sandbox = resolve(home).toLowerCase() !== resolve(homedir()).toLowerCase(),
  keepDebugPort,
  runPowerShell = defaultRunPowerShell,
}: ShortcutOptions = {}): Promise<{ restored: string[] }> {
  if (platform !== 'win32') return { restored: [] };
  const statePath = dataDir ? join(dataDir, launcherStateName) : '';
  const state = statePath ? await readJsonFile<LauncherState>(statePath, { shortcuts: [] }) : { shortcuts: [] };
  const recorded = Array.isArray(state.shortcuts) ? state.shortcuts.filter((item) => typeof item === 'string' && item) : [];
  const discovered = await windowsShortcutCandidates({ home, env, sandbox, runPowerShell });
  const candidates = [...new Set([...recorded, ...discovered])];
  const preservePort = keepDebugPort ?? await isPowertoolsActive(home);
  let restored: string[] = [];

  if (candidates.length) {
    const script = [
      '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)',
      '$paths = @()',
      'foreach ($item in ($env:ANTIGRAVITY_SKIN_LNK_LIST | ConvertFrom-Json)) { if ($item) { $paths += [string]$item } }',
      '$recordedSet = New-Object System.Collections.Generic.HashSet[string] ([System.StringComparer]::OrdinalIgnoreCase)',
      'foreach ($r in ($env:ANTIGRAVITY_SKIN_RECORDED_LNK | ConvertFrom-Json)) { if ($r) { [void]$recordedSet.Add([string]$r) } }',
      '$keepPort = $env:ANTIGRAVITY_SKIN_KEEP_PORT -eq "1"',
      '$ws = New-Object -ComObject WScript.Shell',
      '$changed = @()',
      'foreach ($p in $paths) {',
      '  try {',
      '    if (-not $p -or -not (Test-Path -LiteralPath $p)) { continue }',
      '    $s = $ws.CreateShortcut($p)',
      '    if (-not $s.TargetPath) { continue }',
      '    $leaf = Split-Path -Leaf $s.TargetPath',
      '    if ($leaf -notmatch "^antigravity\\.exe$") { continue }',
      '    $lnkArgs = [string]$s.Arguments',
      '    $isOwned = $recordedSet.Contains($p) -or ($lnkArgs -match "(?:^|\\s)--remote-debugging-address=127\\.0\\.0\\.1(?=\\s|$)")',
      '    if (-not $isOwned) { continue }',
      '    $next = $lnkArgs -replace "(?:^|\\s+)--remote-debugging-address=127\\.0\\.0\\.1(?=\\s|$)", " "',
      '    if (-not $keepPort) {',
      '      $next = $next -replace "(?:^|\\s+)--remote-debugging-port=0(?=\\s|$)", " "',
      '    }',
      '    $next = ($next -replace "\\s{2,}", " ").Trim()',
      '    if ($next -cne $lnkArgs.Trim()) {',
      '      $s.Arguments = $next',
      '      $s.Save()',
      '      $changed += $p',
      '    }',
      '  } catch {}',
      '}',
      'ConvertTo-Json -Compress -InputObject @($changed)',
    ].join('\n');

    restored = parseStringArrayJson(
      await runPowerShell(script, {
        ...env,
        ANTIGRAVITY_SKIN_LNK_LIST: JSON.stringify(candidates),
        ANTIGRAVITY_SKIN_RECORDED_LNK: JSON.stringify(recorded),
        ANTIGRAVITY_SKIN_KEEP_PORT: preservePort ? '1' : '0',
      }),
    );
  }

  if (dataDir) {
    await unlink(join(dataDir, launcherStateName)).catch(() => undefined);
    await unlink(join(dataDir, relaunchStateName)).catch(() => undefined);
    await unlink(join(dataDir, relaunchScriptName)).catch(() => undefined);
  }
  return { restored };
}

export async function shouldPromptRelaunch({
  dataDir = pluginData,
  home = homedir(),
  env = process.env,
  now = Date.now(),
}: PromptDecisionOptions = {}): Promise<{ prompt: boolean; reason: string }> {
  if (!hasInteractiveSession(env) || env.ANTIGRAVITY_SKIN_NO_PROMPT === '1') {
    return { prompt: false, reason: 'non-interactive' };
  }
  if (dataDir) {
    const state = await readJsonFile<RelaunchState>(join(dataDir, relaunchStateName), {});
    if (state.lastPromptLsAddress && state.lastPromptLsAddress === env.ANTIGRAVITY_LS_ADDRESS) {
      return { prompt: false, reason: 'already-prompted-session' };
    }
    if (
      (typeof state.lastPromptAt === 'number' && now - state.lastPromptAt >= -5_000 && now - state.lastPromptAt < promptCooldownMs)
      || (typeof state.lastRelaunchAt === 'number' && now - state.lastRelaunchAt >= -5_000 && now - state.lastRelaunchAt < promptCooldownMs)
    ) {
      return { prompt: false, reason: 'cooldown' };
    }
  }
  if (await hasPowertoolsHandledSession({ home, env, now })) {
    return { prompt: false, reason: 'powertools-handled' };
  }
  return { prompt: true, reason: 'ready' };
}

export function buildRelaunchScript({
  executable,
  launcherPath,
  env = process.env,
  fallbackArgs = [],
  fallbackEnv = {},
}: {
  executable: string;
  launcherPath?: string;
  env?: NodeJS.ProcessEnv;
  fallbackArgs?: readonly string[];
  fallbackEnv?: Record<string, string | undefined>;
}): string {
  const preserveEnvLines: string[] = [];
  if (env.ANTIGRAVITY_USER_DATA_DIR) {
    preserveEnvLines.push(`$env:ANTIGRAVITY_USER_DATA_DIR = ${psSingleQuote(env.ANTIGRAVITY_USER_DATA_DIR)}`);
  }
  if (env.ANTIGRAVITY_EXE) {
    preserveEnvLines.push(`$env:ANTIGRAVITY_EXE = ${psSingleQuote(env.ANTIGRAVITY_EXE)}`);
  }

  const fallbackEnvLines: string[] = [];
  for (const [key, value] of Object.entries(fallbackEnv)) {
    if (value === undefined || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    fallbackEnvLines.push(`  $env:${key} = ${psSingleQuote(value)}`);
  }

  const profileArgs = env.ANTIGRAVITY_USER_DATA_DIR ? [`--user-data-dir=${env.ANTIGRAVITY_USER_DATA_DIR}`] : [];
  const directArgs = [...profileArgs, debugAddressFlag, debugPortFlag, ...fallbackArgs];
  const directArgsExpr = `@(${directArgs.map(psSingleQuote).join(', ')})`;

  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    'Start-Sleep -Milliseconds 350',
    `$target = ${psSingleQuote(executable)}`,
    `$launcher = ${psSingleQuote(launcherPath || '')}`,
    "Remove-Item Env:ELECTRON_RUN_AS_NODE,Env:NODE_OPTIONS,Env:ANTIGRAVITY_LS_ADDRESS,Env:ANTIGRAVITY_CSRF_TOKEN,Env:ANTIGRAVITY_AGENTAPI_EXE -ErrorAction SilentlyContinue",
    "Get-ChildItem Env:ANTIGRAVITY_SIDECAR_* -ErrorAction SilentlyContinue | ForEach-Object { Remove-Item -LiteralPath ('Env:' + $_.Name) -ErrorAction SilentlyContinue }",
    ...preserveEnvLines,
    'function Get-AgyPids {',
    '  $cim = @(Get-CimInstance Win32_Process -Filter "Name=\'Antigravity.exe\'" -ErrorAction SilentlyContinue)',
    '  if ($cim.Count -gt 0) {',
    '    return @($cim | Where-Object {',
    '      -not $_.ExecutablePath -or $_.ExecutablePath.Equals($target, [System.StringComparison]::OrdinalIgnoreCase)',
    '    } | ForEach-Object { [int]$_.ProcessId })',
    '  }',
    "  return @(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue | Where-Object {",
    '    -not $_.Path -or $_.Path.Equals($target, [System.StringComparison]::OrdinalIgnoreCase)',
    '  } | ForEach-Object { [int]$_.Id })',
    '}',
    "foreach ($p in @(Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue)) {",
    '  if ($p.MainWindowHandle -ne 0 -and (-not $p.Path -or $p.Path.Equals($target, [System.StringComparison]::OrdinalIgnoreCase))) {',
    '    [void]$p.CloseMainWindow()',
    '  }',
    '}',
    '$deadline = (Get-Date).AddSeconds(3)',
    'while ((Get-Date) -lt $deadline) {',
    '  if ((Get-AgyPids).Count -eq 0) { break }',
    '  Start-Sleep -Milliseconds 250',
    '}',
    'foreach ($pidToKill in (Get-AgyPids)) {',
    '  Stop-Process -Id $pidToKill -Force',
    '}',
    '$waitExit = (Get-Date).AddSeconds(6)',
    'while ((Get-Date) -lt $waitExit) {',
    '  if ((Get-AgyPids).Count -eq 0) { break }',
    '  Start-Sleep -Milliseconds 250',
    '}',
    'Start-Sleep -Milliseconds 400',
    'if ($launcher -and (Test-Path -LiteralPath $launcher)) {',
    "  Start-Process -FilePath $launcher -ArgumentList '--launch'",
    '} else {',
    ...fallbackEnvLines,
    `  Start-Process -FilePath $target -WorkingDirectory (Split-Path -Parent $target) -ArgumentList ${directArgsExpr}`,
    '}',
    'Remove-Item -LiteralPath $PSCommandPath -Force',
  ].join('\r\n');
}

export async function scheduleAntigravityRelaunch({
  executable,
  launcherPath,
  dataDir = pluginData,
  home = homedir(),
  env = process.env,
  platform = process.platform,
  now = Date.now(),
  spawnProcess = spawn,
}: RelaunchOptions): Promise<{ scheduled: boolean; target: string; viaLauncher: boolean; scriptPath?: string }> {
  if (platform !== 'win32' || !executable) {
    return { scheduled: false, target: executable, viaLauncher: false };
  }

  const statePath = join(dataDir, relaunchStateName);
  const previous = await readJsonFile<RelaunchState>(statePath, {});
  await writePreference(statePath, `${JSON.stringify({
    ...previous,
    lastRelaunchAt: now,
    lastPromptLsAddress: env.ANTIGRAVITY_LS_ADDRESS || previous.lastPromptLsAddress,
  }, null, 2)}\n`).catch(() => undefined);

  const validLauncher = launcherPath && (await stat(launcherPath).catch(() => undefined))?.isFile()
    ? launcherPath
    : undefined;

  let fallbackArgs: string[] = [];
  const fallbackEnv: Record<string, string | undefined> = {};
  const powertools = await powertoolsLaunch(home, cleanGuiEnv(env)).catch(() => undefined);
  if (powertools) {
    fallbackArgs = powertools.args;
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'AGY_POWERTOOLS_PROXY_SPEC', 'GODEBUG']) {
      if (powertools.env[key]) fallbackEnv[key] = powertools.env[key];
    }
  }

  await mkdir(dataDir, { recursive: true });
  const scriptPath = join(dataDir, relaunchScriptName);
  const relaunchBody = buildRelaunchScript({
    executable,
    launcherPath: validLauncher,
    env,
    fallbackArgs,
    fallbackEnv,
  });
  await writeFile(scriptPath, `\uFEFF${relaunchBody}\r\n`, 'utf8');

  // Spawn outside Antigravity's Win32 Job Object via Explorer.exe Desktop COM so closing Antigravity does not kill the relauncher.
  const triggerScript = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$psExe = Join-Path $env:SystemRoot 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'",
    '$script = $env:ANTIGRAVITY_SKIN_RELAUNCH_SCRIPT',
    '$psArgs = \'-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "\' + $script + \'"\'',
    '$launched = $false',
    'try {',
    "  $shellWin = [Activator]::CreateInstance([Type]::GetTypeFromCLSID([Guid]'9BA05972-F6A8-11CF-A442-00A0C90A8F39'))",
    '  $hwnd = 0',
    '  $disp = $shellWin.FindWindowSW(0, 0, 8, [ref]$hwnd, 1)',
    '  if ($disp -and $disp.Document -and $disp.Document.Application) {',
    "    $disp.Document.Application.ShellExecute($psExe, $psArgs, '', 'open', 0)",
    '    $launched = $true',
    '  }',
    '} catch {}',
    'if (-not $launched) {',
    '  try {',
    '    Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class AntigravitySkinBreakaway {',
    '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
    '  public struct STARTUPINFO {',
    '    public int cb; public string lpReserved; public string lpDesktop; public string lpTitle;',
    '    public int dwX; public int dwY; public int dwXSize; public int dwYSize;',
    '    public int dwXCountChars; public int dwYCountChars; public int dwFillAttribute; public int dwFlags;',
    '    public short wShowWindow; public short cbReserved2; public IntPtr lpReserved2;',
    '    public IntPtr hStdInput; public IntPtr hStdOutput; public IntPtr hStdError;',
    '  }',
    '  [StructLayout(LayoutKind.Sequential)]',
    '  public struct PROCESS_INFORMATION { public IntPtr hProcess; public IntPtr hThread; public int dwProcessId; public int dwThreadId; }',
    '  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]',
    '  public static extern bool CreateProcessW(string app, string cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref STARTUPINFO si, out PROCESS_INFORMATION pi);',
    '  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);',
    '  public static bool Run(string cmd) {',
    '    var si = new STARTUPINFO(); si.cb = Marshal.SizeOf(si); si.dwFlags = 1; si.wShowWindow = 0;',
    '    PROCESS_INFORMATION pi;',
    '    if (!CreateProcessW(null, cmd, IntPtr.Zero, IntPtr.Zero, false, 0x01000000u | 0x08000000u, IntPtr.Zero, null, ref si, out pi)) return false;',
    '    CloseHandle(pi.hThread); CloseHandle(pi.hProcess); return true;',
    '  }',
    '}',
    '"@',
    '    if ([AntigravitySkinBreakaway]::Run(\'"\' + $psExe + \'" \' + $psArgs)) { $launched = $true }',
    '  } catch {}',
    '}',
    'if (-not $launched) {',
    "  Start-Process -FilePath $psExe -ArgumentList @('-NoProfile','-NonInteractive','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File',$script) -WindowStyle Hidden",
    '}',
  ].join('\r\n');

  const encoded = Buffer.from(triggerScript, 'utf16le').toString('base64');
  const child = spawnProcess(
    powershell,
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    {
      windowsHide: true,
      stdio: 'ignore',
      env: { ...cleanGuiEnv(env), ANTIGRAVITY_SKIN_RELAUNCH_SCRIPT: scriptPath },
    },
  );
  child.on?.('error', () => undefined);
  child.unref?.();
  return { scheduled: true, target: executable, viaLauncher: Boolean(validLauncher), scriptPath };
}

export async function maybePromptRelaunch({
  executable,
  launcherPath,
  dataDir = pluginData,
  home = homedir(),
  env = process.env,
  platform = process.platform,
  now = Date.now(),
  healedShortcuts = 0,
  spawnProcess = spawn,
  relaunch = scheduleAntigravityRelaunch,
}: PromptRelaunchOptions): Promise<{ prompted: boolean; reason: string }> {
  if (platform !== 'win32') return { prompted: false, reason: 'unsupported-platform' };
  const decision = await shouldPromptRelaunch({ dataDir, home, env, now });
  if (!decision.prompt) return { prompted: false, reason: decision.reason };
  if (!executable) return { prompted: false, reason: 'executable-not-found' };

  const statePath = join(dataDir, relaunchStateName);
  const previous = await readJsonFile<RelaunchState>(statePath, {});
  await writePreference(statePath, `${JSON.stringify({
    ...previous,
    lastPromptAt: now,
    lastPromptLsAddress: env.ANTIGRAVITY_LS_ADDRESS,
  }, null, 2)}\n`).catch(() => undefined);

  const healedNote = healedShortcuts > 0 ? '\n已自动修复 Antigravity 快捷方式。' : '';
  const message =
    `检测到 Antigravity 未开启调试接口（通常发生在客户端刚升级后），Antigravity Skin 暂时无法加载。${healedNote}\n\n`
    + '是否现在重启 Antigravity 以重新启用皮肤？（当前会话记录会自动保留）';

  const child = spawnProcess(
    powershell,
    [
      '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command',
      "$ws = New-Object -ComObject WScript.Shell; $ans = $ws.Popup($env:ANTIGRAVITY_SKIN_PROMPT_TEXT, 0, 'Antigravity Skin', 65 + 4096); if ($ans -eq 1) { exit 10 } else { exit 0 }",
    ],
    {
      windowsHide: true,
      stdio: 'ignore',
      env: { ...env, ANTIGRAVITY_SKIN_PROMPT_TEXT: message },
    },
  );
  child.on?.('error', () => undefined);
  child.on?.('exit', (code) => {
    if (code === 10) {
      void relaunch({ executable, launcherPath, dataDir, home, env, platform }).catch(() => undefined);
    }
  });
  child.unref?.();
  return { prompted: true, reason: 'ready' };
}

export interface DebugPortMonitorOptions {
  executable: string;
  launcherPath?: string;
  missingPollsBeforePrompt?: number;
  env?: NodeJS.ProcessEnv;
  healShortcuts?: () => Promise<{ updated: string[] }>;
  promptRelaunch?: (options: {
    executable: string;
    launcherPath?: string;
    healedShortcuts: number;
  }) => Promise<{ prompted: boolean; reason: string }>;
}

export function createDebugPortMonitor({
  executable,
  launcherPath,
  missingPollsBeforePrompt = defaultMissingPortPolls,
  env = process.env,
  healShortcuts = () => configureAntigravityShortcuts(),
  promptRelaunch = (options) => maybePromptRelaunch(options),
}: DebugPortMonitorOptions) {
  let everConnected = false;
  let missingPolls = 0;
  let shortcutsHealed = false;
  let healedShortcuts = 0;
  let promptAttempted = false;

  return {
    onConnected() {
      everConnected = true;
      missingPolls = 0;
    },
    async onMissing() {
      if (everConnected) return;
      missingPolls += 1;
      if (!shortcutsHealed && hasInteractiveSession(env)) {
        shortcutsHealed = true;
        healedShortcuts = (await healShortcuts().catch(() => ({ updated: [] }))).updated.length;
      }
      if (missingPolls >= missingPollsBeforePrompt && !promptAttempted) {
        promptAttempted = true;
        await promptRelaunch({ executable, launcherPath, healedShortcuts }).catch(() => undefined);
      }
    },
  };
}
