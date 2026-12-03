import { readFile, readdir, unlink } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { communityThemeData, writePreference } from './preferences.mjs';
import { isLibraryThemeId, loadCatalogTheme, readLibraryEntry, type ThemeDefinition } from './theme-assets.mjs';
import {
  communityIdPattern, maxPreviewBytes, maxThemePackageBytes, readPackageTheme, readThemePackage,
  sha256Pattern, themeObject, themeSha256, versionIdPattern,
} from './theme-package.mjs';
import { readSmallFile } from './wallpaper-library.mjs';

export interface CommunityVersion {
  id: string;
  digest: string;
}

const releaseHosts = new Set(['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com']);

export function isInstalledThemeId(id: string): boolean {
  return communityIdPattern.test(id) || isLibraryThemeId(id);
}

function indexPath(id: string, store: string): string {
  if (!isInstalledThemeId(id)) throw new Error('已安装的主题标识无效。');
  return join(store, `${id}.json`);
}

export function versionPath({ id, digest }: CommunityVersion, store = communityThemeData): string {
  if (!isInstalledThemeId(id) || !sha256Pattern.test(digest)) throw new Error('主题版本无效。');
  return join(store, id, digest);
}

function missing(error: NodeJS.ErrnoException): undefined {
  if (error.code !== 'ENOENT') throw error;
}

export async function installedVersion(id: string, store = communityThemeData): Promise<string | undefined> {
  const value = await readSmallFile(indexPath(id, store), 64).catch(missing);
  if (!value) return;
  const digest = value.toString('utf8');
  if (!sha256Pattern.test(digest)) throw new Error('社区主题索引无效。');
  return digest;
}

export async function saveCommunityVersion(id: string, digest?: string, store = communityThemeData): Promise<void> {
  const path = indexPath(id, store);
  if (!digest) {
    await unlink(path).catch(missing);
    return;
  }
  if (!sha256Pattern.test(digest)) throw new Error('社区主题版本无效。');
  await writePreference(path, digest);
}

export async function readCommunityVersion(version: CommunityVersion): Promise<ThemeDefinition> {
  const path = versionPath(version);
  const directory = pathToFileURL(path + sep);
  if (isLibraryThemeId(version.id)) {
    const data = await readSmallFile(join(path, 'entry.json'), 4096);
    const entry = readLibraryEntry(JSON.parse(data.toString('utf8')), version.id);
    return loadCatalogTheme(entry, directory);
  }
  const [json, preview] = await Promise.all([
    readSmallFile(join(path, 'theme.json'), 8192), readSmallFile(join(path, 'preview.jpg'), maxPreviewBytes),
  ]);
  const { id, name, image, appearance, art, colors, darkColors, surfaceStyle } = readPackageTheme(JSON.parse(json.toString('utf8')));
  if (id !== version.id || preview[0] !== 255 || preview[1] !== 216) throw new Error('已安装的社区主题数据无效。');
  const baseColors = appearance === 'dark' ? darkColors : colors;
  return {
    id, name, directory, image, appearance, colors: baseColors, darkColors, accent: baseColors.accent,
    preview: preview.toString('base64'), ...art, narrowFocusX: art.focusX, startupMotion: 'glow', surfaceStyle,
  };
}

export async function loadCommunityThemes(): Promise<Map<string, ThemeDefinition>> {
  const entries = await readdir(communityThemeData, { withFileTypes: true }).catch(missing);
  const catalog = new Map<string, ThemeDefinition>();
  for (const entry of entries ?? []) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const id = entry.name.slice(0, -5);
    if (!isInstalledThemeId(id)) continue;
    try {
      const digest = await installedVersion(id);
      if (digest) catalog.set(id, await readCommunityVersion({ id, digest }));
    } catch (error) {
      console.error(`无法读取已安装的主题 ${id}`, error instanceof Error ? error.message : '');
    }
  }
  return catalog;
}

