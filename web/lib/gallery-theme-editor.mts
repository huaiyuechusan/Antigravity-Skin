import { and, eq } from 'drizzle-orm';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import deepseek from '../../assets/deepseek-whale/theme.json';
import { maxLibraryPackageBytes } from '../../desktop/src/library-package.mts';
import {
  communityIdPattern, isAppearance, maxThemePackageBytes, readThemePackage, themeSha256,
} from '../../desktop/src/theme-package.mts';
import { deleteGalleryArtwork, galleryArtworkPaths, publicThemeAssetUrl, uploadPublicThemeAsset } from './assets.mts';
import { catalogThemes, legacyDescriptor, type GalleryTheme } from './catalog.mts';
import { getDb } from './db.mts';
import { HttpError, limitedBody } from './http.mts';
import { lockActiveLibraryTheme } from './library-deletions.mts';
import { libraryPackageUrl } from './library-packs.mts';
import { findPublishedVersion, isPublishedVersion } from './publication.mts';
import { releasedPackage } from './releases.mts';
import { galleryThemeEdits, themes, versions } from './schema.mts';
import { blankDraft, swatchKeys, themeTextLimits, type Draft, type Swatches, type ThemeSettings } from './studio.mts';

const artKeys = ['focusX', 'focusY', 'overlay'] as const;
const modes = ['light', 'dark'] as const;
const hexColor = /^#[0-9a-f]{6}$/i;
const unavailable = '该主题当前不可在广场管理。';

type LegacyLook = {
  appearance?: string;
  art?: Partial<Record<(typeof artKeys)[number], number>>;
  colors?: Partial<Swatches>;
  darkColors?: Partial<Swatches>;
};

function isUnit(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function previewSwatches(colors: Partial<Swatches> | undefined, fallback: Swatches): Swatches {
  return Object.fromEntries(swatchKeys.map((key) => {
    const value = colors?.[key];
    if (value && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) {
      return [key, value.slice(0, 7).toLowerCase()];
    }
    const rgb = value?.match(/^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,/i)?.slice(1).map(Number);
    if (rgb?.every((channel) => channel <= 255)) {
      return [key, `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`];
    }
    return [key, fallback[key]];
  })) as Swatches;
}

async function originalLook(theme: GalleryTheme): Promise<LegacyLook> {
  if (theme.versionId) {
    const version = await findPublishedVersion(theme.versionId);
    if (!version) throw new Error('Theme version is unavailable.');
    const archive = await releasedPackage(version.assetUrl, version.bytes, version.sha256, maxThemePackageBytes, AbortSignal.timeout(6000));
    return (await readThemePackage(archive)).theme;
  }

  const entry = legacyDescriptor(theme.id);
  if (entry?.id === deepseek.id) return deepseek;
  if (!entry?.versionId) throw new Error('Theme archive is unavailable.');
  const url = entry.builtIn
    ? `https://api.dreamskin.cc/v1/themes/${entry.versionId}/download`
    : libraryPackageUrl(entry.versionId);
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Theme archive is unavailable.');
  }
  const archive = await limitedBody(response.body, maxLibraryPackageBytes);
  if (await themeSha256(archive) !== entry.packageSha256) throw new Error('Theme archive checksum mismatch.');
  const json = unzipSync(archive, { filter: ({ name }) => name === 'theme.json' })['theme.json'];
  if (!json) throw new Error('Theme archive is missing theme.json.');
  const { appearance, art, colors, darkColors } = JSON.parse(strFromU8(json)) as LegacyLook;
  const base = { ...colors, ...entry.colors };
  return {
    appearance: entry.appearance ?? appearance, art, colors: base,
    darkColors: darkColors || entry.darkColors ? { ...base, ...darkColors, ...entry.darkColors } : undefined,
  };
}

export async function loadGalleryThemeEditor(id: string) {
  const theme = (await catalogThemes()).find((entry) => entry.id === id);
  if (!theme) return;
  const [look, [edit]] = await Promise.all([
    originalLook(theme).catch(() => undefined),
    getDb().select().from(galleryThemeEdits).where(eq(galleryThemeEdits.themeId, id)),
  ]);
  const { name, author, description, source, license, appearance } = theme;
  const draft = blankDraft({ themeId: id, name, author, description, source, license, appearance });
  const baseColors = look?.colors ?? theme.palette;
  const fixedDark = !theme.versionId && (look?.appearance ?? appearance) === 'dark';
  draft.light = previewSwatches(fixedDark ? undefined : baseColors, draft.light);
  draft.dark = previewSwatches(look?.darkColors ?? (fixedDark ? baseColors : undefined), draft.dark);
  for (const key of artKeys) {
    const value = look?.art?.[key];
    if (isUnit(value)) draft[key] = value;
  }
  return { draft: { ...draft, ...edit?.settings }, wallpaper: theme.wallpaper ?? theme.cover ?? undefined, hasOriginalLook: Boolean(look) };
}

