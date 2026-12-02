import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const compiledDir = process.env.ANTIGRAVITY_SKIN_TEST_OUT_DIR;
if (!compiledDir) {
  throw new Error('ANTIGRAVITY_SKIN_TEST_OUT_DIR must point to compiled desktop JS output.');
}

const antigravityMod = await import(pathToFileURL(join(compiledDir, 'antigravity.mjs')).href);
const selfHealMod = await import(pathToFileURL(join(compiledDir, 'self-heal.mjs')).href);

const { resolveAntigravityExecutable, powershell } = antigravityMod;
const {
  buildRelaunchScript,
  configureAntigravityShortcuts,
  createDebugPortMonitor,
  debugAddressFlag,
  debugPortFlag,
  hasPowertoolsHandledSession,
  injectDebugArgs,
  isPowertoolsActive,
  maybePromptRelaunch,
  promptCooldownMs,
  removeDebugArgs,
  restoreAntigravityShortcuts,
  scheduleAntigravityRelaunch,
  shouldPromptRelaunch,
} = selfHealMod;

async function makeTempSandbox(prefix) {
  const base = join(root, '.build-env', 'tmp');
  await mkdir(base, { recursive: true });
  return mkdtemp(join(base, prefix));
}

async function createWindowsShortcut(linkPath, targetPath, args = '') {
  await mkdir(dirname(linkPath), { recursive: true });
  const script = [
    '$ws = New-Object -ComObject WScript.Shell',
    '$s = $ws.CreateShortcut($env:TEST_LNK_PATH)',
    '$s.TargetPath = $env:TEST_LNK_TARGET',
    '$s.Arguments = $env:TEST_LNK_ARGS',
    '$s.Save()',
  ].join('\n');
  await exec(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 8_000,
    env: {
      ...process.env,
      TEST_LNK_PATH: linkPath,
      TEST_LNK_TARGET: targetPath,
      TEST_LNK_ARGS: args,
    },
  });
}

async function readWindowsShortcutArgs(linkPath) {
  const script = [
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    '$ws = New-Object -ComObject WScript.Shell',
    '$s = $ws.CreateShortcut($env:TEST_LNK_PATH)',
    'Write-Output ([string]$s.Arguments)',
  ].join('\n');
  const { stdout } = await exec(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 8_000,
    env: { ...process.env, TEST_LNK_PATH: linkPath },
  });
  return stdout.trim();
}

test('injectDebugArgs and removeDebugArgs handle existing and coexisting flags', () => {
  assert.equal(injectDebugArgs(''), `${debugAddressFlag} ${debugPortFlag}`);
  assert.equal(injectDebugArgs('--foo=bar'), `--foo=bar ${debugAddressFlag} ${debugPortFlag}`);
  assert.equal(injectDebugArgs('--remote-debugging-port=0'), '--remote-debugging-port=0');
  assert.equal(injectDebugArgs('--foo --remote-debugging-port=9222'), '--foo --remote-debugging-port=9222');
  assert.equal(injectDebugArgs(debugAddressFlag), `${debugAddressFlag} ${debugPortFlag}`);

  assert.equal(
    removeDebugArgs(`--foo ${debugAddressFlag} ${debugPortFlag}`, false),
    '--foo',
  );
  assert.equal(
    removeDebugArgs(`--foo ${debugAddressFlag} ${debugPortFlag}`, true),
    `--foo ${debugPortFlag}`,
  );
});

