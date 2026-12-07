import { headers } from 'next/headers';
import Link from 'next/link';
import { IconSliders } from '../../components/icons';
import { Login, Logout } from '../../components/login';
import { currentUser, loginProviders } from '../../lib/auth.mts';
import { authorVersions } from '../../lib/community.mts';
import { isPublishedVersion } from '../../lib/publication.mts';

export const dynamic = 'force-dynamic';
export const metadata = { title: '我的投稿' };

export default async function AccountPage() {
  const user = await currentUser(await headers());
  const items = user ? await authorVersions(user.id) : [];
  const providers = loginProviders();
  const status = { pending: '待审核', approved: '已发布', rejected: '已驳回', withdrawn: '已下架' };
  return (
    <main className="frame inner-page account-page">
      <div className="page-heading"><h1>我的投稿</h1><p className="muted">查看主题版本与审核结果。</p></div>
      {!user ? (
        <section className="panel gate">
          <h2>登录后查看投稿</h2>
          {providers.length ? <Login providers={providers} next="/account" /> : <p className="muted">社区登录尚未配置。</p>}
        </section>
      ) : (
        <>
          <div className="section-heading">
            <h2>{user.name}</h2><div className="actions"><Link className="button primary compact" href="/studio">打开工作室</Link><Logout /></div>
          </div>
          {items.length ? (
            <div className="records">
              {items.map((item) => (
                <article key={item.id} className="panel record">
                  <div>
                    <h3>{item.name}</h3>
                    <p className="muted small">版本 {item.number} · {item.createdAt.toISOString().slice(0, 10)}</p>
                    {item.reason && <p className="record-reason">{item.reason}</p>}
                  </div>
                  <div className="record-actions">
                    <span className={`status ${item.status}`}>{item.status === 'approved' && !isPublishedVersion(item) ? '已通过 · 发布附件不可用' : status[item.status]}</span>
                    {item.status !== 'pending' && <Link className="button secondary compact" href={`/studio?theme=${item.themeId}`}>编辑并提交新版本</Link>}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty">
              <h3>还没有投稿</h3>
              <p>在工作室完成主题后即可提交审核。</p>
              <div className="actions empty-actions">
                <Link className="button primary compact" href="/studio">
                  <IconSliders size={14} />
                  打开工作室
                </Link>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
