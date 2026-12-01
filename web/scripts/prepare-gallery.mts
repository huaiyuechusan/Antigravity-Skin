import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import postgres from 'postgres';
import sharp from 'sharp';
import { readThemePackage, themeSha256, versionIdPattern, type Palette } from '../../desktop/src/theme-package.mts';
import { limitedBody } from '../lib/http.mts';
import sourceModes from '../lib/legacy-appearance.json' with { type: 'json' };
import { releasedPackage } from '../lib/releases.mts';

const root = new URL('../../', import.meta.url);
const publicArt = new URL('../public/gallery-art/', import.meta.url);
const generated = new URL('../generated/', import.meta.url);
const cache = new URL('.build-env/cache/downloads/', root);
await Promise.all([mkdir(publicArt, { recursive: true }), mkdir(generated, { recursive: true }), mkdir(cache, { recursive: true })]);

const [catalogText, docs] = await Promise.all([
  readFile(new URL('assets/catalog.json', root), 'utf8'), readFile(new URL('README.md', root), 'utf8'),
]);
const sources = new Map([...docs.matchAll(/^\|\s*(?:\d+\s*\|\s*)?\[([^\]]+)\]\((https:\/\/dreamskin\.cc\/themes\/(ver_[0-9a-f]{20}))\)\s*\|\s*([^|]+)\|\s*(?:(\d+)\s*\|\s*)?([^|]+)\|/gm)]
  .map(([, name, source, version, author, downloads, license]) => [
    version!, { name: name!, source: source!, author: author!.trim(), license: license!.trim().replaceAll('`', ''), downloads: Number(downloads || 0) },
  ]));
const redistributablePreviews = new Set(['milky-way', 'jian-xi-yang-theme',
  'usr-49e16299682ecef4aa46.idea-engine', 'usr-49e16299682ecef4aa46.cloud-ascent']);
const localWallpapers = ['localhost', '127.0.0.1', '[::1]'].includes(URL.parse(process.env.SITE_URL ?? '')?.hostname ?? '');
const artFiles = new Set<string>();
const paletteKeys = ['background', 'panel', 'panelAlt', 'line', 'accent', 'text'] as const;
const paletteColor = /^(?:#[\da-f]{6}(?:[\da-f]{2})?|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|0?\.\d+|1(?:\.0+)?)\s*\))$/i;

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
    .toFile(fileURLToPath(new URL(filename, publicArt)));
  artFiles.add(filename);
  return `/gallery-art/${filename}`;
}

async function legacyAsset(entry: LegacyEntry, filename: string): Promise<Uint8Array> {
  if (!entry.versionId) {
    return readFile(new URL(`assets/${entry.directory ?? entry.id}/${filename}`, root));
  }
  const zip = new URL(`${entry.versionId}.zip`, cache);
  let bytes: Uint8Array | undefined = await readFile(zip).catch(() => undefined);
  if (!bytes || await themeSha256(bytes) !== entry.packageSha256) {
    const response = await fetch(`https://api.dreamskin.cc/v1/themes/${entry.versionId}/download`, { signal: AbortSignal.timeout(35_000) });
    if (!response.ok) throw new Error(`${entry.id}: source returned HTTP ${response.status}.`);
    bytes = await limitedBody(response.body, 32 * 1024 * 1024);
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
  if (localWallpapers || redistributablePreviews.has(entry.id)) {
    const image = await legacyAsset(entry, entry.image);
    return { ...theme, cover: await preview(`legacy-${version}.jpg`, image, 40_000_000) };
  }
  const { colors } = JSON.parse(strFromU8(await legacyAsset(entry, 'theme.json'))) as { colors: Partial<Palette> };
  const blended = { ...colors, ...entry.colors, ...(appearance === 'dark' ? entry.darkColors : undefined) };
  const palette = Object.fromEntries(paletteKeys.map((key) => {
    const color = blended[key];
    if (typeof color !== 'string' || !paletteColor.test(color)) throw new Error(`${entry.id}: invalid ${key} preview color.`);
    return [key, color];
  })) as Pick<Palette, (typeof paletteKeys)[number]>;
  return { ...theme, cover: null, palette };
}

const entries = JSON.parse(catalogText) as LegacyEntry[];
const legacy: Awaited<ReturnType<typeof legacyPreview>>[] = [];
const parallelPreviews = 4;
for (let index = 0; index < entries.length; index += parallelPreviews) {
  legacy.push(...await Promise.all(entries.slice(index, index + parallelPreviews).map(legacyPreview)));
}

const published: Record<string, string> = {};
if (process.env.DATABASE_URL) {
  const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
  try {
    const rows = await sql<{ id: string; asset_url: string; bytes: number; sha256: string }[]>`
      select id::text, asset_url, bytes, sha256 from skin_version where status = 'approved' and asset_url is not null
    `;
    for (const { id, asset_url: url, bytes, sha256 } of rows) {
      if (!versionIdPattern.test(id)) throw new Error('Invalid public theme version.');
      const { wallpaper } = await readThemePackage(await releasedPackage(url, bytes, sha256));
      published[id] = await preview(`community-${id}.jpg`, wallpaper);
    }
  } finally {
    await sql.end();
  }
}

for (const file of await readdir(publicArt)) {
  if (/^(legacy-ver_[0-9a-f]{20}|community-[0-9a-f-]{36})\.jpg$/.test(file) && !artFiles.has(file)) {
    await unlink(new URL(file, publicArt));
  }
}
await writeFile(new URL('gallery.json', generated), `${JSON.stringify({ legacy, published }, null, 2)}\n`);
const wallpaperCount = legacy.filter(({ cover }) => cover).length;
console.log(`Gallery prepared: ${wallpaperCount} wallpaper previews, ${legacy.length - wallpaperCount} palette previews, ${Object.keys(published).length} published versions.`);
