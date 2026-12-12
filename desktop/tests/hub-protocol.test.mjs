import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const compiledDir = process.env.ANTIGRAVITY_SKIN_TEST_OUT_DIR;
if (!compiledDir) {
  throw new Error('ANTIGRAVITY_SKIN_TEST_OUT_DIR must point to compiled desktop JS output.');
}

const { isHubUrl, ThemeSession } = await import(pathToFileURL(join(compiledDir, 'theme.mjs')).href);
const { isAllowedMediaOrigin, WallpaperMediaServer } = await import(
  pathToFileURL(join(compiledDir, 'wallpaper-media.mjs')).href
);

async function makeTempSandbox(prefix) {
  const base = join(root, '.build-env', 'tmp');
  await mkdir(base, { recursive: true });
  return mkdtemp(join(base, prefix));
}

function createMockCdp(pages) {
  const sessions = new Map();
  const calls = [];
  let nextSession = 1;
  let nextContext = 100;
  let nextSheet = 1;

  const pipe = {
    onEvent: undefined,
    async send(method, params, sessionId) {
      calls.push({ method, params, sessionId });
      if (method === 'Target.getTargets') {
        return {
          targetInfos: pages.map(({ targetId, type = 'page', url }) => ({ targetId, type, url })),
        };
      }
      if (method === 'Target.attachToTarget') {
        const page = pages.find((item) => item.targetId === params.targetId);
        if (!page) throw new Error(`Unknown target ${params.targetId}`);
        const id = `session-${nextSession++}`;
        sessions.set(id, page);
        return { sessionId: id };
      }
      if (method === 'Target.detachFromTarget') {
        sessions.delete(params.sessionId);
        return {};
      }
      const page = sessions.get(sessionId);
      if (!page) throw new Error(`Unknown session ${sessionId}`);

      switch (method) {
        case 'Page.enable':
        case 'DOM.enable':
        case 'CSS.enable':
        case 'Runtime.enable':
        case 'Runtime.addBinding':
        case 'Target.setAutoAttach':
        case 'CSS.setStyleSheetText':
          return {};
        case 'Page.getFrameTree':
          return {
            frameTree: {
              frame: { id: page.frameId ?? `frame-${page.targetId}`, url: page.url },
              childFrames: page.childFrames ?? [],
            },
          };
        case 'Page.createIsolatedWorld':
          return { executionContextId: nextContext++ };
        case 'CSS.createStyleSheet':
          return { styleSheetId: `sheet-${nextSheet++}` };
        case 'DOM.getDocument':
          return { root: { nodeId: 1 } };
        case 'DOM.querySelector':
          return { nodeId: 2 };
        case 'DOM.describeNode':
          return { node: { frameId: page.childFrames?.[0]?.frame.id } };
        case 'Runtime.evaluate': {
          const expr = params.expression;
          if (expr.includes("document.body?.classList.contains('theme-standalone')")) {
            return { result: { value: Boolean(page.isHubDocument) } };
          }
          if (expr.startsWith("typeof __antigravitySkinSelect === 'function'")
            || expr.startsWith('globalThis.__antigravitySkinSync?.(')) {
            return { result: { value: true } };
          }
          if (expr.includes('__antigravitySkinMedia.stage(')) {
            return { result: { value: {} } };
          }
          if (expr.startsWith('(async function decodeWallpaper(')) {
            const origin = new URL(page.url).origin;
            return { result: { value: `blob:${origin}/01234567-89ab-cdef-0123-456789abcdef` } };
          }
          if (expr.includes('__antigravitySkinMedia?.commit(') || expr.includes('__antigravitySkinMedia?.clear()')) {
            return { result: { value: true } };
          }
          return { result: { value: undefined } };
        }
        default:
          throw new Error(`Unexpected CDP method ${method}`);
      }
    },
  };

  return { pipe, calls };
}

