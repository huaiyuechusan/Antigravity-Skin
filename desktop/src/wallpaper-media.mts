import { randomBytes } from 'node:crypto';
import { open } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { projectFile, validMediaHeader, wallpaperType, type Wallpaper, type WallpaperKind } from './wallpaper-library.mjs';

export interface WallpaperMedia {
  kind: WallpaperKind;
  url: string;
  local: boolean;
}

export interface MediaGrant {
  media: WallpaperMedia;
  release(): void;
}

interface Route {
  root: string;
  entry: string;
  project: boolean;
}

const webTypes: Record<string, string> = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ogg': 'audio/ogg',
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

export function isAllowedMediaOrigin(origin: string | undefined, project: boolean): origin is string {
  if (project && origin === 'null') return true;
  if (!origin) return false;
  const url = URL.parse(origin);
  return Boolean(
    url && url.origin === origin
    && (url.protocol === 'https:' || url.protocol === 'http:')
    && url.hostname === '127.0.0.1'
    && url.port !== '' && url.port !== '0',
  );
}

function byteRange(range: string, size: number): { start: number; end: number } | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return;
  const first = Number(match[1]);
  const last = Number(match[2]);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return;
  const start = match[1] ? first : Math.max(0, size - last);
  const end = match[1] && match[2] ? Math.min(last, size - 1) : size - 1;
  if (start <= end) return { start, end };
}

export class WallpaperMediaServer {
  #routes = new Map<string, Route>();
  #server?: Server;
  #origin?: Promise<string>;

  async wallpaper({ location, kind }: Wallpaper): Promise<MediaGrant> {
    if ('url' in location) return { media: { kind, url: location.url, local: false }, release() {} };
    const { root, entry } = location;
    return this.#grant(kind, { root, entry, project: kind === 'web' });
  }

  async preview({ kind, location }: Wallpaper): Promise<MediaGrant | undefined> {
    if ('url' in location) {
      if (kind === 'image') return { media: { kind, url: location.url, local: false }, release() {} };
      return;
    }
    const entry = location.preview ?? (kind === 'image' ? location.entry : undefined);
    if (entry) return this.#grant('image', { root: location.root, entry, project: false });
  }

  close(): void {
    this.#routes.clear();
    this.#server?.close();
    this.#server?.closeAllConnections();
  }

  async #grant(kind: WallpaperKind, route: Route): Promise<MediaGrant> {
    const path = await projectFile(route.root, route.entry);
    const file = await open(path, 'r');
    try {
      const info = await file.stat();
      const header = Buffer.alloc(16);
      const { bytesRead } = await file.read(header);
      if (!info.isFile() || !validMediaHeader(header.subarray(0, bytesRead), wallpaperType(route.entry) ?? '')) {
        throw new Error('壁纸文件内容与所选格式不符。');
      }
    } finally {
      await file.close();
    }
    const origin = await (this.#origin ??= this.#listen().catch((error: unknown) => {
      this.#origin = undefined;
      throw error;
    }));
    const token = randomBytes(24).toString('hex');
    this.#routes.set(token, route);
    const url = `${origin}/${token}/${route.entry.split('/').map(encodeURIComponent).join('/')}`;
    return { media: { kind, url, local: true }, release: () => { this.#routes.delete(token); } };
  }

  #listen(): Promise<string> {
    const server = createServer((request, response) => {
      this.#respond(server, request, response).catch(() => {
        if (response.headersSent) response.destroy();
        else response.writeHead(404).end();
      });
    });
    this.#server = server;
    return new Promise((resolve, reject) => {
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (address && typeof address !== 'string') resolve(`http://127.0.0.1:${address.port}`);
        else reject(new Error('本地壁纸服务无法启动。'));
      });
    });
  }

  async #respond(server: Server, request: IncomingMessage, response: ServerResponse): Promise<void> {
    const address = server.address();
    const host = address && typeof address !== 'string' ? `127.0.0.1:${address.port}` : undefined;
    if (!host || request.headers.host !== host || (request.method !== 'GET' && request.method !== 'HEAD')) {
      response.writeHead(403).end();
      return;
    }
    const [empty, token, ...parts] = (request.url?.split('?')[0] ?? '').split('/');
    const route = empty === '' && token ? this.#routes.get(token) : undefined;
    const entry = parts.map(decodeURIComponent).join('/');
    const directType = wallpaperType(entry);
    const extension = extname(entry).toLowerCase();
    const mediaType = directType ?? (Object.hasOwn(webTypes, extension) ? webTypes[extension] : undefined);
    if (!route || !mediaType || (!route.project && entry !== route.entry)) {
      response.writeHead(404).end();
      return;
    }

    const file = await open(await projectFile(route.root, entry), 'r');
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size === 0) throw new Error('无效的壁纸资源。');
      if (directType) {
        const header = Buffer.alloc(16);
        const { bytesRead } = await file.read(header);
        if (!validMediaHeader(header.subarray(0, bytesRead), directType)) throw new Error('无效的壁纸资源。');
      }
      response.setHeader('Content-Type', mediaType.startsWith('text/') || mediaType === 'application/json'
        ? `${mediaType}; charset=utf-8` : mediaType);
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader('Cache-Control', 'no-store');
      const origin = request.headers.origin;
      if (isAllowedMediaOrigin(origin, route.project)) {
        response.setHeader('Access-Control-Allow-Origin', origin);
        response.setHeader('Vary', 'Origin');
      }
      if (route.project) {
        const scope = `http://${host}/${token}/`;
        response.setHeader('Content-Security-Policy', [
          "default-src 'none'", `script-src ${scope} 'unsafe-inline'`, `style-src ${scope} 'unsafe-inline'`,
          `img-src ${scope} data: blob:`, `media-src ${scope} data: blob:`, `font-src ${scope} data:`,
          `connect-src ${scope}`, "base-uri 'none'", "form-action 'none'", 'sandbox allow-scripts',
        ].join('; '));
      }
      const range = mediaType.startsWith('video/') || mediaType.startsWith('audio/') ? request.headers.range : undefined;
      response.setHeader('Accept-Ranges', 'bytes');
      const segment = range ? byteRange(range, info.size) : undefined;
      if (range && !segment) {
        response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end();
        return;
      }
      if (segment) {
        response.writeHead(206, {
          'Content-Range': `bytes ${segment.start}-${segment.end}/${info.size}`,
          'Content-Length': segment.end - segment.start + 1,
        });
      } else {
        response.writeHead(200, { 'Content-Length': info.size });
      }
      if (request.method === 'HEAD') response.end();
      else await pipeline(file.createReadStream({ ...(segment ?? { start: 0 }), autoClose: false }), response);
    } finally {
      await file.close();
    }
  }
}
