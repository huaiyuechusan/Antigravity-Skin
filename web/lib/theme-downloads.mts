import { sql } from 'drizzle-orm';
import { libraryPackageUrl } from '../../desktop/src/library-release.mts';
import { libraryDescriptor } from './catalog.mts';
import { getDb } from './db.mts';
import { isDeletedLibraryTheme, lockActiveLibraryTheme } from './library-deletions.mts';
import { communityDownloadDescriptor } from './publication.mts';
import { libraryDownloads } from './schema.mts';

export async function themeDownloadDescriptor(id: string, recordDownload: boolean) {
  const entry = libraryDescriptor(id);
  if (!entry?.versionId) return communityDownloadDescriptor(id, recordDownload);

  const descriptor = { ...entry, url: libraryPackageUrl(entry.versionId) };
  if (!process.env.DATABASE_URL) return descriptor;
  if (!recordDownload) return await isDeletedLibraryTheme(id) ? undefined : descriptor;

  return getDb().transaction(async (tx) => {
    if (!await lockActiveLibraryTheme(tx, id)) return;
    await tx.insert(libraryDownloads).values({ themeId: id, downloads: 1 }).onConflictDoUpdate({
      target: libraryDownloads.themeId,
      set: { downloads: sql`${libraryDownloads.downloads} + 1` },
    });
    return descriptor;
  });
}
