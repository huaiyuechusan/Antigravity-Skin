import { readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { wallpaperData, writePreference } from './preferences.mjs';
import { themeIdPattern, type ThemeOption } from './theme-assets.mjs';
import { readSmallFile, readWallpaper, validMediaHeader, type Wallpaper } from './wallpaper-library.mjs';

export interface Cover {
  path: string;
  data: string;
}

export interface ImportedWallpaper {
  wallpaper: Wallpaper;
  paletteId: string;
  cover?: Cover;
}

const coverLimit = 160_000;

async function loadRecord(directory: string, id: string): Promise<ImportedWallpaper | undefined> {
  try {
    const data = await readSmallFile(join(directory, `${id}.json`), 16 * 1024);
    const record = JSON.parse(data.toString('utf8')) as { wallpaper?: unknown; paletteId?: unknown };
    const wallpaper = readWallpaper(record.wallpaper);
    if (!wallpaper || wallpaper.id !== id
      || typeof record.paletteId !== 'string' || !themeIdPattern.test(record.paletteId)) return;
    const path = join(directory, `${id}.jpg`);
    const bytes = await readSmallFile(path, coverLimit).catch(() => undefined);
    const cover = bytes && validMediaHeader(bytes, 'image/jpeg') ? { path, data: bytes.toString('base64') } : undefined;
    return { wallpaper, paletteId: record.paletteId, cover };
  } catch {
    return undefined;
  }
}

export async function loadWallpapers(directory = wallpaperData): Promise<Map<string, ImportedWallpaper>> {
  const names = await readdir(directory).catch(() => []);
  const records = await Promise.all(names.flatMap((name) => {
    const match = /^(wallpaper-[a-f0-9]{32})\.json$/.exec(name);
    return match?.[1] ? [loadRecord(directory, match[1])] : [];
  }));
  return new Map(records.flatMap((record) => record ? [[record.wallpaper.id, record]] : []));
}

export async function saveWallpaper(
  { wallpaper, paletteId, cover: previous }: ImportedWallpaper, poster?: string, directory = wallpaperData,
): Promise<ImportedWallpaper> {
  const path = join(directory, `${wallpaper.id}.jpg`);
  const bytes = poster && poster.length <= Math.ceil(coverLimit / 3) * 4 ? Buffer.from(poster, 'base64') : undefined;
  let cover = previous;
  if (bytes && bytes.length <= coverLimit && validMediaHeader(bytes, 'image/jpeg')) {
    await writePreference(path, bytes);
    cover = { path, data: bytes.toString('base64') };
  }
  await writePreference(join(directory, `${wallpaper.id}.json`), `${JSON.stringify({ wallpaper, paletteId })}\n`);
  return { wallpaper, paletteId, cover };
}

export async function removeWallpaperRecord(id: string, directory = wallpaperData): Promise<void> {
  if (!/^wallpaper-[a-f0-9]{32}$/.test(id)) throw new Error('壁纸标识无效。');
  await unlink(join(directory, `${id}.json`)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
  await unlink(join(directory, `${id}.jpg`)).catch(() => undefined);
}

export function importedOption({ wallpaper, cover }: ImportedWallpaper, accent?: string): ThemeOption {
  return { id: wallpaper.id, name: wallpaper.name, accent, preview: cover?.data, kind: wallpaper.kind };
}
