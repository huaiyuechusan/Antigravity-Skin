import { eq, sql } from 'drizzle-orm';
import { libraryVersionIdPattern } from '../../desktop/src/library-package.mts';
import {
  deletePublicThemeAssets, galleryArtworkPaths, legacyPreviewAssetPath, legacyWallpaperAssetPath, supabaseOrigin,
} from './assets.mts';
import { getDb } from './db.mts';
import { clearGalleryThemeRecords, galleryThemeArtworkId } from './gallery-settings.mts';
import { HttpError } from './http.mts';
import { deleteLibraryPack } from './library-packs.mts';
import { libraryDeletions, libraryDownloads, themeFavorites } from './schema.mts';

type LibraryEntry = { versionId?: string; image: string };
type LibraryReader = Pick<ReturnType<typeof getDb>, 'select'>;
type LibraryTransaction = LibraryReader & Pick<ReturnType<typeof getDb>, 'execute'>;

function libraryThemeLock(id: string) {
  return sql`select pg_advisory_xact_lock(hashtextextended(${id}, 585002581))`;
}

async function libraryDeletion(db: LibraryReader, id: string) {
  const [record] = await db.select().from(libraryDeletions).where(eq(libraryDeletions.themeId, id));
  return record;
}

export async function deletedLibraryThemeIds(): Promise<Set<string>> {
  if (!process.env.DATABASE_URL) return new Set();
  const rows = await getDb().select({ id: libraryDeletions.themeId }).from(libraryDeletions);
  return new Set(rows.map(({ id }) => id));
}

export async function isDeletedLibraryTheme(id: string): Promise<boolean> {
  return Boolean(process.env.DATABASE_URL && await libraryDeletion(getDb(), id));
}

export async function isDeletedLibraryVersion(id: string): Promise<boolean> {
  if (!process.env.DATABASE_URL || !libraryVersionIdPattern.test(id)) return false;
  const [record] = await getDb().select({ id: libraryDeletions.versionId }).from(libraryDeletions)
    .where(eq(libraryDeletions.versionId, id));
  return Boolean(record);
}

export async function libraryDeletionsInProgress() {
  return getDb().select({ id: libraryDeletions.themeId }).from(libraryDeletions)
    .where(eq(libraryDeletions.completed, false)).orderBy(libraryDeletions.themeId);
}

export async function lockActiveLibraryTheme(tx: LibraryTransaction, id: string): Promise<boolean> {
  await tx.execute(libraryThemeLock(id));
  return !(await libraryDeletion(tx, id));
}

export async function withActiveLibraryTheme(id: string, operation: () => Promise<void>) {
  if (!process.env.DATABASE_URL) return operation();
  await getDb().transaction(async (tx) => {
    if (await lockActiveLibraryTheme(tx, id)) await operation();
  });
}

export async function deleteLibraryTheme(id: string, entry?: LibraryEntry) {
  if (!id || id.includes('\0')) throw new HttpError(404, '主题库主题不存在。');
  const db = getDb();
  const prepared = await db.transaction(async (tx) => {
    await tx.execute(libraryThemeLock(id));
    const record = await libraryDeletion(tx, id);
    if (record?.completed) return { record, galleryArtworkId: null as string | null };
    const versionId = record?.versionId ?? entry?.versionId;
    const image = record?.image ?? entry?.image;
    if (!versionId || !image || !libraryVersionIdPattern.test(versionId)) {
      throw new HttpError(404, '该主题没有可删除的主题库 ZIP。');
    }
    if (!supabaseOrigin()?.startsWith('https://') || !process.env.SUPABASE_STORAGE_KEY?.trim()) {
      throw new HttpError(503, 'Supabase 主题存储尚未配置。');
    }
    const galleryArtworkId = await galleryThemeArtworkId(tx, id);
    if (record) return { record, galleryArtworkId };
    const [marked] = await tx.insert(libraryDeletions).values({ themeId: id, versionId, image }).returning();
    if (!marked) throw new Error('Library removal was not recorded.');
    return { record: marked, galleryArtworkId };
  });
  if (prepared.record.completed) return;

  const artworkPaths = [
    legacyPreviewAssetPath(prepared.record.versionId),
    legacyWallpaperAssetPath(prepared.record.versionId, prepared.record.image),
  ];
  if (prepared.galleryArtworkId) {
    const { preview, wallpaper } = galleryArtworkPaths(prepared.galleryArtworkId);
    artworkPaths.push(preview, wallpaper);
  }
  const cleanups = await Promise.allSettled([
    deleteLibraryPack(prepared.record.versionId),
    deletePublicThemeAssets(artworkPaths),
  ]);
  const failedCleanup = cleanups.find((result) => result.status === 'rejected');
  if (failedCleanup) throw failedCleanup.reason;

  await db.transaction(async (tx) => {
    await tx.execute(libraryThemeLock(id));
    if ((await libraryDeletion(tx, id))?.completed) return;
    await clearGalleryThemeRecords(tx, id);
    await tx.delete(libraryDownloads).where(eq(libraryDownloads.themeId, id));
    await tx.delete(themeFavorites).where(eq(themeFavorites.themeId, id));
    await tx.update(libraryDeletions).set({ completed: true }).where(eq(libraryDeletions.themeId, id));
  });
}
