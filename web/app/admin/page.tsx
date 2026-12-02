import { headers } from 'next/headers';
import Link from 'next/link';
import { Login } from '../../components/login';
import { ReviewForm } from '../../components/review-form';
import { canReview, currentUser, loginEnabled } from '../../lib/auth.mts';
import { moderationQueue } from '../../lib/community.mts';
import { isPublishedVersion, publishedPreviewUrl } from '../../lib/publication.mts';

export const dynamic = 'force-dynamic';
export const metadata = { title: '审核后台', robots: { index: false, follow: false } };
const states = { pending: '待审核', approved: '已通过', rejected: '已驳回', withdrawn: '已下架' } as const;
type Status = keyof typeof states;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await currentUser(await headers());
  const allowed = user && await canReview(user.id);
  const query = (await searchParams).status;
  const status: Status = typeof query === 'string' && Object.hasOwn(states, query) ? query as Status : 'pending';
  const items = allowed ? await moderationQueue() : [];
  return (
    <main className="frame inner-page admin-page">
      <div className="page-heading"><h1>主题审核</h1><p className="muted">预览投稿，核对素材来源和许可，管理已发布主题。</p></div>
      {!allowed ? (
        <section className="panel gate">
          <h2>需要审核员权限</h2>
          {!user && loginEnabled() ? <Login next="/admin" /> : <p className="muted">
            {user ? '当前 GitHub 账号未获审核权限。' : '配置 GitHub 登录和审核员账号后可访问。'}
          </p>}
        </section>
      ) : (
        <>
          <div className="section-heading">
            <nav className="segmented admin-tabs" aria-label="审核状态">
              {(Object.keys(states) as Status[]).map((key) => (
                <Link key={key} href={`/admin?status=${key}`} aria-current={status === key ? 'page' : undefined}>{states[key]}</Link>
              ))}
            </nav>
            <p>{items.filter((item) => item.status === status).length} 个版本</p>
          </div>
          <div className="records">
            {items.filter((item) => item.status === status).map((item) => {
              const published = isPublishedVersion(item);
              const picture = item.status === 'pending' ? `/api/review/${item.id}/preview` : published ? publishedPreviewUrl(item.id) : null;
              return (
                <article key={item.id} className="panel review-card">
                  <div className="review-cover">{picture ? <img src={picture} alt={`${item.name}预览`} loading="lazy" /> : <span>暂无网站预览</span>}</div>
                  <div className="review-copy">
                    <h2>{item.name}</h2>
                    <p className="muted small">{item.author} · 版本 {item.number} · {item.createdAt.toISOString().slice(0, 10)}</p>
                    {item.description && <p className="description">{item.description}</p>}
                    <dl className="facts">
                      <div><dt>来源</dt><dd>{/^https?:\/\//i.test(item.source) ? <a href={item.source} target="_blank" rel="noreferrer">{item.source}</a> : item.source}</dd></div>
                      <div><dt>许可</dt><dd>{item.license}</dd></div>
                      {item.reason && <div><dt>备注</dt><dd>{item.reason}</dd></div>}
                    </dl>
                    {item.status === 'approved' && (
                      <p className="muted small">{published
                        ? <Link href={`/gallery/${encodeURIComponent(item.themeId)}`} prefetch={false}>在广场查看</Link>
                        : '发布附件不可用。'}</p>
                    )}
                    {(item.status === 'pending' || item.status === 'approved') && <ReviewForm id={item.id} status={item.status} />}
                  </div>
                </article>
              );
            })}
            {items.every((item) => item.status !== status) && <div className="empty"><h3>没有{states[status]}的版本</h3></div>}
          </div>
        </>
      )}
    </main>
  );
}
