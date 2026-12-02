import { eq, sql } from 'drizzle-orm';
import { libraryPackageUrl, libraryVersionIdPattern } from '../../desktop/src/library-release.mts';
import { deletePublicThemeArtwork, legacyPreviewAssetPath, legacyWallpaperAssetPath, supabaseOrigin } from './assets.mts';
import { getDb } from './db.mts';
import { clearGalleryTheme } from './gallery-settings.mts';
import { HttpError } from './http.mts';
import { deleteReleaseAssets } from './releases.mts';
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

export async function withActiveLibraryTheme(id: string, operation: (tx?: LibraryTransaction) => Promise<void>) {
  if (!process.env.DATABASE_URL) return operation();
  await getDb().transaction(async (tx) => {
    if (await lockActiveLibraryTheme(tx, id)) await operation(tx);
  });
}

export async function deleteLibraryTheme(id: string, entry?: LibraryEntry) {
  if (!id || id.includes('\0')) throw new HttpError(404, '主题库主题不存在。');
  const db = getDb();
  const prepared = await db.transaction(async (tx) => {
    await tx.execute(libraryThemeLock(id));
    const record = await libraryDeletion(tx, id);
    if (record?.completed) return record;
    const versionId = record?.versionId ?? entry?.versionId;
    const image = record?.image ?? entry?.image;
    if (!versionId || !image || !libraryVersionIdPattern.test(versionId)) {
      throw new HttpError(404, '该主题没有可删除的主题库 ZIP。');
    }
    if (!process.env.GITHUB_RELEASE_TOKEN) throw new HttpError(503, 'GitHub Releases 发布配置尚未完成。');
    if (!supabaseOrigin() || !process.env.SUPABASE_STORAGE_KEY?.trim()) throw new HttpError(503, '素材存储尚未配置。');
    if (record) return record;
    const [marked] = await tx.insert(libraryDeletions).values({ themeId: id, versionId, image }).returning();
    if (!marked) throw new Error('Library removal was not recorded.');
    return marked;
  });
  if (prepared.completed) return;

  await db.transaction(async (tx) => {
    await tx.execute(libraryThemeLock(id));
    if ((await libraryDeletion(tx, id))?.completed) return;
    await deleteReleaseAssets([libraryPackageUrl(prepared.versionId)], tx);
    await deletePublicThemeArtwork(legacyPreviewAssetPath(prepared.versionId), legacyWallpaperAssetPath(prepared.versionId, prepared.image));
    await clearGalleryTheme(tx, id);
    await tx.delete(libraryDownloads).where(eq(libraryDownloads.themeId, id));
    await tx.delete(themeFavorites).where(eq(themeFavorites.themeId, id));
    await tx.update(libraryDeletions).set({ completed: true }).where(eq(libraryDeletions.themeId, id));
  });
}
