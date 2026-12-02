import { desc, eq } from 'drizzle-orm';
import gallery from '@gallery/manifest';
import entries from '../../assets/catalog.json';
import { type Appearance, type Palette, isAppearance } from '../../desktop/src/theme-package.mts';
import { getDb } from './db.mts';
import { isPublishedVersion, publishedPreviewUrl } from './publication.mts';
import { versions } from './schema.mts';

const library = new Map(entries.filter((entry) => !entry.builtIn && entry.versionId)
  .map((entry) => [entry.id, entry]));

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
  palette?: Pick<Palette, 'background' | 'panel' | 'panelAlt' | 'line' | 'accent' | 'text'>;
  downloads: number;
  accent?: string;
  versionId?: string;
  number?: number;
  publishedAt?: string;
}

export const legacyThemes: GalleryTheme[] = gallery.legacy.map((entry) => ({
  ...entry, description: '', appearance: isAppearance(entry.appearance) ? entry.appearance : 'auto',
}));

function fromVersion(version: typeof versions.$inferSelect): GalleryTheme {
  return {
    id: version.themeId, name: version.name, author: version.author, description: version.description,
    source: version.source, license: version.license, builtIn: false, appearance: version.appearance, accent: version.accent,
    cover: publishedPreviewUrl(version.id), downloads: version.downloads, versionId: version.id,
    number: version.number, publishedAt: version.reviewedAt?.toISOString(),
  };
}

export async function catalogThemes(): Promise<GalleryTheme[]> {
  if (!process.env.DATABASE_URL) return legacyThemes;
  const rows = await getDb().select().from(versions).where(eq(versions.status, 'approved')).orderBy(desc(versions.number));
  const latest = new Map<string, GalleryTheme>();
  for (const version of rows) {
    if (!latest.has(version.themeId) && isPublishedVersion(version)) {
      latest.set(version.themeId, fromVersion(version));
    }
  }
  const published = [...latest.values()].sort((left, right) => (right.publishedAt ?? '').localeCompare(left.publishedAt ?? ''));
  return [...published, ...legacyThemes];
}

export function libraryDescriptor(id: string) {
  return library.get(id);
}
