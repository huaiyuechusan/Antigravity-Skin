import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { powershell } from './antigravity.mjs';

export type WallpaperKind = 'image' | 'video' | 'web';
export type WallpaperLocation =
  | { root: string; entry: string; preview?: string; workshopId?: string }
  | { url: string };

export interface Wallpaper {
  id: string;
  name: string;
  kind: WallpaperKind;
  location: WallpaperLocation;
}

export interface WallpaperScan {
  items: Wallpaper[];
  skipped: number;
}

const exec = promisify(execFile);
const workshopApp = '431960';
const workshopId = /^[0-9]{1,20}$/;
const mediaTypes = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.html': 'text/html',
  '.htm': 'text/html',
} as const;
const unsupportedUrlExtension = /\.(?:exe|com|bat|cmd|ps1|vbs|js|msi|scr|dll|lnk|appx|pkg|zip|rar|7z|sh)$/i;

export function wallpaperType(name: string): string | undefined {
  const extension = extname(name).toLowerCase();
  return Object.hasOwn(mediaTypes, extension) ? mediaTypes[extension as keyof typeof mediaTypes] : undefined;
}

function kindFor(name: string): WallpaperKind | undefined {
  const mediaType = wallpaperType(name);
  if (mediaType?.startsWith('image/')) return 'image';
  if (mediaType?.startsWith('video/')) return 'video';
  if (mediaType === 'text/html') return 'web';
}

function title(value: unknown, fallback: string): string {
  return (typeof value === 'string' && value.trim() ? value : fallback)
    .replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 120) || '壁纸';
}

function pathKey(path: string): string {
  return process.platform === 'win32' ? path.toLowerCase() : path;
}

function localAbsolute(path: string): boolean {
  return isAbsolute(path) && (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(path));
}

