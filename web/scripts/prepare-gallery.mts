import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { maxLibraryPackageBytes } from '../../desktop/src/library-package.mts';
import { themeSha256, type Palette } from '../../desktop/src/theme-package.mts';
import {
  legacyPreviewAssetPath,
  legacyWallpaperAssetPath,
  supabaseOrigin,
} from '../lib/assets.mts';
import { getDb } from '../lib/db.mts';
import { galleryArtFilename, galleryTarget } from '../lib/gallery-paths.mts';
import { limitedBody } from '../lib/http.mts';
import { deletedLibraryThemeIds } from '../lib/library-deletions.mts';
import { libraryPackageUrl } from '../lib/library-packs.mts';
import sourceModes from '../lib/legacy-appearance.json' with { type: 'json' };
import sourceLooks from '../lib/legacy-looks.json' with { type: 'json' };

const root = new URL('../../', import.meta.url);
const target = galleryTarget();
const useSupabaseAssets = process.env.GALLERY_ASSET_SOURCE === 'supabase'
  || (process.env.GALLERY_ASSET_SOURCE !== 'local' && Boolean(supabaseOrigin()));
const localWallpapers = !useSupabaseAssets && target === 'local';
const generated = new URL(`web/generated/${target}/`, root);
const art = localWallpapers ? new URL('gallery-art/', generated) : new URL('web/public/gallery-art/', root);
const artUrl = localWallpapers ? '/local-gallery-art' : '/gallery-art';
const cache = new URL('.build-env/cache/downloads/', root);
const removed = !useSupabaseAssets && process.env.DATABASE_URL
  ? await deletedLibraryThemeIds().finally(() => getDb().$client.end())
  : new Set<string>();

await mkdir(generated, { recursive: true });
if (!useSupabaseAssets) {
  await Promise.all([mkdir(art, { recursive: true }), mkdir(cache, { recursive: true })]);
}

const [catalogText, docs] = await Promise.all([
  readFile(new URL('assets/catalog.json', root), 'utf8'),
  readFile(new URL('README.md', root), 'utf8'),
]);
const sources = new Map([...docs.matchAll(/^\|\s*(?:\d+\s*\|\s*)?\[([^\]]+)\]\((https:\/\/dreamskin\.cc\/themes\/(ver_[0-9a-f]{20}))\)\s*\|\s*([^|]+)\|\s*(?:\d+\s*\|\s*)?([^|]+)\|/gm)]
  .map(([, name, source, version, author, license]) => [
    version!, { name: name!, source: source!, author: author!.trim(), license: license!.trim().replaceAll('`', '') },
  ]));
