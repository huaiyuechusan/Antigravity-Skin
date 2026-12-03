import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { maxLibraryPackageBytes } from '../../desktop/src/library-package.mts';
import { themeSha256 } from '../../desktop/src/theme-package.mts';
import {
  imageContentType,
  legacyPreviewAssetPath,
  legacyWallpaperAssetPath,
  publicThemeAssetExists,
  supabaseOrigin,
  themeAssetsBucket,
  uploadPublicThemeAsset,
} from '../lib/assets.mts';
import { getDb } from '../lib/db.mts';
import { limitedBody } from '../lib/http.mts';
import { deletedLibraryThemeIds, withActiveLibraryTheme } from '../lib/library-deletions.mts';
import { libraryPackageUrl } from '../lib/library-packs.mts';

interface CatalogEntry {
  id: string;
  builtIn?: boolean;
  image: string;
  directory?: string;
  versionId?: string;
  packageSha256?: string;
}

const force = process.argv.includes('--force');
const root = new URL('../../', import.meta.url);
const cache = new URL('.build-env/cache/downloads/', root);

if (!supabaseOrigin() || !process.env.SUPABASE_STORAGE_KEY) {
  throw new Error('Set SUPABASE_URL and SUPABASE_STORAGE_KEY before syncing theme assets.');
}

await mkdir(cache, { recursive: true });

async function readOriginalWallpaper(entry: CatalogEntry): Promise<Uint8Array> {
  if (!entry.versionId) {
    return readFile(new URL(`assets/${entry.directory ?? entry.id}/${entry.image}`, root));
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
    if (await themeSha256(bytes) !== entry.packageSha256) {
      throw new Error(`${entry.id}: source ZIP checksum mismatch.`);
    }
    await writeFile(zip, bytes);
  }
  const asset = unzipSync(bytes, { filter: (file) => file.name === entry.image })[entry.image];
  if (!asset) throw new Error(`${entry.id}: source ZIP is missing ${entry.image}.`);
  return asset;
}

async function renderPreview(image: Uint8Array): Promise<Uint8Array> {
  return sharp(image, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: 960, height: 640, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 81 })
    .toBuffer();
}

let uploadedWallpapers = 0;
let uploadedPreviews = 0;
let skipped = 0;

async function syncEntry(entry: CatalogEntry): Promise<void> {
  const version = entry.versionId ?? 'ver_cb557ececaa5de3f3dbe';
  const wallpaperPath = legacyWallpaperAssetPath(version, entry.image);
  const previewPath = legacyPreviewAssetPath(version);
  const [hasWallpaper, hasPreview] = force
    ? [false, false]
    : await Promise.all([publicThemeAssetExists(wallpaperPath), publicThemeAssetExists(previewPath)]);

  if (hasWallpaper && hasPreview) {
    skipped += 2;
    return;
  }

  const wallpaper = await readOriginalWallpaper(entry);
  if (!hasWallpaper) {
    await uploadPublicThemeAsset(wallpaperPath, wallpaper, imageContentType(entry.image));
    uploadedWallpapers++;
  } else {
    skipped++;
  }

  if (!hasPreview) {
    const preview = await renderPreview(wallpaper);
    await uploadPublicThemeAsset(previewPath, preview, 'image/jpeg');
    uploadedPreviews++;
  } else {
    skipped++;
  }
}

try {
  const entries = JSON.parse(await readFile(new URL('assets/catalog.json', root), 'utf8')) as CatalogEntry[];
  const removed = await deletedLibraryThemeIds();
  const active = entries.filter((entry) => entry.builtIn || !removed.has(entry.id));
  const concurrency = 4;
  for (let i = 0; i < active.length; i += concurrency) {
    await Promise.all(active.slice(i, i + concurrency).map((entry) =>
      entry.builtIn ? syncEntry(entry) : withActiveLibraryTheme(entry.id, () => syncEntry(entry))));
    console.log(`Synced ${Math.min(i + concurrency, active.length)} / ${active.length} themes...`);
  }
} finally {
  if (process.env.DATABASE_URL) await getDb().$client.end();
}

console.log(
  `Supabase bucket "${themeAssetsBucket()}" sync complete: `
  + `${uploadedWallpapers} wallpapers uploaded, ${uploadedPreviews} previews uploaded, ${skipped} existing skipped.`,
);