function projectEntry(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return;
  const path = value.replaceAll('\\', '/');
  if (path.split('/').every((part) => part && part !== '.' && part !== '..'
    && !/[<>:"|?*\x00-\x1f\x7f]/.test(part) && !/[. ]$/.test(part))) return path;
}

export async function projectFile(root: string, entry: string): Promise<string> {
  if (!projectEntry(entry) || !localAbsolute(root)) throw new Error('壁纸路径无效。');
  const actualRoot = await realpath(root);
  const file = await realpath(resolve(actualRoot, entry));
  const inside = relative(pathKey(actualRoot), pathKey(file));
  if (!inside || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
    throw new Error('壁纸资源指向了项目目录之外。');
  }
  return file;
}

function onlineUrl(value: string): URL | undefined {
  if (value.length > 4096 || /[\x00-\x20\x7f]/.test(value)) return;
  const url = URL.parse(value);
  if (url?.protocol === 'https:' && !url.username && !url.password
    && !/^(?:localhost\.?|.*\.localhost\.?|127\.|0\.|\[::)/i.test(url.hostname)) return url;
}

function createWallpaper(name: string, kind: WallpaperKind, location: WallpaperLocation): Wallpaper {
  const key = 'url' in location ? `${kind}\0${location.url}`
    : location.workshopId ? `steam:${location.workshopId}` : pathKey(resolve(location.root, location.entry));
  const id = `wallpaper-${createHash('sha256').update(key).digest('hex').slice(0, 32)}`;
  return { id, name, kind, location };
}

export function readWallpaper(value: unknown): Wallpaper | undefined {
  if (!value || typeof value !== 'object') return;
  const { id, name, kind, location } = value as Partial<Wallpaper>;
  if (typeof name !== 'string' || (kind !== 'image' && kind !== 'video' && kind !== 'web')
    || !location || typeof location !== 'object') return;
  let saved: Wallpaper;
  if ('url' in location) {
    const url = typeof location.url === 'string' ? onlineUrl(location.url) : undefined;
    if (!url || unsupportedUrlExtension.test(url.pathname)) return;
    saved = createWallpaper(title(name, url.hostname), kind, { url: url.href });
  } else {
    const { root, entry, preview, workshopId: published } = location;
    const safeEntry = projectEntry(entry);
    if (typeof root !== 'string' || !localAbsolute(root) || !safeEntry || kindFor(safeEntry) !== kind
      || (published !== undefined && (typeof published !== 'string' || !workshopId.test(published)))) return;
    const safePreview = projectEntry(preview);
    saved = createWallpaper(title(name, basename(safeEntry)), kind, {
      root, entry: safeEntry, workshopId: published,
      preview: safePreview && kindFor(safePreview) === 'image' ? safePreview : undefined,
    });
  }
  if (saved.id === id) return saved;
}

export async function readSmallFile(path: string, limit: number): Promise<Buffer> {
  const file = await open(path, 'r');
  try {
    const { size, isFile } = await file.stat().then((info) => ({ size: info.size, isFile: info.isFile() }));
    if (!isFile || size === 0 || size > limit) throw new Error('文件大小或类型无效。');
    const bytes = Buffer.alloc(size);
    if ((await file.read(bytes, 0, size, 0)).bytesRead !== size) throw new Error('文件读取不完整。');
    return bytes;
  } finally {
    await file.close();
  }
}

export function validMediaHeader(bytes: Buffer, mediaType: string): boolean {
  switch (mediaType) {
    case 'image/jpeg': return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/png': return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    case 'image/webp': return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    case 'image/gif': return /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6));
    case 'image/bmp': return bytes.toString('ascii', 0, 2) === 'BM';
    case 'video/mp4': return bytes.toString('ascii', 4, 8) === 'ftyp';
    case 'video/webm': return bytes.subarray(0, 4).toString('hex') === '1a45dfa3';
    case 'text/html': return bytes.length > 0 && bytes.toString('ascii', 0, 2) !== 'MZ';
    default: return false;
  }
}

async function readProject(directory: string, published?: string): Promise<Wallpaper> {
  const root = await realpath(directory);
  const manifest = await projectFile(root, 'project.json');
  const project = JSON.parse((await readSmallFile(manifest, 512 * 1024)).toString('utf8').replace(/^\uFEFF/, '')) as {
    title?: unknown; type?: unknown; file?: unknown; preview?: unknown;
  };
  const entry = projectEntry(project?.file);
  const kind = entry && kindFor(entry);
  if (!entry || !kind || (project.type !== undefined
    && (typeof project.type !== 'string' || project.type.toLowerCase() !== kind))) {
    throw new Error('此项目的壁纸类型不受支持。请选择图片、视频或网页壁纸。');
  }
  if (!(await stat(await projectFile(root, entry))).isFile()) throw new Error('找不到壁纸入口文件。');
  const preview = projectEntry(project.preview);
  return createWallpaper(title(project.title, basename(root)), kind, {
    root, entry, workshopId: published,
    preview: preview && kindFor(preview) === 'image' ? preview : undefined,
  });
}

export function parseLibraryFolders(text: string): string[] {
  const tokens = [...text.matchAll(/"(?:[^"\\]|\\.)*"|\/\/[^\r\n]*|[{}]/g)]
    .map(([token]) => token).filter((token) => !token.startsWith('//'));
  const roots: string[] = [];
  let depth = 0;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === '{') depth += 1;
    else if (token === '}') depth -= 1;
    else if ((depth === 2 && token?.toLowerCase() === '"path"') || (depth === 1 && /^"\d+"$/.test(token ?? ''))) {
      const next = tokens[index + 1];
      if (next?.startsWith('"')) {
        const path = next.slice(1, -1).replace(/\\([\\"])/g, '$1');
        if (localAbsolute(path)) roots.push(path);
        index += 1;
      }
    }
  }
  return roots;
}

async function steamRoots(): Promise<string[]> {
  const command = [
    '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)',
    '(Get-ItemProperty -LiteralPath "HKCU:\\Software\\Valve\\Steam" -ErrorAction SilentlyContinue).SteamPath',
    '(Get-ItemProperty -LiteralPath "HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam" -ErrorAction SilentlyContinue).InstallPath',
    '(Get-ItemProperty -LiteralPath "HKLM:\\SOFTWARE\\Valve\\Steam" -ErrorAction SilentlyContinue).InstallPath',
  ].join('\n');
  const registry = process.platform === 'win32'
    ? await exec(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], {
      windowsHide: true, timeout: 8000,
    }).then(({ stdout }) => stdout.replace(/^\uFEFF/, '').trim().split(/\r?\n/)).catch(() => [])
    : [];
  const standard = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
    .flatMap((path) => path ? [join(path, 'Steam')] : []);
  return [...registry, ...standard].map((path) => path.trim()).filter(localAbsolute);
}

async function steamLibraries(): Promise<string[]> {
  const roots = await steamRoots();
  const files = roots.flatMap((root) => ['steamapps', 'config'].map((folder) => join(root, folder, 'libraryfolders.vdf')));
  const values = await Promise.all(files.map(async (path) => {
    const bytes = await readSmallFile(path, 4 * 1024 * 1024).catch(() => undefined);
    return bytes ? parseLibraryFolders(bytes.toString('utf8')) : [];
  }));
  return [...new Map([...roots, ...values.flat()].map((root) => [pathKey(resolve(root)), resolve(root)])).values()];
}

function projectRoots(libraries: string[]) {
  return libraries.flatMap((library) => {
    const apps = join(library, 'steamapps');
    return [
      { path: join(apps, 'workshop', 'content', workshopApp), published: true },
      ...['myprojects', 'defaultprojects', 'backup'].map((folder) => ({
        path: join(apps, 'common', 'wallpaper_engine', 'projects', folder),
        published: folder === 'backup',
      })),
    ];
  });
}

export async function scanWallpapers(libraries?: string[]): Promise<WallpaperScan> {
  const roots = projectRoots(libraries ?? await steamLibraries());
  const sources = (await Promise.all(roots.map(async ({ path, published }) =>
    (await readdir(path, { withFileTypes: true }).catch(() => [])).flatMap((dir) =>
      dir.isDirectory() && (!published || workshopId.test(dir.name))
        ? [{ root: join(path, dir.name), published: published ? dir.name : undefined }]
        : [])))).flat();
  const items = new Map<string, Wallpaper>();
  let skipped = 0;
  for (let offset = 0; offset < sources.length; offset += 24) {
    const batch = await Promise.all(sources.slice(offset, offset + 24)
      .map(({ root, published }) => readProject(root, published).catch(() => undefined)));
    for (const wallpaper of batch) {
      if (wallpaper) {
        if (!items.has(wallpaper.id)) items.set(wallpaper.id, wallpaper);
      } else skipped += 1;
    }
  }
  return { items: [...items.values()].sort((left, right) => left.name.localeCompare(right.name, 'zh-CN')), skipped };
}

async function localWallpaper(path: string): Promise<Wallpaper> {
  const file = await realpath(path).catch(() => { throw new Error('找不到指定的壁纸文件或目录。'); });
  const info = await stat(file);
  if (info.isDirectory()) {
    const files = await readdir(file, { withFileTypes: true });
    if (files.some(({ name }) => name.toLowerCase() === 'project.json')) return readProject(file);
    const index = files.find((entry) => entry.isFile() && /^index\.html?$/i.test(entry.name));
    const media = files.filter((entry) => entry.isFile() && kindFor(entry.name));
    const entry = index ?? (media.length === 1 ? media[0] : undefined);
    if (entry) return localWallpaper(join(file, entry.name));
    throw new Error('请填写具体壁纸文件，或包含 project.json、index.html 的项目目录。');
  }
  if (!info.isFile()) throw new Error('壁纸路径不是普通文件。');
  const entry = basename(file);
  if (entry.toLowerCase() === 'project.json') return readProject(dirname(file));
  const kind = kindFor(entry);
  if (!kind || !projectEntry(entry)) throw new Error('请选择受支持的图片、MP4/WebM 视频或 HTML 网页。');
  return createWallpaper(title(basename(entry, extname(entry)), entry), kind, { root: dirname(file), entry });
}

function workshopAddress(address: string, url: URL | null): string | undefined {
  if (workshopId.test(address)) return address;
  if (url?.protocol === 'steam:' && url.hostname === 'url') {
    return /^\/CommunityFilePage\/([0-9]{1,20})\/?$/i.exec(url.pathname)?.[1];
  }
  if ((url?.protocol === 'https:' || url?.protocol === 'http:')
    && /^(www\.)?steamcommunity\.com$/i.test(url.hostname)
    && /^\/(?:sharedfiles|workshop)\/filedetails\/?$/i.test(url.pathname)) {
    const id = url.searchParams.get('id');
    if (id && workshopId.test(id)) return id;
    throw new Error('创意工坊链接缺少有效的作品 ID。');
  }
}

export async function resolveWallpaperAddress(input: string, kind?: WallpaperKind, libraries?: string[]): Promise<Wallpaper> {
  const address = input.trim().replace(/^"(.*)"$/, '$1');
  if (localAbsolute(address)) return localWallpaper(address);
  const url = URL.parse(address);
  const published = workshopAddress(address, url);
  if (published) {
    const roots = projectRoots(libraries ?? await steamLibraries()).filter((root) => root.published);
    let failure: unknown;
    for (const root of roots) {
      const directory = join(root.path, published);
      if (await stat(join(directory, 'project.json')).then((file) => file.isFile()).catch(() => false)) {
        try {
          return await readProject(directory, published);
        } catch (error) {
          failure ??= error;
        }
      }
    }
    if (failure) throw failure;
    throw new Error('本机尚无这项创意工坊壁纸。请在 Steam 订阅并等下载完成后重试。');
  }
  if (url?.protocol === 'file:' && !url.hostname) return localWallpaper(fileURLToPath(url));
  const remote = onlineUrl(address);
  if (!remote || unsupportedUrlExtension.test(remote.pathname)) {
    throw new Error('请输入本地壁纸路径、HTTPS 链接或 Steam 创意工坊地址。');
  }
  const filename = basename(remote.pathname);
  const label = (() => {
    try { return decodeURIComponent(filename); } catch { return filename; }
  })();
  return createWallpaper(title(label, remote.hostname), kind ?? kindFor(remote.pathname) ?? 'web', { url: remote.href });
}