export async function stageCommunityTheme(zip: Uint8Array, expected?: { id: string; digest: string }): Promise<CommunityVersion> {
  const digest = await themeSha256(zip);
  if (expected && digest !== expected.digest) throw new Error('下载的主题 ZIP 校验失败。');
  const { theme, wallpaper, preview } = await readThemePackage(zip);
  if (expected && theme.id !== expected.id) throw new Error('下载的主题与所选版本不一致。');
  const version = { id: theme.id, digest };
  const target = versionPath(version);
  await Promise.all([
    writePreference(join(target, 'background.jpg'), Buffer.from(wallpaper)),
    writePreference(join(target, 'preview.jpg'), Buffer.from(preview)),
    writePreference(join(target, 'theme.json'), JSON.stringify(theme)),
  ]);
  return version;
}

export async function boundedBody(response: Response, maxBytes: number): Promise<Buffer> {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`无法获取主题文件（HTTP ${response.status}）。`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.length;
      if (length > maxBytes) throw new Error('主题文件超出大小限制。');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function communityOrigin(value: unknown): URL {
  if (typeof value !== 'string' || !value) throw new Error('客户端尚未配置主题社区网址。请安装已配置主题库地址的客户端。');
  const url = new URL(value);
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && loopback))
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('客户端配置的主题社区网址无效。');
  }
  return url;
}

async function getCommunityOrigin(): Promise<URL> {
  const config = themeObject(JSON.parse(await readFile(new URL('../community.json', import.meta.url), 'utf8')));
  return communityOrigin(config.origin);
}

export async function fetchThemeDescriptor(id: string, signal: AbortSignal) {
  const origin = await getCommunityOrigin();
  const descriptor = await fetch(new URL(`/api/themes/${encodeURIComponent(id)}/install`, origin), {
    signal, redirect: 'error',
  });
  if (descriptor.status === 404) {
    await descriptor.body?.cancel();
    throw new Error('此主题版本已下架或尚未发布。');
  }
  return themeObject(JSON.parse((await boundedBody(descriptor, 4096)).toString('utf8')));
}

async function downloadReleaseZip(url: string, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
  let asset = new URL(url);
  if (asset.origin !== 'https://github.com' || !/^\/[\w.-]+\/[\w.-]+\/releases\/download\/[\w.-]+\/[\w.-]+\.zip$/.test(asset.pathname)
    || asset.search || asset.hash) throw new Error('主题下载地址不是有效的 GitHub Release 文件。');
  for (let hop = 0; hop < 4; hop++) {
    if (asset.protocol !== 'https:' || asset.username || asset.password || asset.port || !releaseHosts.has(asset.hostname)) {
      throw new Error('GitHub 返回了无效的下载地址。');
    }
    const response = await fetch(asset, { signal, redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      asset = new URL(location, asset);
      continue;
    }
    return boundedBody(response, maxBytes);
  }
  throw new Error('无法连接到 GitHub 的主题下载地址。');
}

export async function downloadCommunityTheme(version: string): Promise<CommunityVersion> {
  if (!versionIdPattern.test(version)) throw new Error('社区主题版本无效。');
  const signal = AbortSignal.timeout(45_000);
  const { versionId, themeId, sha256, bytes, url } = await fetchThemeDescriptor(version, signal);
  if (versionId !== version || typeof themeId !== 'string' || !communityIdPattern.test(themeId)
    || typeof sha256 !== 'string' || !sha256Pattern.test(sha256) || typeof bytes !== 'number'
    || !Number.isInteger(bytes) || bytes <= 0 || bytes > maxThemePackageBytes || typeof url !== 'string') {
    throw new Error('网站返回的主题下载信息无效。');
  }
  const zip = await downloadReleaseZip(url, bytes, signal);
  if (zip.length !== bytes) throw new Error('下载的 ZIP 大小与发布记录不一致。');
  return stageCommunityTheme(zip, { id: themeId, digest: sha256 });
}