test('isHubUrl accepts both HTTP and HTTPS loopback Hub URLs with an explicit non-zero port', () => {
  assert.equal(isHubUrl('http://127.0.0.1:57386/#t=REDACTED'), true);
  assert.equal(isHubUrl('http://127.0.0.1:64447/conversations/1#t=abc'), true);
  assert.equal(isHubUrl('https://127.0.0.1:59952/#t=REDACTED'), true);
  assert.equal(isHubUrl('https://127.0.0.1:65535/'), true);

  assert.equal(isHubUrl('http://127.0.0.1/'), false);
  assert.equal(isHubUrl('http://127.0.0.1:80/'), false);
  assert.equal(isHubUrl('https://127.0.0.1:443/'), false);
  assert.equal(isHubUrl('http://127.0.0.1:0/'), false);
  assert.equal(isHubUrl('http://127.0.0.1:99999/'), false);
  assert.equal(isHubUrl('http://user@127.0.0.1:57386/'), false);
  const credentialedUrl = new URL('http://127.0.0.1:57386/');
  credentialedUrl.password = String(42);
  assert.equal(isHubUrl(credentialedUrl.href), false);
  assert.equal(isHubUrl('http://localhost:57386/'), false);
  assert.equal(isHubUrl('https://localhost:59952/'), false);
  assert.equal(isHubUrl('http://[::1]:57386/'), false);
  assert.equal(isHubUrl('https://example.com:8443/'), false);
  assert.equal(isHubUrl('ws://127.0.0.1:57386/'), false);
  assert.equal(isHubUrl('file:///C:/index.html'), false);
  assert.equal(isHubUrl('not-a-url'), false);
});

test('ThemeSession.sync injects themes and pickers into both HTTP (v2.40.0+) and HTTPS Hub windows', async () => {
  const pages = [
    { targetId: 'hub-http', url: 'http://127.0.0.1:57386/#t=REDACTED', isHubDocument: true },
    { targetId: 'hub-https', url: 'https://127.0.0.1:59952/#t=REDACTED', isHubDocument: true },
    { targetId: 'other-local', url: 'http://127.0.0.1:3000/', isHubDocument: false },
    { targetId: 'external', url: 'https://example.com/', isHubDocument: true },
    { targetId: 'worker', type: 'service_worker', url: 'http://127.0.0.1:57386/sw.js', isHubDocument: true },
  ];
  const { pipe, calls } = createMockCdp(pages);
  const session = new ThemeSession(pipe, [{ id: 'default', name: 'Antigravity 默认' }], '', () => {});
  const theme = {
    id: 'deepseek',
    stylesheet: 'body.theme-standalone { color: red; }',
    artwork: {
      mediaType: 'image/png',
      data: 'iVBORw0KGgo=',
      variable: '--skin-wallpaper',
    },
  };
  const state = { selectedId: 'deepseek', hiddenBuiltIns: [], imported: [] };

  const result = await session.sync(theme, state);
  assert.equal(result.ready, 2);
  assert.equal(result.error, undefined);

  const attachedTargets = calls
    .filter(({ method }) => method === 'Target.attachToTarget')
    .map(({ params }) => params.targetId);
  assert.deepEqual(attachedTargets, ['hub-http', 'hub-https', 'other-local']);

  const sheetTexts = calls
    .filter(({ method }) => method === 'CSS.setStyleSheetText')
    .map(({ params }) => params.text);
  assert.equal(sheetTexts.length, 2);
  assert.ok(sheetTexts.some((text) => text.includes('blob:http://127.0.0.1:57386/01234567-89ab-cdef-0123-456789abcdef')));
  assert.ok(sheetTexts.some((text) => text.includes('blob:https://127.0.0.1:59952/01234567-89ab-cdef-0123-456789abcdef')));
});

test('ThemeSession.sync still enforces HTTPS and non-Hub checks on remote web wallpapers', async () => {
  const state = { selectedId: 'wallpaper-test', hiddenBuiltIns: [], imported: [] };

  const localSource = 'http://127.0.0.1:51234/token/index.html';
  const localCdp = createMockCdp([{
    targetId: 'hub-http',
    url: 'http://127.0.0.1:57386/#t=REDACTED',
    isHubDocument: true,
    childFrames: [{ frame: { id: 'child-1', url: localSource, mimeType: 'text/html' } }],
  }]);
  const localSession = new ThemeSession(localCdp.pipe, [{ id: 'default', name: 'Antigravity 默认' }], '', () => {});
  const localResult = await localSession.sync(
    { id: 'wallpaper-test', stylesheet: '', media: { kind: 'web', url: localSource, local: true } },
    state,
  );
  assert.equal(localResult.ready, 1);
  assert.equal(localResult.error, undefined);

  for (const blockedUrl of ['http://127.0.0.1:57386/', 'https://127.0.0.1:59952/', 'http://example.com/']) {
    const remoteCdp = createMockCdp([{
      targetId: 'hub-http',
      url: 'http://127.0.0.1:57386/#t=REDACTED',
      isHubDocument: true,
      childFrames: [{ frame: { id: 'child-1', url: blockedUrl, mimeType: 'text/html' } }],
    }]);
    const remoteSession = new ThemeSession(remoteCdp.pipe, [{ id: 'default', name: 'Antigravity 默认' }], '', () => {});
    const remoteResult = await remoteSession.sync(
      { id: 'wallpaper-test', stylesheet: '', media: { kind: 'web', url: 'https://example.com/wallpaper', local: false } },
      state,
    );
    assert.equal(remoteResult.ready, 0);
    assert.match(remoteResult.error ?? '', /网页无法嵌入/);
  }
});

