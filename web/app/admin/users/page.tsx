import { headers } from 'next/headers';
import Link from 'next/link';
import { listAdminUsers } from '../../../lib/admin-users.mts';
import { canReview, currentUser } from '../../../lib/auth.mts';
import { AdminNavigation, ReviewerGate } from '../admin-ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: '用户管理', robots: { index: false, follow: false } };

type PageProps = { searchParams: Promise<{ q?: string | string[]; page?: string | string[] }> };
const searchLimit = 100;
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Shanghai',
});

async function UserDirectory({ searchParams }: PageProps) {
  const { q, page: pageParam } = await searchParams;
  const search = typeof q === 'string' ? q.replaceAll('\0', '').trim().slice(0, searchLimit) : '';
  const { totals, users, page, pageCount } = await listAdminUsers(search, typeof pageParam === 'string' ? Number(pageParam) : 1);
  const pageLink = (nextPage: number) => ({
    pathname: '/admin/users',
    query: search ? { q: search, page: nextPage } : { page: nextPage },
  });

  return (
    <>
      <dl className="admin-user-stats">
        <div className="panel"><dt>注册总人数</dt><dd>{totals.registered.toLocaleString('zh-CN')}</dd></div>
        <div className="panel"><dt>有效登录人数</dt><dd>{totals.signedIn.toLocaleString('zh-CN')}</dd></div>
      </dl>
      <section className="panel admin-user-list" aria-labelledby="user-list-heading">
        <div className="section-heading">
          <h2 id="user-list-heading">用户列表</h2>
          <form className="admin-user-search" role="search" action="/admin/users" method="get" key={search}>
            <input type="search" name="q" defaultValue={search} maxLength={searchLimit}
              aria-label="显示名称或 GitHub ID" placeholder="显示名称或 GitHub ID" />
            <button className="button compact secondary" type="submit">搜索</button>
            {search && <Link className="button compact secondary" href="/admin/users" prefetch={false}>清除</Link>}
          </form>
        </div>
        {users.length ? (
          <div className="admin-user-table" tabIndex={0} role="region" aria-label="用户账号">
            <table>
              <thead>
                <tr><th scope="col">显示名称</th><th scope="col">GitHub ID</th><th scope="col">注册时间</th><th scope="col">登录会话</th></tr>
              </thead>
              <tbody>
                {users.map((entry) => (
                  <tr key={entry.id}>
                    <th scope="row">{entry.name}</th>
                    <td>{entry.githubIds ?? '未关联'}</td>
                    <td><time dateTime={entry.createdAt.toISOString()}>{dateFormat.format(entry.createdAt)}</time></td>
                    <td><span className={entry.signedIn ? 'status signed-in' : 'status'}>{entry.signedIn ? '有效' : '无有效会话'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><h3>{search ? '没有匹配的用户' : '还没有注册用户'}</h3></div>}
        {pageCount > 1 && (
          <nav className="pagination" aria-label="用户列表分页">
            {page > 1 && <Link className="button compact secondary" href={pageLink(page - 1)} prefetch={false}>上一页</Link>}
            <span>第 {page} / {pageCount} 页</span>
            {page < pageCount && <Link className="button compact secondary" href={pageLink(page + 1)} prefetch={false}>下一页</Link>}
          </nav>
        )}
      </section>
    </>
  );
}

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const viewer = await currentUser(await headers());
  const allowed = viewer && await canReview(viewer.id);
  return (
    <main className="frame inner-page admin-page">
      <div className="page-heading"><h1>用户管理</h1></div>
      {allowed ? (
        <>
          <AdminNavigation current="/admin/users" />
          <UserDirectory searchParams={searchParams} />
        </>
      ) : <ReviewerGate signedIn={Boolean(viewer)} next="/admin/users" />}
    </main>
  );
}
