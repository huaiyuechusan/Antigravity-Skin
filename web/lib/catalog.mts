import { and, count, desc, eq, getTableColumns } from 'drizzle-orm';
import gallery from '@gallery/manifest';
import entries from '../../assets/catalog.json';
import { type Appearance, type Palette, isAppearance } from '../../desktop/src/theme-package.mts';
import { galleryArtworkPaths, publicThemeAssetUrl } from './assets.mts';
import { getDb } from './db.mts';
import { deletedLibraryThemeIds } from './library-deletions.mts';
import { isPublishedVersion, publishedPreviewUrl, publishedWallpaperUrl } from './publication.mts';
import { galleryThemeEdits, libraryDownloads, themeFavorites, themes, versions } from './schema.mts';
import { paletteFromSwatches, type ThemeSettings } from './studio.mts';

const catalog = new Map(entries.map((entry) => [entry.id, entry]));
export type CoverPalette = Pick<Palette, 'background' | 'panel' | 'panelAlt' | 'line' | 'accent' | 'text'>
  & Partial<Pick<Palette, 'secondary' | 'highlight' | 'muted'>>;

export interface GalleryTheme {
  id: string;
  name: string;
  author: string;
  description: string;
  source: string;
  license: string;
  builtIn: boolean;
  appearance: Appearance;
  cover: string | null;
  wallpaper?: string | null;
  palette?: CoverPalette;
  darkPalette?: CoverPalette;
  art?: Partial<Pick<ThemeSettings, 'focusX' | 'focusY' | 'overlay'>>;
  downloads: number;
  favorites: number;
  accent?: string;
  versionId?: string;
  number?: number;
  publishedAt?: string;
}

export function getLegacyThemes(): GalleryTheme[] {
  return gallery.legacy.map((entry) => {
    const cover = (entry.coverAsset ? publicThemeAssetUrl(entry.coverAsset) : undefined) ?? entry.cover;
    const wallpaper = (entry.wallpaperAsset ? publicThemeAssetUrl(entry.wallpaperAsset) : undefined) ?? null;
    return {
      id: entry.id,
      name: entry.name,
      author: entry.author,
      description: '',
      source: entry.source,
      license: entry.license,
      builtIn: entry.builtIn,
      appearance: isAppearance(entry.appearance) ? entry.appearance : 'auto',
      cover: cover ?? null,
      wallpaper,
      palette: entry.palette,
      darkPalette: entry.darkPalette,
      art: entry.art,
      downloads: 0,
      favorites: 0,
    };
  });
}

export async function availableLegacyThemes(): Promise<GalleryTheme[]> {
  const removed = await deletedLibraryThemeIds();
  return getLegacyThemes().filter((theme) => theme.builtIn || !removed.has(theme.id));
}

function fromVersion(version: typeof versions.$inferSelect): GalleryTheme {
  return {
    id: version.themeId, name: version.name, author: version.author, description: version.description,
    source: version.source, license: version.license, builtIn: false, appearance: version.appearance, accent: version.accent,
    cover: publishedPreviewUrl(version.id),
    wallpaper: publishedWallpaperUrl(version.id),
    downloads: version.downloads, favorites: 0, versionId: version.id,
    number: version.number, publishedAt: version.reviewedAt?.toISOString(),
  };
}

function applyGalleryEdit(theme: GalleryTheme, { settings, artworkId }: typeof galleryThemeEdits.$inferSelect): GalleryTheme {
  const {
    name = theme.name, author = theme.author, description = theme.description, source = theme.source,
    license = theme.license, appearance = theme.appearance, light, dark, focusX, focusY, overlay,
  } = settings;
  const artwork = artworkId ? galleryArtworkPaths(artworkId) : undefined;
  const colors = appearance === 'dark' ? dark : light;
  const mergedArt = {
    ...theme.art,
    ...(focusX !== undefined ? { focusX } : {}),
    ...(focusY !== undefined ? { focusY } : {}),
    ...(overlay !== undefined ? { overlay } : {}),
  };
  return {
    ...theme, name, author, description, source, license, appearance,
    art: Object.keys(mergedArt).length ? mergedArt : undefined,
    palette: colors ? paletteFromSwatches(colors) : theme.palette,
    darkPalette: appearance === 'auto' && dark ? paletteFromSwatches(dark) : theme.darkPalette,
    cover: (artwork && publicThemeAssetUrl(artwork.preview)) ?? theme.cover,
    wallpaper: (artwork && publicThemeAssetUrl(artwork.wallpaper)) ?? theme.wallpaper,
  };
}

export async function catalogThemes(): Promise<GalleryTheme[]> {
  if (!process.env.DATABASE_URL) return getLegacyThemes();
  const db = getDb();
  const [legacy, rows, downloads, favorites, edits] = await Promise.all([
    availableLegacyThemes(),
    db.select(getTableColumns(versions)).from(versions).innerJoin(themes, eq(themes.id, versions.themeId))
      .where(and(eq(versions.status, 'approved'), eq(themes.deleting, false))).orderBy(desc(versions.number)),
    db.select().from(libraryDownloads),
    db.select({ themeId: themeFavorites.themeId, total: count() }).from(themeFavorites).groupBy(themeFavorites.themeId),
    db.select().from(galleryThemeEdits),
  ]);
  const latest = new Map<string, GalleryTheme>();
  for (const version of rows) {
    if (!latest.has(version.themeId) && isPublishedVersion(version)) {
      latest.set(version.themeId, fromVersion(version));
    }
  }
  const published = [...latest.values()].sort((left, right) => (right.publishedAt ?? '').localeCompare(left.publishedAt ?? ''));
  const downloadTotals = new Map(downloads.map(({ themeId, downloads }) => [themeId, downloads]));
  const favoriteTotals = new Map(favorites.map(({ themeId, total }) => [themeId, total]));
  const editsById = new Map(edits.map((edit) => [edit.themeId, edit]));
  return [...published, ...legacy].map((theme) => {
    const edit = editsById.get(theme.id);
    return {
      ...(edit ? applyGalleryEdit(theme, edit) : theme),
      downloads: theme.versionId ? theme.downloads : downloadTotals.get(theme.id) ?? 0,
      favorites: favoriteTotals.get(theme.id) ?? 0,
    };
  });
}

export function legacyDescriptor(id: string) {
  return catalog.get(id);
}

export function libraryDescriptor(id: string) {
  const entry = legacyDescriptor(id);
  if (entry && !entry.builtIn && entry.versionId) return entry;
}
