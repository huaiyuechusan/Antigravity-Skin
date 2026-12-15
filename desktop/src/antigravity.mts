import { execFile, spawn } from 'node:child_process';
import { readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, normalize } from 'node:path';
import { promisify } from 'node:util';
import { CdpConnection } from './cdp.mjs';

const exec = promisify(execFile);
export const customProfile = process.env.ANTIGRAVITY_USER_DATA_DIR;
export const profile = customProfile || join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity');
const portFile = process.env.ANTIGRAVITY_CDP_PORT_FILE || process.env.AGY_BROWSER_ACTIVE_PORT_FILE
  || join(profile, 'DevToolsActivePort');
const system32 = join(process.env.SystemRoot || 'C:\\Windows', 'System32');
export const powershell = join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const netstat = join(system32, 'netstat.exe');

async function existingAntigravity(candidate: string | undefined): Promise<string | undefined> {
  if (!candidate || !isAbsolute(candidate) || basename(candidate).toLowerCase() !== 'antigravity.exe') return;
  if ((await stat(candidate).catch(() => undefined))?.isFile()) return realpath(candidate);
}

export async function findAntigravity(custom = process.env.ANTIGRAVITY_EXE, env = process.env): Promise<string> {
  if (custom) {
    const resolved = await existingAntigravity(custom);
    if (resolved) return resolved;
    throw new Error('找不到 Antigravity App。自定义安装目录可用 ANTIGRAVITY_EXE 指定 Antigravity.exe。');
  }
  const agentExe = env.ANTIGRAVITY_AGENTAPI_EXE;
  const fromAgent = agentExe && isAbsolute(agentExe)
    ? join(dirname(dirname(dirname(agentExe))), 'Antigravity.exe')
    : undefined;
  const localAppData = env.LOCALAPPDATA || (env === process.env ? join(homedir(), 'AppData', 'Local') : undefined);
  const programFiles = env.ProgramFiles || env.PROGRAMFILES;
  const programFilesX86 = env['ProgramFiles(x86)'] || env['PROGRAMFILES(X86)'];
  const candidates = [
    fromAgent,
    localAppData && join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
    programFiles && join(programFiles, 'Antigravity', 'Antigravity.exe'),
    programFilesX86 && join(programFilesX86, 'Antigravity', 'Antigravity.exe'),
  ];
  for (const candidate of candidates) {
    const resolved = await existingAntigravity(candidate);
    if (resolved) return resolved;
  }
  throw new Error('找不到 Antigravity App。自定义安装目录可用 ANTIGRAVITY_EXE 指定 Antigravity.exe。');
}

export async function resolveAntigravityExecutable(saved?: string, env = process.env): Promise<string> {
  if (env.ANTIGRAVITY_EXE) return findAntigravity(env.ANTIGRAVITY_EXE, env);
  const agentExe = env.ANTIGRAVITY_AGENTAPI_EXE;
  const fromAgent = agentExe && isAbsolute(agentExe)
    ? join(dirname(dirname(dirname(agentExe))), 'Antigravity.exe')
    : undefined;
  const localAppData = env.LOCALAPPDATA || (env === process.env ? join(homedir(), 'AppData', 'Local') : undefined);
  const programFiles = env.ProgramFiles || env.PROGRAMFILES;
  const programFilesX86 = env['ProgramFiles(x86)'] || env['PROGRAMFILES(X86)'];
  const candidates = [
    fromAgent,
    saved,
    localAppData && join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
    programFiles && join(programFiles, 'Antigravity', 'Antigravity.exe'),
    programFilesX86 && join(programFilesX86, 'Antigravity', 'Antigravity.exe'),
  ];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const resolved = await existingAntigravity(candidate);
    if (resolved) return resolved;
  }
  throw new Error('找不到 Antigravity App。自定义安装目录可用 ANTIGRAVITY_EXE 指定 Antigravity.exe。');
}

export function parseNetstatListeningPids(stdout: string, port: number): number[] {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return [];
  const listener = new RegExp(`^\\s*TCP\\s+(?:127\\.0\\.0\\.1|0\\.0\\.0\\.0):${port}\\s+0\\.0\\.0\\.0:0\\s+\\S+\\s+(\\d+)\\s*$`, 'i');
  const pids: number[] = [];
  const seen = new Set<number>();
  for (const line of stdout.split(/\r?\n/)) {
    const match = listener.exec(line);
    if (!match) continue;
    const pid = Number(match[1]);
    if (Number.isInteger(pid) && pid > 0 && !seen.has(pid)) {
      seen.add(pid);
      pids.push(pid);
    }
  }
  return pids;
}

export async function matchesExecutablePath(candidatePath: string, executable: string): Promise<boolean> {
  const trimmed = candidatePath.trim();
  if (!trimmed) return false;
  const normalizedTarget = normalize(executable).toLowerCase();
  if (normalize(trimmed).toLowerCase() === normalizedTarget) return true;
  const [realCandidate, realTarget] = await Promise.all([
    realpath(trimmed).catch(() => undefined),
    realpath(executable).catch(() => undefined),
  ]);
  return Boolean(realCandidate && realTarget && normalize(realCandidate).toLowerCase() === normalize(realTarget).toLowerCase());
}

