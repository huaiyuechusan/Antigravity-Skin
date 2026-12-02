import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import projectIcon from '../../../docs/images/project-icon.png';
import { Login } from '../../components/login';
import { currentUser, loginProviders } from '../../lib/auth.mts';

export const metadata = { title: '登录' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const returnPath = typeof next === 'string' && /^\/gallery\/[\w-][\w.-]*$/.test(next) ? next : '/account';
  if (!error && await currentUser(await headers())) redirect(returnPath);
  const providers = loginProviders();

  return (
    <main className="frame sign-in-page">
      <section className="panel sign-in-card" aria-labelledby="sign-in-title">
        <img src={projectIcon.src} alt="" width={52} height={52} />
        <h1 id="sign-in-title">登录 Antigravity Skin</h1>
        <p className="muted">提交主题并查看审核进度。</p>
        {error && <p className="error" role="alert">登录未完成，请重试。</p>}
        {providers.length ? <Login providers={providers} next={returnPath} />
          : <p className="notice">社区登录尚未配置。</p>}
      </section>
    </main>
  );
}
