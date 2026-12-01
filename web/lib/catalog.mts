import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import entries from '../../assets/catalog.json';
import gallery from '../generated/gallery.json';
import { type Appearance, type Palette, isAppearance, versionIdPattern } from '../../desktop/src/theme-package.mts';
import { getDb } from './db.mts';
import { isReleaseAsset } from './releases.mts';
import { versions } from './schema.mts';

const bundled: Record<string, string> = gallery.published;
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

export function bundledPreview(id: string): string | undefined {
  return Object.hasOwn(bundled, id) ? bundled[id] : undefined;
}

function fromVersion(version: typeof versions.$inferSelect): GalleryTheme {
  return {
    id: version.themeId, name: version.name, author: version.author, description: version.description,
    source: version.source, license: version.license, builtIn: false, appearance: version.appearance, accent: version.accent,
    cover: bundledPreview(version.id) ?? null, downloads: version.downloads, versionId: version.id,
    number: version.number, publishedAt: version.reviewedAt?.toISOString(),
  };
}

export async function catalogThemes(): Promise<GalleryTheme[]> {
  const ids = Object.keys(bundled);
  if (!process.env.DATABASE_URL || !ids.length) return legacyThemes;
  const rows = await getDb().select().from(versions).where(and(
    eq(versions.status, 'approved'), inArray(versions.id, ids),
  )).orderBy(desc(versions.number));
  const latest = new Map<string, GalleryTheme>();
  for (const version of rows) {
    if (!latest.has(version.themeId) && version.assetUrl && isReleaseAsset(version.assetUrl, `${version.id}.zip`)) {
      latest.set(version.themeId, fromVersion(version));
    }
  }
  return [...latest.values(), ...legacyThemes];
}

export async function downloadDescriptor(id: string) {
  if (!versionIdPattern.test(id) || !bundledPreview(id) || !process.env.DATABASE_URL) return;
  const filter = and(eq(versions.id, id), eq(versions.status, 'approved'));
  const [version] = await getDb().update(versions).set({ downloads: sql`${versions.downloads} + 1` }).where(filter).returning();
  if (!version?.assetUrl || !isReleaseAsset(version.assetUrl, `${id}.zip`)) return;
  return { versionId: id, themeId: version.themeId, url: version.assetUrl, sha256: version.sha256, bytes: version.bytes };
}

export function libraryDescriptor(id: string) {
  return library.get(id);
}
