import Link from 'next/link';
import { Login } from '../../components/login';
import { loginEnabled } from '../../lib/auth.mts';

const sections = [
  { href: '/admin', label: '主题审核' },
  { href: '/admin/gallery', label: '广场管理' },
  { href: '/admin/users', label: '用户管理' },
] as const;
type AdminSection = (typeof sections)[number]['href'];

export function AdminNavigation({ current }: { current: AdminSection }) {
  return (
    <nav className="segmented admin-nav" aria-label="后台导航">
      {sections.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={current === href ? 'page' : undefined} prefetch={false}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function ReviewerGate({ signedIn, next }: { signedIn: boolean; next: AdminSection }) {
  return (
    <section className="panel gate">
      <h2>需要审核员权限</h2>
      {!signedIn && loginEnabled() ? <Login next={next} /> : <p className="muted">
        {signedIn ? '当前 GitHub 账号未获审核权限。' : '配置 GitHub 登录和审核员账号后可访问。'}
      </p>}
    </section>
  );
}
