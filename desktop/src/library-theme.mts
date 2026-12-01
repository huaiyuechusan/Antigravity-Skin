import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  boundedBody, getCommunityOrigin, installedVersion, saveCommunityVersion, versionPath, type CommunityVersion,
} from './community-theme.mjs';
import { communityThemeData, pluginData, readSelection, writePreference } from './preferences.mjs';
import {
  catalogImage, catalogThemeDirectory, isLibraryThemeId, loadCatalogTheme, readCatalogEntries, readLibraryEntry, type LibraryEntry,
} from './theme-assets.mjs';
import { maxPreviewBytes, readStoredZip, themeSha256 } from './theme-package.mjs';
import { readSmallFile, validMediaHeader } from './wallpaper-library.mjs';
import { loadWallpapers } from './wallpaper-themes.mjs';

const exec = promisify(execFile);
const imageTools = { windowsHide: true, timeout: 15_000 };
const maxSourceZipBytes = 32 * 1024 * 1024;
const maxWallpaperBytes = 64 * 1024 * 1024;

async function stageLibraryTheme(entry: LibraryEntry, directory: URL, store = communityThemeData): Promise<CommunityVersion> {
  const theme = await loadCatalogTheme(entry, directory);
  const [wallpaper, json, preview] = await Promise.all([
    readSmallFile(fileURLToPath(new URL(theme.image, directory)), maxWallpaperBytes),
    readSmallFile(fileURLToPath(new URL('theme.json', directory)), 8192),
    readSmallFile(fileURLToPath(new URL('preview.jpg', directory)), maxPreviewBytes),
  ]);
  const mediaType = theme.image === 'background.jpg' ? 'image/jpeg' : 'image/png';
  if (!validMediaHeader(wallpaper, mediaType)) throw new Error('主题壁纸格式无效。');
  const catalogEntry = JSON.stringify(entry);
  const version = { id: entry.id, digest: await themeSha256(Buffer.from(catalogEntry)) };
  const target = versionPath(version, store);
  await Promise.all([
    writePreference(join(target, theme.image), wallpaper),
    writePreference(join(target, 'theme.json'), json),
    writePreference(join(target, 'preview.jpg'), preview),
    writePreference(join(target, 'entry.json'), catalogEntry),
  ]);
  return version;
}

export async function downloadLibraryTheme(id: string): Promise<CommunityVersion> {
  if (!isLibraryThemeId(id)) throw new Error('主题库标识无效。');
  const origin = await getCommunityOrigin();
  const signal = AbortSignal.timeout(45_000);
  const descriptor = await fetch(new URL(`/api/themes/${id}/install`, origin), { signal, redirect: 'error' });
  if (descriptor.status === 404) throw new Error('主题库中找不到这套主题。');
  const entry = readLibraryEntry(JSON.parse((await boundedBody(descriptor, 4096)).toString('utf8')), id);
  const url = `https://api.dreamskin.cc/v1/themes/${entry.versionId}/download`;
  const response = await fetch(url, { signal, redirect: 'error' });
  const zip = await boundedBody(response, maxSourceZipBytes);
  if (await themeSha256(zip) !== entry.packageSha256) throw new Error('下载的原主题包 SHA-256 校验失败。');
  const archive = readStoredZip(zip, ['manifest.json', 'theme.json', entry.image], maxSourceZipBytes, ['theme.css']);
  const json = archive.get('theme.json')!;
  if (json.length > 8192) throw new Error('原主题资料超出大小限制。');

  await mkdir(communityThemeData, { recursive: true });
  const stage = await mkdtemp(join(communityThemeData, '.library-'));
  const source = join(stage, entry.image);
  const wallpaper = join(stage, catalogImage(entry.image));
  const preview = join(stage, 'preview.jpg');
  const themeFile = join(stage, 'theme.json');
  try {
    await Promise.all([writeFile(source, archive.get(entry.image)!), writeFile(themeFile, json)]);
    if (source !== wallpaper) {
      const decoder = fileURLToPath(new URL('../runtime/dwebp.exe', import.meta.url));
      await exec(decoder, ['-quiet', source, '-o', wallpaper], imageTools);
    }
    const launcher = fileURLToPath(new URL('../Launcher.exe', import.meta.url));
    await exec(launcher, ['--theme-preview', wallpaper, preview], imageTools)
      .catch(() => { throw new Error('无法生成主题壁纸预览。'); });
    return await stageLibraryTheme(entry, pathToFileURL(stage + sep));
  } finally {
    await Promise.all([...new Set([source, wallpaper, preview, themeFile])].map((path) => unlink(path).catch(() => undefined)));
    await rmdir(stage).catch(() => undefined);
  }
}

function missing(error: NodeJS.ErrnoException): [] {
  if (error.code === 'ENOENT') return [];
  throw error;
}

export async function preserveLibraryThemes(previousAssets: URL, nextAssets: URL): Promise<void> {
  const [previous, next, preferences] = await Promise.all([
    readCatalogEntries(previousAssets).catch(missing), readCatalogEntries(nextAssets), readdir(pluginData).catch(missing),
  ]);
  const previousById = new Map(previous.map((entry) => [entry.id, entry]));
  const builtIn = new Set(next.map(({ id }) => id));
  const profiles = new Set(preferences.flatMap((name) => {
    const profile = /^(?:theme-selection(-[a-f0-9]{20})?\.json|wallpapers(-[a-f0-9]{20})?)$/.exec(name);
    return profile ? [profile[1] ?? profile[2] ?? ''] : [];
  }));
  for (const profile of profiles) {
    const [selection, wallpapers] = await Promise.all([
      readSelection(join(pluginData, `theme-selection${profile}.json`)),
      loadWallpapers(join(pluginData, `wallpapers${profile}`)),
    ]);
    const store = join(pluginData, `community-themes${profile}`);
    const used = new Set([selection, ...[...wallpapers.values()].map(({ paletteId }) => paletteId)]);
    for (const id of used) {
      if (!id || builtIn.has(id) || !isLibraryThemeId(id)) continue;
      const previousEntry = previousById.get(id);
      if (!previousEntry || await installedVersion(id, store)) continue;
      const entry = readLibraryEntry(previousEntry, id);
      const version = await stageLibraryTheme(entry, catalogThemeDirectory(previousEntry, previousAssets), store);
      await saveCommunityVersion(id, version.digest, store);
    }
  }
}