function readSettings(value: FormDataEntryValue | null): Partial<ThemeSettings> {
  const invalid = new HttpError(400, '主题设置无效。');
  let input: Record<string, unknown>;
  try {
    if (typeof value !== 'string') throw invalid;
    input = JSON.parse(value);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid;
  } catch {
    throw invalid;
  }

  const settings: Partial<ThemeSettings> = {};
  for (const key of Object.keys(themeTextLimits) as (keyof typeof themeTextLimits)[]) {
    if (!(key in input)) continue;
    const text = input[key];
    if (typeof text !== 'string' || text.length > themeTextLimits[key] || (key !== 'description' && !text.trim())
      || (key === 'description' ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(text)) {
      throw new HttpError(400, '请检查主题名称、署名、介绍、素材来源和许可。');
    }
    settings[key] = text.trim();
  }
  if ('appearance' in input) {
    if (!isAppearance(input.appearance)) throw invalid;
    settings.appearance = input.appearance;
  }
  for (const key of artKeys) {
    if (!(key in input)) continue;
    const value = input[key];
    if (!isUnit(value)) throw invalid;
    settings[key] = value;
  }
  for (const mode of modes) {
    if (!(mode in input)) continue;
    const colors = input[mode];
    if (!colors || typeof colors !== 'object' || Array.isArray(colors)) throw invalid;
    settings[mode] = Object.fromEntries(swatchKeys.map((key) => {
      const color = (colors as Record<string, unknown>)[key];
      if (typeof color !== 'string' || !hexColor.test(color)) throw invalid;
      return [key, color.toLowerCase()];
    })) as Swatches;
  }
  if (Object.keys(input).length !== Object.keys(settings).length) throw invalid;
  return settings;
}

async function readArtwork(file: FormDataEntryValue | null) {
  if (file === null) return;
  const invalid = new HttpError(400, '壁纸无法读取，请重新选择图片。');
  if (!(file instanceof File) || file.type !== 'image/jpeg' || !file.size || file.size > maxThemePackageBytes) throw invalid;
  const wallpaper = Buffer.from(await file.arrayBuffer());
  try {
    const image = sharp(wallpaper, { limitInputPixels: 2560 ** 2, failOn: 'warning' });
    const { format, width, height } = await image.metadata();
    if (format !== 'jpeg' || !width || !height || Math.max(width, height) > 2560) throw invalid;
    const preview = await image.rotate().resize({
      width: 960, height: 640, fit: 'inside', withoutEnlargement: true,
    }).jpeg({ quality: 81 }).toBuffer();
    return { wallpaper, preview };
  } catch {
    throw invalid;
  }
}

async function cleanArtwork(id: string) {
  await deleteGalleryArtwork(id).catch((error) => {
    console.warn('Could not remove superseded gallery artwork.', error);
  });
}

export async function saveGalleryThemeEdit(id: string, form: FormData) {
  const legacy = legacyDescriptor(id);
  if (!legacy && !communityIdPattern.test(id)) throw new HttpError(404, unavailable);
  const settings = readSettings(form.get('settings'));
  const artwork = await readArtwork(form.get('wallpaper'));
  if (!artwork && !Object.keys(settings).length) throw new HttpError(400, '没有需要保存的修改。');
  const artworkId = artwork ? crypto.randomUUID() : undefined;
  const paths = artworkId ? galleryArtworkPaths(artworkId) : undefined;
  const db = getDb();
  let stagedArtwork = false;
  let previousArtworkId: string | null | undefined;
  try {
    previousArtworkId = await db.transaction(async (tx) => {
      if (legacy) {
        if (!await lockActiveLibraryTheme(tx, id)) throw new HttpError(404, unavailable);
      } else {
        const [active] = await tx.select({ deleting: themes.deleting }).from(themes).where(eq(themes.id, id)).for('update');
        if (!active || active.deleting) throw new HttpError(404, unavailable);
        const approved = await tx.select().from(versions).where(and(eq(versions.themeId, id), eq(versions.status, 'approved')));
        if (!approved.some(isPublishedVersion)) throw new HttpError(404, unavailable);
      }
      const [previous] = await tx.select().from(galleryThemeEdits).where(eq(galleryThemeEdits.themeId, id));
      if (paths && artwork) {
        stagedArtwork = true;
        const uploads = await Promise.allSettled([
          uploadPublicThemeAsset(paths.wallpaper, artwork.wallpaper),
          uploadPublicThemeAsset(paths.preview, artwork.preview),
        ]);
        const failed = uploads.find((upload) => upload.status === 'rejected');
        if (failed) throw failed.reason;
      }
      const changes = { settings: { ...previous?.settings, ...settings }, artworkId: artworkId ?? previous?.artworkId ?? null };
      await tx.insert(galleryThemeEdits).values({ themeId: id, ...changes })
        .onConflictDoUpdate({ target: galleryThemeEdits.themeId, set: changes });
      return previous?.artworkId;
    });
  } catch (error) {
    if (stagedArtwork && artworkId) {
      // A lost commit response can leave the new artwork referenced by the database.
      const committed = await db.select({ themeId: galleryThemeEdits.themeId }).from(galleryThemeEdits)
        .where(eq(galleryThemeEdits.artworkId, artworkId)).catch(() => undefined);
      if (committed?.length === 0) await cleanArtwork(artworkId);
    }
    throw error;
  }
  if (paths && previousArtworkId) await cleanArtwork(previousArtworkId);
  return { settings, wallpaper: paths && publicThemeAssetUrl(paths.wallpaper) };
}
