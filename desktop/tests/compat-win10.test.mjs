import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const compiledDir = process.env.ANTIGRAVITY_SKIN_TEST_OUT_DIR;
if (!compiledDir) {
  throw new Error('ANTIGRAVITY_SKIN_TEST_OUT_DIR must point to compiled desktop JS output.');
}

const { matchesExecutablePath, parseNetstatListeningPids } = await import(
  pathToFileURL(join(compiledDir, 'antigravity.mjs')).href
);
const { claimSession, isProcessAlive, runSession } = await import(
  pathToFileURL(join(compiledDir, 'sidecar.mjs')).href
);
const { hubDocument, ThemeSession } = await import(
  pathToFileURL(join(compiledDir, 'theme.mjs')).href
);
const { loadWallpaperTheme } = await import(
  pathToFileURL(join(compiledDir, 'theme-assets.mjs')).href
);
const { installPicker } = await import(
  pathToFileURL(join(compiledDir, 'theme-picker.mjs')).href
);

function evalHubDocument({
  origin = 'http://127.0.0.1:57386',
  href = `${origin}/#t=REDACTED`,
  hasRoot = true,
  bodyClasses = [],
  bodyAttrs = {},
  scripts = [],
  styleSheets = [],
  linkHrefs = [],
  uiSelectors = [],
  electronNative = undefined,
  sshRemote = undefined,
} = {}) {
  const classSet = new Set(bodyClasses);
  const attrMap = new Map(Object.entries(bodyAttrs));
  const body = {
    classList: { contains: (name) => classSet.has(name) },
    hasAttribute: (name) => attrMap.has(name),
    getAttribute: (name) => attrMap.get(name) ?? null,
  };
  const uiSet = new Set(uiSelectors);
  const document = {
    body,
    getElementById: (id) => (id === 'root' && hasRoot ? {} : null),
    scripts: scripts.map((src) => ({ src })),
    styleSheets: styleSheets.map((hrefValue) => ({ href: hrefValue })),
    querySelectorAll: (selector) => {
      if (selector === 'link[rel~="stylesheet"][href]') {
        return linkHrefs.map((value) => ({ getAttribute: (name) => (name === 'href' ? value : null) }));
      }
      return [];
    },
    querySelector: (selector) => {
      for (const candidate of uiSet) {
        if (selector.includes(candidate)) return {};
      }
      return null;
    },
  };
  const sandbox = {
    document,
    location: { origin, href },
    URL,
    electronNative,
    sshRemote,
  };
  sandbox.globalThis = sandbox;
  return vm.runInNewContext(hubDocument, sandbox);
}

test('hubDocument matches Antigravity 2.40, 2.41+, and Windows 10 broken CSS MIME pages while rejecting arbitrary localhost apps', () => {
  // Classic Antigravity 2.40 Hub
  assert.equal(evalHubDocument({
    bodyClasses: ['theme-standalone'],
    scripts: ['http://127.0.0.1:57386/main.js'],
    styleSheets: ['http://127.0.0.1:57386/jetbox.css'],
  }), true);

  // Antigravity 2.41+ with body[data-agy-theme], query-busted main.js, and compiled_tailwind.css (no theme-standalone / no jetbox.css)
  assert.equal(evalHubDocument({
    bodyAttrs: { 'data-agy-theme': 'light' },
    scripts: ['http://127.0.0.1:57386/main.js?v=2.41.1'],
    styleSheets: ['http://127.0.0.1:57386/compiled_tailwind.css?v=2.41.1'],
  }), true);

  // Windows 10 broken .css registry MIME (document.styleSheets is empty, only <link> exists)
  assert.equal(evalHubDocument({
    bodyClasses: ['theme-standalone'],
    scripts: ['http://127.0.0.1:57386/main.js'],
    styleSheets: [],
    linkHrefs: ['/jetbox.css'],
  }), true);

  // Future Antigravity where both theme-standalone and stylesheet names change, identified via exclusive Electron Hub preload + Hub UI
  assert.equal(evalHubDocument({
    electronNative: { setTitleBarOverlay() {} },
    uiSelectors: ['[data-testid="sidebar-navigation-items"]'],
  }), true);

  // SSH remote window via sshRemote preload + main bundle
  assert.equal(evalHubDocument({
    sshRemote: { kind: 'ssh' },
    scripts: ['http://127.0.0.1:57386/assets/main-abc123.js'],
  }), true);

  // Non-Hub local dev server opened inside Antigravity built-in browser (no electronNative, no Hub assets)
  assert.equal(evalHubDocument({
    origin: 'http://127.0.0.1:3000',
    href: 'http://127.0.0.1:3000/',
    scripts: ['http://127.0.0.1:3000/main.js'],
    styleSheets: ['http://127.0.0.1:3000/app.css'],
  }), false);

  // Missing #root is always rejected even with electronNative
  assert.equal(evalHubDocument({
    hasRoot: false,
    electronNative: {},
    uiSelectors: ['[data-testid="sidebar-navigation-items"]'],
  }), false);
});

