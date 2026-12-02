import { headers } from 'next/headers';
import { canReview, currentUser } from '../../lib/auth.mts';
import { moderationQueue } from '../../lib/community.mts';
import { isPublishedVersion, publishedPreviewUrl } from '../../lib/publication.mts';
import { versionStatus } from '../../lib/schema.mts';
import { AdminNavigation, ReviewerGate } from './admin-ui';
import { ReviewQueue } from './review-queue';

export const dynamic = 'force-dynamic';
export const metadata = { title: '审核后台', robots: { index: false, follow: false } };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const user = await currentUser(await headers());
  const allowed = user && await canReview(user.id);
  const params = await searchParams;
  const status = versionStatus.enumValues.find((state) => state === params.status) ?? 'pending';
  const queue = allowed ? await moderationQueue(status, typeof params.page === 'string' ? Number(params.page) : 1) : null;
  return (
    <main className="frame inner-page admin-page">
      <div className="page-heading"><h1>主题审核</h1><p className="muted">预览投稿，核对素材来源和许可，管理已发布主题。</p></div>
      {!queue ? (
        <ReviewerGate signedIn={Boolean(user)} next="/admin" />
      ) : (
        <>
          <AdminNavigation current="/admin" />
          <ReviewQueue key={status} status={status} total={queue.total} page={queue.page} pageCount={queue.pageCount}
            items={queue.items.map((item) => {
              const { id, themeId, name, author, number, description, source, license, reason, createdAt } = item;
              const published = isPublishedVersion(item);
              const picture = status === 'pending' ? `/api/review/${id}/preview` : published ? publishedPreviewUrl(id) : null;
              return { id, themeId, name, author, number, description, source, license, reason,
                date: createdAt.toISOString().slice(0, 10), picture, published };
            })} />
        </>
      )}
    </main>
  );
}