const redistributablePreviews = new Set([
  'milky-way', 'jian-xi-yang-theme',
  'usr-49e16299682ecef4aa46.idea-engine', 'usr-49e16299682ecef4aa46.cloud-ascent',
]);
const artFiles = new Set<string>();
const paletteKeys = ['background', 'panel', 'panelAlt', 'line', 'accent', 'text'] as const;
const optionalPaletteKeys = ['secondary', 'highlight', 'muted'] as const;
const paletteColor = /^(?:#[\da-f]{6}(?:[\da-f]{2})?|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|0?\.\d+|1(?:\.0+)?)\s*\))$/i;

interface LegacyLookRecord {
  palette?: Record<string, string>;
  darkPalette?: Record<string, string>;
  art?: { focusX?: number; focusY?: number; overlay?: number; surfaceStyle?: string };
}

function readCheckedPalette(source: Record<string, unknown>, id: string) {
  const result: Record<string, string> = {};
  for (const key of paletteKeys) {
    const color = source[key];
    if (typeof color !== 'string' || !paletteColor.test(color)) throw new Error(`${id}: invalid ${key} preview color.`);
    result[key] = color;
  }
  for (const key of optionalPaletteKeys) {
    const color = source[key];
    if (typeof color === 'string' && paletteColor.test(color)) result[key] = color;
  }
  return result as Pick<Palette, (typeof paletteKeys)[number]> & Partial<Pick<Palette, (typeof optionalPaletteKeys)[number]>>;
}

function lookFromStatic(entry: LegacyEntry, version: string, appearance: string) {
  const cached = (sourceLooks as Record<string, LegacyLookRecord>)[version];
  if (!cached?.palette) return undefined;
  const base = { ...cached.palette, ...entry.colors };
  const palette = readCheckedPalette(
    appearance === 'dark' ? { ...base, ...cached.darkPalette, ...entry.darkColors } : base,
    entry.id,
  );
  const darkSource = appearance === 'auto' && (cached.darkPalette || entry.darkColors)
    ? { ...base, ...cached.darkPalette, ...entry.darkColors }
    : undefined;
  const darkPalette = darkSource ? readCheckedPalette(darkSource, entry.id) : undefined;
  return {
    palette,
    ...(darkPalette ? { darkPalette } : {}),
    ...(cached.art ? { art: cached.art } : {}),
  };
}

interface LegacyEntry {
  id: string;
  builtIn?: boolean;
  image: string;
  directory?: string;
  versionId?: string;
  packageSha256?: string;
  displayName?: string;
  appearance?: string;
  colors?: Partial<Palette>;
  darkColors?: Partial<Palette>;
}

async function preview(filename: string, image: Uint8Array, limitInputPixels = 24_000_000): Promise<string> {
  await sharp(image, { limitInputPixels }).rotate()
    .resize({ width: 960, height: 640, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 81 })
    .toFile(fileURLToPath(new URL(filename, art)));
  artFiles.add(filename);
  return `${artUrl}/${filename}`;
}

async function legacyAsset(entry: LegacyEntry, filename: string): Promise<Uint8Array> {
  if (!entry.versionId) {
    return readFile(new URL(`assets/${entry.directory ?? entry.id}/${filename}`, root));
  }
  const zip = new URL(`${entry.versionId}.zip`, cache);
  let bytes: Uint8Array | undefined = await readFile(zip).catch(() => undefined);
  if (!bytes || await themeSha256(bytes) !== entry.packageSha256) {
    const url = entry.builtIn
      ? `https://api.dreamskin.cc/v1/themes/${entry.versionId}/download`
      : libraryPackageUrl(entry.versionId);
    const response = await fetch(url, { signal: AbortSignal.timeout(35_000) });
    if (!response.ok) throw new Error(`${entry.id}: source returned HTTP ${response.status}.`);
    bytes = await limitedBody(response.body, maxLibraryPackageBytes);
    if (await themeSha256(bytes) !== entry.packageSha256) throw new Error(`${entry.id}: source ZIP checksum mismatch.`);
    await writeFile(zip, bytes);
  }
  const asset = unzipSync(bytes, { filter: (file) => file.name === filename })[filename];
  if (!asset) throw new Error(`${entry.id}: source ZIP is missing ${filename}.`);
  return asset;
}

async function legacyPreview(entry: LegacyEntry) {
  const version = entry.versionId ?? 'ver_cb557ececaa5de3f3dbe';
  const info = sources.get(version);
  if (!info) throw new Error(`Missing original author or license notes for ${entry.id}.`);
  const appearance = entry.appearance ?? (sourceModes as Record<string, string>)[version];
  if (!appearance) throw new Error(`Missing original appearance for ${entry.id}.`);
  const theme = { ...info, id: entry.id, name: entry.displayName ?? info.name, appearance, builtIn: entry.builtIn === true };

  if (removed.has(entry.id)) return { ...theme, cover: null };
  const staticLook = lookFromStatic(entry, version, appearance);
  if (useSupabaseAssets) {
    return {
      ...theme,
      ...staticLook,
      cover: null,
      coverAsset: legacyPreviewAssetPath(version),
      wallpaperAsset: legacyWallpaperAssetPath(version, entry.image),
    };
  }

  if (localWallpapers || redistributablePreviews.has(entry.id)) {
    const image = await legacyAsset(entry, entry.image);
    return { ...theme, ...staticLook, cover: await preview(`legacy-${version}.jpg`, image, 40_000_000) };
  }
  if (staticLook) return { ...theme, ...staticLook, cover: null };
  const { colors, darkColors, art } = JSON.parse(strFromU8(await legacyAsset(entry, 'theme.json'))) as {
    colors: Partial<Palette>;
    darkColors?: Partial<Palette>;
    art?: { focusX?: number; focusY?: number; overlay?: number };
  };
  const base = { ...colors, ...entry.colors };
  const palette = readCheckedPalette(appearance === 'dark' ? { ...base, ...darkColors, ...entry.darkColors } : base, entry.id);
  const darkSource = appearance === 'auto' && (darkColors || entry.darkColors)
    ? { ...base, ...darkColors, ...entry.darkColors }
    : undefined;
  const darkPalette = darkSource ? readCheckedPalette(darkSource, entry.id) : undefined;
  return { ...theme, cover: null, palette, ...(darkPalette ? { darkPalette } : {}), ...(art ? { art } : {}) };
}

const entries = JSON.parse(catalogText) as LegacyEntry[];
const legacy: Awaited<ReturnType<typeof legacyPreview>>[] = [];
const parallelPreviews = 4;
for (let index = 0; index < entries.length; index += parallelPreviews) {
  legacy.push(...await Promise.all(entries.slice(index, index + parallelPreviews).map(legacyPreview)));
}

for (const dir of [new URL('web/public/gallery-art/', root), new URL('web/generated/local/gallery-art/', root)]) {
  const existing = await readdir(dir).catch(() => [] as string[]);
  for (const file of existing) {
    if (galleryArtFilename.test(file) && (useSupabaseAssets || !artFiles.has(file))) {
      await unlink(new URL(file, dir));
    }
  }
}

await writeFile(new URL('gallery.json', generated), `${JSON.stringify({ legacy }, null, 2)}\n`);
if (useSupabaseAssets) {
  console.log(`Gallery prepared: ${legacy.length} Supabase-backed theme previews & wallpapers (0 local images).`);
} else {
  const wallpaperCount = legacy.filter(({ cover }) => cover).length;
  console.log(`Gallery prepared: ${wallpaperCount} wallpaper previews, ${legacy.length - wallpaperCount} palette previews.`);
}