export async function attachAntigravity(executable: string): Promise<CdpConnection | undefined> {
  const contents = await readFile(portFile, 'utf8').catch(() => '');
  const [portText = '', address = ''] = contents.trim().split(/\r?\n/);
  const port = Number(portText);
  if (!/^\d{1,5}$/.test(portText) || port < 1 || port > 65_535
    || !/^\/devtools\/browser\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(address)) return;

  const netstatOutput = await exec(netstat, ['-ano', '-p', 'tcp'], {
    windowsHide: true,
    timeout: 6_000,
  }).then(({ stdout }) => stdout).catch(() => '');
  const pids = parseNetstatListeningPids(netstatOutput, port);
  if (!pids.length) return;

  const command = [
    '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)',
    `foreach ($procId in @(${pids.join(', ')})) {`,
    '  $path = (Get-Process -Id $procId -ErrorAction SilentlyContinue).Path',
    '  if (-not $path) {',
    '    $path = (Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue).ExecutablePath',
    '  }',
    '  if ($path) { Write-Output $path }',
    '}',
  ].join('\n');
  const owner = await exec(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], {
    windowsHide: true,
    timeout: 8_000,
  }).then(({ stdout }) => stdout).catch(() => '');
  const ownerPaths = owner.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  let sameApp = false;
  for (const ownerPath of ownerPaths) {
    if (await matchesExecutablePath(ownerPath, executable)) {
      sameApp = true;
      break;
    }
  }
  if (!sameApp) return;

  const connection = await CdpConnection.fromWebSocket(`ws://127.0.0.1:${port}${address}`).catch(() => undefined);
  if (!connection) return;
  try {
    await connection.send('Browser.getVersion');
    return connection;
  } catch {
    connection.close();
  }
}

export function powertoolsProxyLaunch(settings: Record<string, unknown>, environment: NodeJS.ProcessEnv) {
  const env = { ...environment };
  if (!settings.proxyEnabled) return { args: [], env };

  const raw = typeof settings.proxyUrl === 'string' ? settings.proxyUrl.trim() : '';
  const proxy = URL.parse(raw);
  if (!proxy || raw.length > 256 || /[\x00-\x1f\x7f\s'"`\\;$|&<>]/.test(raw)
    || !['http:', 'https:', 'socks5:', 'socks5h:'].includes(proxy.protocol)
    || !proxy.hostname || (proxy.pathname && proxy.pathname !== '/') || proxy.search || proxy.hash) {
    throw new Error('无法沿用 Agy Powertools 的代理设置。请从 Powertools 启动 Antigravity。');
  }

  const bypass = typeof settings.proxyBypass === 'string' && !/[\x00-\x1f\x7f'"`\\$|&<>]/.test(settings.proxyBypass)
    ? settings.proxyBypass : '';
  const bypassHosts = new Map<string, string>();
  for (const host of ['localhost', '127.0.0.1', '::1', ...bypass.split(/[,;\s]+/)]) {
    const value = host === '[::1]' ? '::1' : host;
    if (value && !bypassHosts.has(value.toLowerCase())) bypassHosts.set(value.toLowerCase(), value);
  }
  const hosts = [...bypassHosts.values()];
  const proxyUrl = proxy.href.replace(/\/$/, '');
  const forceHttp1 = Boolean(settings.proxyForceHttp1);
  Object.assign(env, {
    HTTP_PROXY: proxyUrl,
    HTTPS_PROXY: proxyUrl,
    ALL_PROXY: proxyUrl,
    NO_PROXY: hosts.join(','),
    AGY_POWERTOOLS_PROXY_SPEC: `${proxyUrl}|${hosts.join(',')}|${forceHttp1 ? 'h1' : 'auto'}`,
  });
  for (const key of Object.keys(env)) {
    if (['http_proxy', 'https_proxy', 'all_proxy', 'no_proxy', 'agy_powertools_proxy_spec']
      .includes(key.toLowerCase()) && key !== key.toUpperCase()) delete env[key];
  }
  const goSettings = (env.GODEBUG || '').split(',').filter((item) => item && !item.trim().startsWith('http2client='));
  if (forceHttp1) goSettings.push('http2client=0');
  if (goSettings.length) env.GODEBUG = goSettings.join(',');
  else delete env.GODEBUG;

  const chromiumProtocol = proxy.protocol === 'socks5h:' ? 'socks5:' : proxy.protocol;
  return {
    args: [
      `--proxy-server=${chromiumProtocol}//${proxy.host}`,
      `--proxy-bypass-list=${hosts.map((host) => host === '::1' ? '[::1]' : host).join(';')}`,
    ],
    env,
  };
}

export async function powertoolsLaunch(home = homedir(), environment: NodeJS.ProcessEnv = process.env) {
  const plugin = join(home, '.gemini', 'config', 'plugins', 'agy-powertools', 'plugin.json');
  if (!(await stat(plugin).catch(() => undefined))?.isFile()) return;
  const settingsPath = join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools', 'settings.json');
  try {
    const text = await readFile(settingsPath, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '{}';
      throw error;
    });
    return powertoolsProxyLaunch(JSON.parse(text) as Record<string, unknown>, environment);
  } catch {
    throw new Error('无法读取 Agy Powertools 的启动设置。请从 Powertools 启动 Antigravity。');
  }
}

export async function launchAntigravity(executable: string): Promise<void> {
  const profileArgs = customProfile ? [`--user-data-dir=${customProfile}`] : [];
  const powertools = await powertoolsLaunch();
  return new Promise((resolve, reject) => {
    const app = spawn(executable, [
      ...profileArgs, '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', ...(powertools?.args ?? []),
    ], {
      cwd: dirname(executable),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: powertools?.env ?? process.env,
    });
    app.once('error', reject);
    app.once('spawn', () => {
      app.unref();
      resolve();
    });
  });
}
