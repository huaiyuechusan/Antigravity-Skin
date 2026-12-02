import { and, eq, sql } from 'drizzle-orm';
import { versionIdPattern } from '../../desktop/src/theme-package.mts';
import { getDb } from './db.mts';
import { isReleaseAsset } from './releases.mts';
import { versions } from './schema.mts';

type ThemeVersion = typeof versions.$inferSelect;

export function isPublishedVersion(version: ThemeVersion): version is ThemeVersion & { assetUrl: string } {
  return version.status === 'approved' && version.assetUrl !== null && isReleaseAsset(version.assetUrl, `${version.id}.zip`);
}

export function publishedPreviewUrl(id: string) {
  return `/api/themes/${id}/preview`;
}

function approvedVersionFilter(id: string) {
  return and(eq(versions.id, id), eq(versions.status, 'approved'));
}

export async function findPublishedVersion(id: string) {
  if (!versionIdPattern.test(id) || !process.env.DATABASE_URL) return;
  const [version] = await getDb().select().from(versions).where(approvedVersionFilter(id));
  if (version && isPublishedVersion(version)) return version;
}

export async function downloadDescriptor(id: string) {
  const version = await findPublishedVersion(id);
  if (!version) return;
  const [download] = await getDb().update(versions).set({ downloads: sql`${versions.downloads} + 1` })
    .where(and(approvedVersionFilter(id), eq(versions.assetUrl, version.assetUrl))).returning({ id: versions.id });
  if (!download) return;
  return { versionId: id, themeId: version.themeId, url: version.assetUrl, sha256: version.sha256, bytes: version.bytes };
}
