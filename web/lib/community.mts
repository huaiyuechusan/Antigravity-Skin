import { and, count, desc, eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import {
  communityIdPattern, maxThemePackageBytes, readThemePackage, themeSha256, versionIdPattern,
} from '../../desktop/src/theme-package.mts';
import { getDb } from './db.mts';
import { HttpError } from './http.mts';
import { findPublishedVersion } from './publication.mts';
import { publishZip, releasedPackage } from './releases.mts';
import { reviewLog, themes, versions } from './schema.mts';
import { deleteSubmission, readSubmission, saveSubmission } from './uploads.mts';

function text(data: FormData, field: string, limit: number, required = true): string {
  const value = data.get(field);
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    throw new HttpError(400, '请补全主题名称、作者、素材来源和许可信息。');
  }
  return value.trim();
}

async function clearPrivateCopy(id: string) {
  try {
    await deleteSubmission(id);
  } catch {
    console.warn(`Could not remove reviewed material ${id} from private storage.`);
  }
}

export async function submitTheme(ownerId: string, data: FormData) {
  const author = text(data, 'author', 80);
  const description = text(data, 'description', 1600, false);
  const source = text(data, 'source', 500);
  const license = text(data, 'license', 100);
  if (data.get('permission') !== 'confirmed') throw new HttpError(400, '请确认你有权公开分享这套主题。');
  const file = data.get('theme');
  if (!(file instanceof File) || !file.size || file.size > maxThemePackageBytes) {
    throw new HttpError(400, '主题 ZIP 无效或超过 4 MiB。');
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  let theme;
  try {
    const parsed = await readThemePackage(bytes);
    theme = parsed.theme;
    await Promise.all([parsed.wallpaper, parsed.preview].map((image) =>
      sharp(image, { limitInputPixels: 2560 ** 2, failOn: 'warning' }).resize(4, 4).toBuffer()));
  } catch {
    throw new HttpError(400, '主题 ZIP 或图片无法读取，请从工作室重新导出。');
  }
  const db = getDb();
  const id = crypto.randomUUID();
  const digest = await themeSha256(bytes);
  let stored = false;
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ownerId}, 853500))`);
      await tx.insert(themes).values({ id: theme.id, ownerId }).onConflictDoNothing();
      const [record] = await tx.select().from(themes).where(eq(themes.id, theme.id)).for('update');
      if (record?.ownerId !== ownerId) throw new HttpError(403, '只有主题作者可以提交新版本。');
      const [latest] = await tx.select({ number: versions.number, status: versions.status }).from(versions)
        .where(eq(versions.themeId, theme.id)).orderBy(desc(versions.number)).limit(1);
      if (latest?.status === 'pending') throw new HttpError(409, '该主题已有一个版本在等待审核。');
      const [awaiting] = await tx.select({ total: count() }).from(versions)
        .innerJoin(themes, eq(themes.id, versions.themeId))
        .where(and(eq(themes.ownerId, ownerId), eq(versions.status, 'pending')));
      if ((awaiting?.total ?? 0) >= 5) throw new HttpError(429, '你有 5 个待审主题，请等待审核。');
      const number = (latest?.number ?? 0) + 1;
      await tx.insert(versions).values({
        id, themeId: theme.id, number, name: theme.name, author, description, source, license,
        appearance: theme.appearance, accent: theme.colors.accent, sha256: digest, bytes: bytes.length,
      });
      stored = true;
      await saveSubmission(id, bytes);
      return { id, themeId: theme.id, number };
    });
  } catch (error) {
    if (stored) {
      const exists = await db.select({ id: versions.id }).from(versions).where(eq(versions.id, id)).limit(1).catch(() => undefined);
      if (exists?.length === 0) await clearPrivateCopy(id);
    }
    throw error;
  }
}

export async function authorVersions(ownerId: string, themeId?: string) {
  if (themeId && !communityIdPattern.test(themeId)) return [];
  return getDb().select({ version: versions }).from(versions).innerJoin(themes, eq(versions.themeId, themes.id))
    .where(and(eq(themes.ownerId, ownerId), themeId ? eq(themes.id, themeId) : undefined))
    .orderBy(desc(versions.createdAt)).limit(themeId ? 1 : 100).then((rows) => rows.map(({ version }) => version));
}

export async function moderationQueue() {
  return getDb().select().from(versions)
    .orderBy(sql`${versions.status} = 'pending' desc`, desc(versions.createdAt)).limit(250);
}

async function renderPreview(bytes: Buffer) {
  const { wallpaper } = await readThemePackage(bytes);
  return sharp(wallpaper, { limitInputPixels: 2560 ** 2 }).rotate()
    .resize({ width: 960, height: 640, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 81 }).toBuffer();
}

export async function pendingPreview(id: string) {
  if (!versionIdPattern.test(id)) throw new HttpError(404, '待审主题不存在。');
  const [record] = await getDb().select().from(versions).where(and(eq(versions.id, id), eq(versions.status, 'pending')));
  if (!record) throw new HttpError(404, '待审主题不存在。');
  const bytes = await readSubmission(id);
  if (record.bytes !== bytes.length || record.sha256 !== await themeSha256(bytes)) {
    throw new HttpError(409, '待审 ZIP 和投稿记录的校验值不一致。');
  }
  return renderPreview(bytes);
}

const maxCachedPreviews = 32;
const publishedPreviews = new Map<string, Promise<Buffer>>();

export async function publishedPreview(id: string) {
  const version = await findPublishedVersion(id);
  if (!version) throw new HttpError(404, '此版本尚未发布或已下架。');
  const key = `${version.id}:${version.sha256}`;
  const cached = publishedPreviews.get(key);
  if (cached) return cached;

  const image = releasedPackage(version.assetUrl, version.bytes, version.sha256).then(renderPreview).catch(() => {
    if (publishedPreviews.get(key) === image) publishedPreviews.delete(key);
    throw new HttpError(502, '主题预览暂时无法加载。');
  });
  publishedPreviews.set(key, image);
  if (publishedPreviews.size > maxCachedPreviews) {
    const oldest = publishedPreviews.keys().next();
    if (!oldest.done) publishedPreviews.delete(oldest.value);
  }
  return image;
}

export async function reviewVersion(id: string, reviewer: string, decision: unknown, reason: unknown) {
  if (!versionIdPattern.test(id)) throw new HttpError(404, '主题版本不存在。');
  if (decision !== 'approve' && decision !== 'reject' && decision !== 'withdraw') throw new HttpError(400, '审核操作无效。');
  if (typeof reason !== 'string' || reason.length > 1000 || (decision !== 'approve' && !reason.trim())) {
    throw new HttpError(400, '请填写审核原因（最多 1000 字）。');
  }
  const note = reason.trim() || null;
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const [target] = await tx.select({ themeId: versions.themeId }).from(versions).where(eq(versions.id, id));
    if (!target) throw new HttpError(404, '主题版本不存在。');
    await tx.select({ id: themes.id }).from(themes).where(eq(themes.id, target.themeId)).for('update');
    const [record] = await tx.select().from(versions).where(eq(versions.id, id)).for('update');
    if (!record) throw new HttpError(404, '主题版本不存在。');
    if (decision === 'withdraw') {
      if (record.status !== 'approved') throw new HttpError(409, '此主题当前无法下架。');
      const removed = await tx.update(versions).set({ status: 'withdrawn', reason: note, reviewedAt: new Date() })
        .where(and(eq(versions.themeId, record.themeId), eq(versions.status, 'approved')))
        .returning({ versionId: versions.id });
      await tx.insert(reviewLog).values(removed.map(({ versionId }) => ({ versionId, reviewerId: reviewer, status: 'withdrawn' as const, reason: note })));
      return { status: 'withdrawn', cleanup: false };
    }
    if (record.status === 'approved' && decision === 'approve') return { status: 'approved', cleanup: true };
    if (record.status !== 'pending') throw new HttpError(409, '此版本已审核，请刷新列表。');
    let assetUrl: string | undefined;
    if (decision === 'approve') {
      const bytes = await readSubmission(id);
      if (record.bytes !== bytes.length || record.sha256 !== await themeSha256(bytes)) {
        throw new HttpError(409, '待审 ZIP 和投稿记录的校验值不一致。');
      }
      assetUrl = await publishZip(id, bytes, record.sha256);
    }
    const status = decision === 'approve' ? 'approved' : 'rejected';
    await tx.update(versions).set({ status, assetUrl, reason: note, reviewedAt: new Date() }).where(eq(versions.id, id));
    await tx.insert(reviewLog).values({ versionId: id, reviewerId: reviewer, status, reason: note });
    return { status, cleanup: true };
  });
  if (result.cleanup) await clearPrivateCopy(id);
  if ((result.status === 'approved' || result.status === 'withdrawn') && process.env.WEB_DEPLOY_HOOK_URL) {
    try {
      const hook = new URL(process.env.WEB_DEPLOY_HOOK_URL);
      if (hook.protocol !== 'https:' || hook.username || hook.password) throw new Error();
      const response = await fetch(hook, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000) });
      await response.body?.cancel();
      if (!response.ok) throw new Error();
    } catch {
      console.warn('Community site deploy hook failed.');
    }
  }
  return result.status;
}