test('parseNetstatListeningPids parses Windows 10 TCP listener rows reliably across locales', () => {
  const sample = [
    '',
    '活动连接',
    '',
    '  协议   本地地址               外部地址               状态           PID',
    '  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1120',
    '  TCP    127.0.0.1:6844         0.0.0.0:0              LISTENING       37164',
    '  TCP    127.0.0.1:6844         127.0.0.1:55210        ESTABLISHED     37164',
    '  TCP    127.0.0.1:6844         127.0.0.1:55211        TIME_WAIT       0',
    '  TCP    0.0.0.0:9222           0.0.0.0:0              侦听            44800',
    '  TCP    127.0.0.1:68440        0.0.0.0:0              LISTENING       99999',
  ].join('\r\n');

  assert.deepEqual(parseNetstatListeningPids(sample, 6844), [37164]);
  assert.deepEqual(parseNetstatListeningPids(sample, 9222), [44800]);
  assert.deepEqual(parseNetstatListeningPids(sample, 1234), []);
  assert.deepEqual(parseNetstatListeningPids(sample, 0), []);
});

test('matchesExecutablePath matches normalized casing and real paths on Windows', async () => {
  const base = join(root, '.build-env', 'tmp');
  await mkdir(base, { recursive: true });
  const temp = await mkdtemp(join(base, 'win10-exe-match-'));
  try {
    const exe = join(temp, 'Antigravity', 'Antigravity.exe');
    await mkdir(dirname(exe), { recursive: true });
    await writeFile(exe, '');
    assert.equal(await matchesExecutablePath(exe.toUpperCase(), exe.toLowerCase()), true);
    assert.equal(await matchesExecutablePath(join(temp, 'Antigravity', '.', 'Antigravity.exe'), exe), true);
    assert.equal(await matchesExecutablePath(join(temp, 'Other', 'Antigravity.exe'), exe), false);
    assert.equal(await matchesExecutablePath('', exe), false);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('claimSession enforces single-instance pipe lock and isProcessAlive handles ESRCH/EPERM', async () => {
  const endpoint = `\\\\.\\pipe\\antigravity-skin-test-${randomUUID()}`;
  const first = await claimSession([], endpoint);
  assert.ok(first, 'First claimSession should acquire pipe');
  try {
    const second = await claimSession([], endpoint);
    assert.equal(second, undefined, 'Second claimSession must stand down on EADDRINUSE');
  } finally {
    await new Promise((resolve) => first.close(resolve));
  }
  const third = await claimSession([], endpoint);
  assert.ok(third, 'Pipe should be claimable after first holder closes');
  await new Promise((resolve) => third.close(resolve));

  assert.equal(isProcessAlive(process.pid), true);
  assert.equal(isProcessAlive(12345, () => { throw Object.assign(new Error('gone'), { code: 'ESRCH' }); }), false);
  assert.equal(isProcessAlive(12345, () => { throw Object.assign(new Error('denied'), { code: 'EPERM' }); }), true);
});

test('runSession reports diagnostics and stops cleanly when shouldStop triggers after failed launch apply', async () => {
  const diagnostics = [];
  let stopNow = false;
  const replies = [];
  const connection = {
    closed: false,
    onEvent: undefined,
    close() { this.closed = true; },
    async send(method) {
      if (method === 'Target.getTargets') {
        return {
          targetInfos: [{ targetId: 'hub-1', type: 'page', url: 'http://127.0.0.1:57386/#t=REDACTED' }],
        };
      }
      if (method === 'Target.attachToTarget') return { sessionId: 'sess-1' };
      if (method === 'Runtime.evaluate') return { result: { value: false } };
      return {};
    },
  };
  const themes = {
    catalog: new Map(),
    saved: undefined,
    imported: new Map(),
    community: new Map(),
    hiddenBuiltIns: [],
  };
  const applications = [{
    id: 'deepseek',
    expires: Date.now() - 1,
    reply(error) {
      replies.push(error);
      stopNow = true;
    },
  }];

  await runSession(connection, themes, undefined, applications, {
    pickerCss: '',
    shouldStop: () => stopNow,
    onDiagnostic: (key, message) => diagnostics.push({ key, message }),
  });

  assert.equal(replies.length, 1);
  assert.match(replies[0] ?? '', /超时/);
  assert.ok(diagnostics.some((entry) => entry.key.startsWith('hub-not-ready:')));
});

test('loadWallpaperTheme generates resilient body and html.dark selectors', async () => {
  const assetsRoot = pathToFileURL(`${join(root, 'assets')}\\`);
  const theme = await loadWallpaperTheme('wallpaper-test', undefined, undefined, undefined, assetsRoot);
  assert.match(theme.stylesheet, /body:is\(\.theme-standalone, \[data-antigravity-skin-hub\]\)/);
  assert.match(theme.stylesheet, /html:is\(\.theme-dark, \.dark\) > body:is\(\.theme-standalone, \[data-antigravity-skin-hub\]\)/);
  assert.doesNotMatch(theme.stylesheet, /body\.theme-standalone/);
});

test('installPicker mounts into localized sidebar and tags sidebar navigation cleanly', () => {
  class FakeElement {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.attributes = new Map();
      this.children = [];
      this.parentElement = null;
      this.style = { setProperty() {}, removeProperty() {} };
      this.classList = { add() {}, toggle() {} };
      this.textContent = '';
      this.hidden = false;
      this.open = false;
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === fakeDocument.documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    hasAttribute(k) { return this.attributes.has(k); }
    removeAttribute(k) { this.attributes.delete(k); }
    toggleAttribute(k, force) {
      if (force) this.setAttribute(k, '');
      else this.removeAttribute(k);
    }
    append(...nodes) {
      for (const n of nodes) {
        if (n.parentElement) n.remove();
        n.parentElement = this;
        this.children.push(n);
      }
    }
    prepend(...nodes) {
      for (const n of nodes.reverse()) {
        if (n.parentElement) n.remove();
        n.parentElement = this;
        this.children.unshift(n);
      }
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
    replaceChildren() { this.children = []; }
    addEventListener() {}
    attachShadow() {
      return {
        adoptedStyleSheets: [],
        append() {},
      };
    }
    querySelector(sel) {
      if (sel === '[data-antigravity-skin-picker]') {
        return this.children.find((c) => c.hasAttribute('data-antigravity-skin-picker')) ?? null;
      }
      return null;
    }
    querySelectorAll() { return []; }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (sel === '[role="navigation"]' && cur.getAttribute('role') === 'navigation') return cur;
        cur = cur.parentElement;
      }
      return null;
    }
  }

  const rootEl = new FakeElement('html');
  const bodyEl = new FakeElement('body');
  const navEl = new FakeElement('nav');
  navEl.setAttribute('role', 'navigation');
  // Localized by agy-powertools: aria-label translated, original saved in data-agy-original-aria-label
  navEl.setAttribute('aria-label', '侧边栏');
  navEl.setAttribute('data-agy-original-aria-label', 'Sidebar');
  const verticalColumn = new FakeElement('div');
  verticalColumn._style = { display: 'flex', flexDirection: 'column' };
  const horizontalRow = new FakeElement('div');
  horizontalRow._style = { display: 'flex', flexDirection: 'row' };
  const customLink = new FakeElement('a');
  customLink.setAttribute('href', '/customizations');

  horizontalRow.append(customLink);
  verticalColumn.append(horizontalRow);
  navEl.append(verticalColumn);
  bodyEl.append(navEl);
  rootEl.append(bodyEl);

  const fakeDocument = {
    documentElement: rootEl,
    body: bodyEl,
    createElement: (tag) => new FakeElement(tag),
    querySelector: (selector) => {
      if (selector === '[data-antigravity-skin-picker]') return null;
      if (selector === '[data-testid="sidebar-navigation-items"]') return null;
      if (selector.includes('a[href="/customizations"]')) return customLink;
      if (selector.includes('[data-agy-original-aria-label="Sidebar"]')) return navEl;
      return null;
    },
  };

  const sandbox = {
    document: fakeDocument,
    CSSStyleSheet: class { replaceSync() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    HTMLInputElement: class {},
    Image: class {},
    Blob,
    URL,
    crypto,
    setTimeout,
    clearTimeout,
    getComputedStyle: (el) => el._style ?? { display: 'block', flexDirection: '' },
    __antigravitySkinSelect: () => {},
  };
  sandbox.globalThis = sandbox;

  const ok = vm.runInNewContext(
    `(${installPicker.toString()})([{ id: 'default', name: 'Antigravity 默认' }], 'default', { selectedId: 'default', hiddenBuiltIns: [], imported: [] }, '__antigravitySkinSelect', '')`,
    sandbox,
  );
  assert.equal(ok, true);
  assert.equal(verticalColumn.children.some((c) => c.hasAttribute('data-antigravity-skin-picker')), true, 'Should mount into vertical sidebar column, not horizontal link row');
  assert.equal(navEl.getAttribute('data-antigravity-skin-sidebar'), '1', 'Should tag sidebar navigation element for CSS');

  sandbox.__antigravitySkinDispose();
  assert.equal(navEl.hasAttribute('data-antigravity-skin-sidebar'), false, 'Dispose should clean up sidebar marker');
});

test('bundled stylesheets have no bare body.theme-standalone or untranslated Sidebar selectors and balanced braces', async () => {
  for (const rel of ['assets/gallery.css', 'assets/workspace.css', 'assets/deepseek-whale/antigravity.css']) {
    const css = await readFile(join(root, rel), 'utf8');
    assert.doesNotMatch(css, /body\.theme-standalone/, `${rel} should not hardcode body.theme-standalone`);
    assert.doesNotMatch(css, /\[role="navigation"\]\[aria-label="Sidebar"\]/, `${rel} should support localized Sidebar navigation`);
    const opens = (css.match(/\{/g) ?? []).length;
    const closes = (css.match(/\}/g) ?? []).length;
    assert.equal(opens, closes, `${rel} must have balanced CSS braces`);
  }
});

test('sidebar stylesheets avoid content-visibility skipping, nested header backdrop-filter, and row gradient stripping', async () => {
  for (const rel of ['assets/gallery.css', 'assets/workspace.css', 'assets/deepseek-whale/antigravity.css']) {
    const css = (await readFile(join(root, rel), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(
      css,
      /conversation-row-sidebar[^{]*\{[^}]*content-visibility\s*:\s*auto/,
      `${rel} should not apply content-visibility: auto to virtualized sidebar rows`,
    );
  }
  for (const rel of ['assets/gallery.css', 'assets/deepseek-whale/antigravity.css']) {
    const css = (await readFile(join(root, rel), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(
      css,
      /\[style\*="linear-gradient"\]:not\(\[data-testid="conversation-row-sidebar"\] \*\)/,
      `${rel} should not strip inline linear-gradient inside sidebar conversation rows`,
    );
  }
  const workspaceCss = (await readFile(join(root, 'assets/workspace.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(
    workspaceCss,
    /\[data-testid="section-header"\][^{]*\{[^}]*backdrop-filter/,
    'assets/workspace.css should not add nested backdrop-filter to sidebar section headers',
  );
});

test('ThemeSession.sync sets body marker and resilient wallpaper rule', async () => {
  const expressions = [];
  const sheetTexts = [];
  const pipe = {
    onEvent: undefined,
    async send(method, params) {
      if (method === 'Target.getTargets') {
        return { targetInfos: [{ targetId: 'hub-1', type: 'page', url: 'http://127.0.0.1:57386/#t=REDACTED' }] };
      }
      if (method === 'Target.attachToTarget') return { sessionId: 'sess-1' };
      if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'f-1', url: 'http://127.0.0.1:57386/#t=REDACTED' } } };
      if (method === 'Page.createIsolatedWorld') return { executionContextId: 101 };
      if (method === 'CSS.createStyleSheet') return { styleSheetId: 'sheet-1' };
      if (method === 'CSS.setStyleSheetText') {
        sheetTexts.push(params.text);
        return {};
      }
      if (method === 'Runtime.evaluate') {
        expressions.push(params.expression);
        if (params.expression.includes("document.body?.classList.contains('theme-standalone')")) {
          return { result: { value: true } };
        }
        if (params.expression.startsWith('(async function decodeWallpaper(')) {
          return { result: { value: 'blob:http://127.0.0.1:57386/01234567-89ab-cdef-0123-456789abcdef' } };
        }
        return { result: { value: true } };
      }
      return {};
    },
  };
  const session = new ThemeSession(pipe, [{ id: 'default', name: 'Antigravity 默认' }], '', () => {});
  const result = await session.sync(
    {
      id: 'deepseek',
      stylesheet: 'body:is(.theme-standalone, [data-antigravity-skin-hub]) { color: red; }',
      artwork: { mediaType: 'image/png', data: 'iVBORw0KGgo=', variable: '--skin-wallpaper' },
    },
    { selectedId: 'deepseek', hiddenBuiltIns: [], imported: [] },
  );
  assert.equal(result.ready, 1);
  assert.equal(result.hubTargets, 1);
  assert.ok(sheetTexts[0].startsWith('body:is(.theme-standalone, [data-antigravity-skin-hub]) { --skin-wallpaper: url("blob:http://127.0.0.1:57386/'));
  assert.ok(expressions.some((expr) => expr.includes('data-antigravity-skin-hub')));
});