test('resolveAntigravityExecutable prioritizes explicit env, then agent exe, then saved, then standard fallback', async () => {
  const temp = await makeTempSandbox('self-heal-resolve-');
  try {
    const agentRoot = join(temp, 'from-agent');
    const agentBin = join(agentRoot, 'resources', 'app', 'agentapi.exe');
    const agentExe = join(agentRoot, 'Antigravity.exe');
    const localAppData = join(temp, 'local');
    const standardExe = join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe');
    const customExe = join(temp, 'custom', 'Antigravity.exe');

    await mkdir(dirname(agentBin), { recursive: true });
    await mkdir(dirname(standardExe), { recursive: true });
    await mkdir(dirname(customExe), { recursive: true });
    await writeFile(agentBin, '');
    await writeFile(agentExe, '');
    await writeFile(standardExe, '');
    await writeFile(customExe, '');

    const fromExplicit = await resolveAntigravityExecutable(standardExe, {
      ANTIGRAVITY_EXE: customExe,
      ANTIGRAVITY_AGENTAPI_EXE: agentBin,
      LOCALAPPDATA: localAppData,
    });
    assert.equal(fromExplicit.toLowerCase(), customExe.toLowerCase());

    const fromAgent = await resolveAntigravityExecutable(join(temp, 'missing', 'Antigravity.exe'), {
      ANTIGRAVITY_AGENTAPI_EXE: agentBin,
      LOCALAPPDATA: localAppData,
    });
    assert.equal(fromAgent.toLowerCase(), agentExe.toLowerCase());

    const fromFallback = await resolveAntigravityExecutable(join(temp, 'stale', 'Antigravity.exe'), {
      LOCALAPPDATA: localAppData,
    });
    assert.equal(fromFallback.toLowerCase(), standardExe.toLowerCase());

    await assert.rejects(
      () => resolveAntigravityExecutable(standardExe, { ANTIGRAVITY_EXE: join(temp, 'nope', 'Antigravity.exe') }),
      /找不到 Antigravity App/,
    );
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('configureAntigravityShortcuts and restoreAntigravityShortcuts update real Windows shortcuts safely', async () => {
  const temp = await makeTempSandbox('self-heal-lnk-');
  try {
    const home = join(temp, 'home');
    const dataDir = join(temp, 'data');
    const fakeExe = join(temp, 'Programs', 'Antigravity', 'Antigravity.exe');
    const fakeLauncher = join(temp, 'plugin', 'Launcher.exe');
    const fakeOther = join(temp, 'other', 'notepad.exe');
    await mkdir(dirname(fakeExe), { recursive: true });
    await mkdir(dirname(fakeLauncher), { recursive: true });
    await mkdir(dirname(fakeOther), { recursive: true });
    await writeFile(fakeExe, '');
    await writeFile(fakeLauncher, '');
    await writeFile(fakeOther, '');

    const desktopLnk = join(home, 'Desktop', 'Antigravity.lnk');
    const nestedLnk = join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Antigravity', 'Antigravity.lnk');
    const skinLnk = join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Antigravity (Skin).lnk');
    const prePatchedLnk = join(home, 'Desktop', 'Antigravity PrePatched.lnk');
    const otherLnk = join(home, 'Desktop', 'Other.lnk');

    await createWindowsShortcut(desktopLnk, fakeExe, '');
    await createWindowsShortcut(nestedLnk, fakeExe, '--custom-flag');
    await createWindowsShortcut(skinLnk, fakeLauncher, '--launch');
    await createWindowsShortcut(prePatchedLnk, fakeExe, '--remote-debugging-port=0');
    await createWindowsShortcut(otherLnk, fakeOther, '--keep');

    const configured = await configureAntigravityShortcuts({ home, dataDir, sandbox: true });
    assert.equal(configured.updated.length, 2);
    assert.equal(await readWindowsShortcutArgs(desktopLnk), `${debugAddressFlag} ${debugPortFlag}`);
    assert.equal(await readWindowsShortcutArgs(nestedLnk), `--custom-flag ${debugAddressFlag} ${debugPortFlag}`);
    assert.equal(await readWindowsShortcutArgs(skinLnk), '--launch');
    assert.equal(await readWindowsShortcutArgs(prePatchedLnk), '--remote-debugging-port=0');
    assert.equal(await readWindowsShortcutArgs(otherLnk), '--keep');

    const secondPass = await configureAntigravityShortcuts({ home, dataDir, sandbox: true });
    assert.equal(secondPass.updated.length, 0);

    // Restore while preserving debug port (simulating active agy-powertools).
    const kept = await restoreAntigravityShortcuts({ home, dataDir, sandbox: true, keepDebugPort: true });
    assert.equal(kept.restored.length, 2);
    assert.equal(await readWindowsShortcutArgs(desktopLnk), debugPortFlag);
    assert.equal(await readWindowsShortcutArgs(nestedLnk), `--custom-flag ${debugPortFlag}`);
    assert.equal(await readWindowsShortcutArgs(prePatchedLnk), '--remote-debugging-port=0');

    // Re-add our flags and restore completely (no agy-powertools).
    await createWindowsShortcut(desktopLnk, fakeExe, '');
    await createWindowsShortcut(nestedLnk, fakeExe, '--custom-flag');
    await configureAntigravityShortcuts({ home, dataDir, sandbox: true });
    const fullRestore = await restoreAntigravityShortcuts({ home, dataDir, sandbox: true, keepDebugPort: false });
    assert.equal(fullRestore.restored.length, 2);
    assert.equal(await readWindowsShortcutArgs(desktopLnk), '');
    assert.equal(await readWindowsShortcutArgs(nestedLnk), '--custom-flag');
    assert.equal(await readWindowsShortcutArgs(prePatchedLnk), '--remote-debugging-port=0');
    assert.equal(await stat(join(dataDir, 'launcher-state.json')).catch(() => undefined), undefined);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('shouldPromptRelaunch enforces session dedupe, cooldown, and agy-powertools coexistence', async () => {
  const temp = await makeTempSandbox('self-heal-prompt-');
  try {
    const home = join(temp, 'home');
    const dataDir = join(home, '.gemini', 'antigravity', 'plugin_data', 'antigravity-skin');
    const ptPluginDir = join(home, '.gemini', 'config', 'plugins', 'agy-powertools');
    const ptDataDir = join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
    await mkdir(dataDir, { recursive: true });
    await mkdir(ptPluginDir, { recursive: true });
    await mkdir(ptDataDir, { recursive: true });

    const now = 1_700_000_000_000;
    const env = { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:41234' };

    assert.deepEqual(await shouldPromptRelaunch({ dataDir, home, env: {}, now }), { prompt: false, reason: 'non-interactive' });
    assert.deepEqual(
      await shouldPromptRelaunch({ dataDir, home, env: { ...env, ANTIGRAVITY_SKIN_NO_PROMPT: '1' }, now }),
      { prompt: false, reason: 'non-interactive' },
    );
    assert.deepEqual(await shouldPromptRelaunch({ dataDir, home, env, now }), { prompt: true, reason: 'ready' });

    // Coexistence: agy-powertools active check.
    await writeFile(join(ptPluginDir, 'plugin.json'), JSON.stringify({ name: 'agy-powertools' }));
    await writeFile(join(home, '.gemini', 'config', 'config.json'), JSON.stringify({
      plugins: { 'agy-powertools': { enabled: true } },
      sidecars: { 'agy-powertools/inspector': { enabled: true } },
    }));
    assert.equal(await isPowertoolsActive(home), true);

    await writeFile(join(ptDataDir, 'settings.json'), JSON.stringify({ enabled: false }));
    assert.equal(await isPowertoolsActive(home), false);
    await writeFile(join(ptDataDir, 'settings.json'), JSON.stringify({ enabled: true }));
    assert.equal(await isPowertoolsActive(home), true);

    // Coexistence: agy-powertools already prompted for this session.
    await writeFile(join(ptDataDir, 'relaunch-state.json'), JSON.stringify({
      lastPromptAt: now - 3000,
      lastPromptLsAddress: env.ANTIGRAVITY_LS_ADDRESS,
    }));
    assert.equal(await hasPowertoolsHandledSession({ home, env, now }), true);
    assert.deepEqual(await shouldPromptRelaunch({ dataDir, home, env, now }), { prompt: false, reason: 'powertools-handled' });

    // After cooldown with a new session, skin is allowed to prompt again.
    const later = now + promptCooldownMs + 1000;
    const nextEnv = { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:49999' };
    assert.deepEqual(await shouldPromptRelaunch({ dataDir, home, env: nextEnv, now: later }), { prompt: true, reason: 'ready' });

    // Same session already prompted by skin itself.
    await writeFile(join(dataDir, 'relaunch-state.json'), JSON.stringify({
      lastPromptAt: later - promptCooldownMs - 1000,
      lastPromptLsAddress: nextEnv.ANTIGRAVITY_LS_ADDRESS,
    }));
    assert.deepEqual(await shouldPromptRelaunch({ dataDir, home, env: nextEnv, now: later }), { prompt: false, reason: 'already-prompted-session' });

    // Within cooldown even with new session.
    await writeFile(join(dataDir, 'relaunch-state.json'), JSON.stringify({
      lastPromptAt: later - 5000,
      lastPromptLsAddress: '127.0.0.1:11111',
    }));
    assert.deepEqual(await shouldPromptRelaunch({ dataDir, home, env: nextEnv, now: later }), { prompt: false, reason: 'cooldown' });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('scheduleAntigravityRelaunch generates breakaway script and preserves launcher & proxy fallback', async () => {
  const temp = await makeTempSandbox('self-heal-relaunch-');
  try {
    const home = join(temp, 'home');
    const dataDir = join(temp, 'data');
    const fakeExe = join(temp, 'Antigravity.exe');
    const fakeLauncher = join(temp, 'Launcher.exe');
    await writeFile(fakeExe, '');
    await writeFile(fakeLauncher, '');

    // Configure agy-powertools proxy to verify fallback preservation.
    const ptPluginDir = join(home, '.gemini', 'config', 'plugins', 'agy-powertools');
    const ptDataDir = join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
    await mkdir(ptPluginDir, { recursive: true });
    await mkdir(ptDataDir, { recursive: true });
    await writeFile(join(ptPluginDir, 'plugin.json'), JSON.stringify({ name: 'agy-powertools' }));
    await writeFile(join(ptDataDir, 'settings.json'), JSON.stringify({
      proxyEnabled: true,
      proxyUrl: 'http://127.0.0.1:7897',
      proxyBypass: 'internal.local',
      proxyForceHttp1: true,
    }));

    const spawned = [];
    const mockSpawn = (command, args, options) => {
      spawned.push({ command, args, options });
      const emitter = new EventEmitter();
      emitter.unref = () => {};
      return emitter;
    };

    const now = 1_700_000_000_000;
    const res = await scheduleAntigravityRelaunch({
      executable: fakeExe,
      launcherPath: fakeLauncher,
      dataDir,
      home,
      env: {
        ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:45555',
        ANTIGRAVITY_SIDECAR_TOKEN: 'secret-token',
        ANTIGRAVITY_USER_DATA_DIR: join(temp, 'profile'),
      },
      now,
      spawnProcess: mockSpawn,
    });

    assert.equal(res.scheduled, true);
    assert.equal(res.viaLauncher, true);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].options.env.ANTIGRAVITY_SIDECAR_TOKEN, undefined);
    assert.equal(spawned[0].options.env.ANTIGRAVITY_LS_ADDRESS, undefined);
    assert.equal(spawned[0].options.env.ANTIGRAVITY_SKIN_RELAUNCH_SCRIPT, res.scriptPath);

    const scriptContent = await readFile(res.scriptPath, 'utf8');
    assert.equal(scriptContent.charCodeAt(0), 0xfeff);
    assert.match(scriptContent, /Start-Process -FilePath \$launcher -ArgumentList '--launch'/);
    assert.match(scriptContent, /--remote-debugging-address=127\.0\.0\.1/);
    assert.match(scriptContent, /--remote-debugging-port=0/);
    assert.match(scriptContent, /--proxy-server=http:\/\/127\.0\.0\.1:7897/);
    assert.match(scriptContent, /\$env:GODEBUG = 'http2client=0'/);
    assert.match(scriptContent, /\$env:ANTIGRAVITY_USER_DATA_DIR = /);

    const state = JSON.parse(await readFile(join(dataDir, 'relaunch-state.json'), 'utf8'));
    assert.equal(state.lastRelaunchAt, now);
    assert.equal(state.lastPromptLsAddress, '127.0.0.1:45555');

    // Parse both generated PowerShell scripts with PowerShell 5.1 AST parser to guarantee zero syntax errors.
    const encodedIdx = spawned[0].args.indexOf('-EncodedCommand');
    assert.ok(encodedIdx >= 0);
    const decodedTrigger = Buffer.from(spawned[0].args[encodedIdx + 1], 'base64').toString('utf16le');
    for (const [label, source] of [['relaunch.ps1', scriptContent.replace(/^\uFEFF/, '')], ['trigger', decodedTrigger]]) {
      const checkScript = [
        '$tokens = $null; $errors = $null',
        '[void][System.Management.Automation.Language.Parser]::ParseInput($env:PS_SOURCE_TO_CHECK, [ref]$tokens, [ref]$errors)',
        'if ($errors.Count -gt 0) { $errors | ForEach-Object { [Console]::Error.WriteLine($_.Message) }; exit 2 }',
      ].join('\n');
      await exec(powershell, ['-NoProfile', '-NonInteractive', '-Command', checkScript], {
        windowsHide: true,
        timeout: 8_000,
        env: { ...process.env, PS_SOURCE_TO_CHECK: source },
      }).catch((error) => {
        assert.fail(`PowerShell syntax error in ${label}: ${error.stderr || error.message}`);
      });
    }

    // Direct script builder omits missing launcher cleanly.
    const directScript = buildRelaunchScript({ executable: fakeExe });
    assert.match(directScript, /\$launcher = ''/);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('maybePromptRelaunch triggers relaunch only on OK exit code 10', async () => {
  const temp = await makeTempSandbox('self-heal-dialog-');
  try {
    const home = join(temp, 'home');
    const dataDir = join(temp, 'data');
    const fakeExe = join(temp, 'Antigravity.exe');
    const env = { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:43210' };

    let relaunchCalls = 0;
    let emitter;
    const mockSpawn = () => {
      emitter = new EventEmitter();
      emitter.unref = () => {};
      return emitter;
    };

    const first = await maybePromptRelaunch({
      executable: fakeExe,
      dataDir,
      home,
      env,
      now: 1_700_000_000_000,
      healedShortcuts: 1,
      spawnProcess: mockSpawn,
      relaunch: async () => {
        relaunchCalls += 1;
        return { scheduled: true, target: fakeExe, viaLauncher: false };
      },
    });
    assert.deepEqual(first, { prompted: true, reason: 'ready' });
    emitter.emit('exit', 0);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(relaunchCalls, 0);

    const second = await maybePromptRelaunch({
      executable: fakeExe,
      dataDir,
      home,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:43211' },
      now: 1_700_000_000_000 + promptCooldownMs + 1000,
      spawnProcess: mockSpawn,
      relaunch: async () => {
        relaunchCalls += 1;
        return { scheduled: true, target: fakeExe, viaLauncher: false };
      },
    });
    assert.deepEqual(second, { prompted: true, reason: 'ready' });
    emitter.emit('exit', 10);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(relaunchCalls, 1);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('createDebugPortMonitor heals once, prompts after threshold, and stays silent after connection', async () => {
  let heals = 0;
  const prompts = [];
  const monitor = createDebugPortMonitor({
    executable: 'C:\\Antigravity\\Antigravity.exe',
    launcherPath: 'C:\\Plugin\\Launcher.exe',
    missingPollsBeforePrompt: 3,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:50000' },
    healShortcuts: async () => {
      heals += 1;
      return { updated: ['Desktop\\Antigravity.lnk'] };
    },
    promptRelaunch: async (options) => {
      prompts.push(options);
      return { prompted: true, reason: 'ready' };
    },
  });

  await monitor.onMissing();
  assert.equal(heals, 1);
  assert.equal(prompts.length, 0);

  await monitor.onMissing();
  assert.equal(heals, 1);
  assert.equal(prompts.length, 0);

  await monitor.onMissing();
  assert.equal(heals, 1);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].healedShortcuts, 1);

  await monitor.onMissing();
  assert.equal(prompts.length, 1);

  // If connection succeeded before threshold, subsequent misses on shutdown must not heal or prompt.
  let connectedHeals = 0;
  let connectedPrompts = 0;
  const connectedMonitor = createDebugPortMonitor({
    executable: 'C:\\Antigravity\\Antigravity.exe',
    missingPollsBeforePrompt: 2,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:50001' },
    healShortcuts: async () => {
      connectedHeals += 1;
      return { updated: [] };
    },
    promptRelaunch: async () => {
      connectedPrompts += 1;
      return { prompted: true, reason: 'ready' };
    },
  });
  connectedMonitor.onConnected();
  await connectedMonitor.onMissing();
  await connectedMonitor.onMissing();
  await connectedMonitor.onMissing();
  assert.equal(connectedHeals, 0);
  assert.equal(connectedPrompts, 0);
});