test('isAllowedMediaOrigin allows HTTP and HTTPS 127.0.0.1:<port> origins and project null origins only', () => {
  assert.equal(isAllowedMediaOrigin('http://127.0.0.1:57386', false), true);
  assert.equal(isAllowedMediaOrigin('https://127.0.0.1:59952', false), true);
  assert.equal(isAllowedMediaOrigin('null', true), true);
  assert.equal(isAllowedMediaOrigin('null', false), false);

  assert.equal(isAllowedMediaOrigin(undefined, false), false);
  assert.equal(isAllowedMediaOrigin('', false), false);
  assert.equal(isAllowedMediaOrigin('http://127.0.0.1', false), false);
  assert.equal(isAllowedMediaOrigin('http://127.0.0.1:80', false), false);
  assert.equal(isAllowedMediaOrigin('https://127.0.0.1:443', false), false);
  assert.equal(isAllowedMediaOrigin('http://127.0.0.1:0', false), false);
  assert.equal(isAllowedMediaOrigin('http://127.0.0.1:99999', false), false);
  assert.equal(isAllowedMediaOrigin('http://127.0.0.1:57386/', false), false);
  assert.equal(isAllowedMediaOrigin('http://127.0.0.1:57386/path', false), false);
  assert.equal(isAllowedMediaOrigin('http://localhost:57386', false), false);
  assert.equal(isAllowedMediaOrigin('https://evil.example:443', false), false);
  assert.equal(isAllowedMediaOrigin('HTTP://127.0.0.1:57386', false), false);
});

test('WallpaperMediaServer sets CORS headers for both HTTP and HTTPS Hub origins', async () => {
  const temp = await makeTempSandbox('wallpaper-media-cors-');
  const server = new WallpaperMediaServer();
  try {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    await writeFile(join(temp, 'wallpaper.png'), pngBytes);
    await writeFile(join(temp, 'index.html'), '<!doctype html><html><body>ok</body></html>');

    const imageGrant = await server.wallpaper({
      id: 'wallpaper-image',
      name: 'Image',
      kind: 'image',
      location: { root: temp, entry: 'wallpaper.png' },
    });
    const webGrant = await server.wallpaper({
      id: 'wallpaper-web',
      name: 'Web',
      kind: 'web',
      location: { root: temp, entry: 'index.html' },
    });

    for (const allowedOrigin of ['http://127.0.0.1:57386', 'https://127.0.0.1:59952']) {
      const response = await fetch(imageGrant.media.url, { headers: { Origin: allowedOrigin } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('access-control-allow-origin'), allowedOrigin);
      assert.equal(response.headers.get('vary'), 'Origin');
      await response.arrayBuffer();
    }

    for (const blockedOrigin of ['null', 'http://localhost:57386', 'https://example.com', 'http://127.0.0.1:0']) {
      const response = await fetch(imageGrant.media.url, { headers: { Origin: blockedOrigin } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
      await response.arrayBuffer();
    }

    const webNull = await fetch(webGrant.media.url, { headers: { Origin: 'null' } });
    assert.equal(webNull.status, 200);
    assert.equal(webNull.headers.get('access-control-allow-origin'), 'null');
    assert.equal(webNull.headers.get('vary'), 'Origin');
    await webNull.text();

    const webHttp = await fetch(webGrant.media.url, { headers: { Origin: 'http://127.0.0.1:64447' } });
    assert.equal(webHttp.status, 200);
    assert.equal(webHttp.headers.get('access-control-allow-origin'), 'http://127.0.0.1:64447');
    await webHttp.text();

    imageGrant.release();
    webGrant.release();
  } finally {
    server.close();
    await rm(temp, { recursive: true, force: true });
  }
});
