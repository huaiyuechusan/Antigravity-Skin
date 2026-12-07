import type { Metadata } from 'next';
import { Noto_Sans_SC } from 'next/font/google';
import { headers } from 'next/headers';
import { getImageProps } from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import projectIcon from '../../docs/images/project-icon.png';
import { IconGithub, IconStar } from '../components/icons';
import { Navigation } from '../components/navigation';
import { SiteAppearance } from '../components/site-appearance';
import { currentUser } from '../lib/auth.mts';
import './site.css';

const notoSansSC = Noto_Sans_SC({
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  preload: false,
  variable: '--font-cjk',
});

const repository = 'huaiyuechusan/Antigravity-Skin';
const repositoryURL = `https://github.com/${repository}`;
const compactCount = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });

const { props: projectIconProps } = getImageProps({
  src: projectIcon, alt: '', width: 30, height: 30, loading: 'eager',
});

export const metadata: Metadata = {
  title: { default: 'Antigravity Skin · 主题社区', template: '%s · Antigravity Skin' },
  description: '浏览、设计与分享 Windows 版 Antigravity 主题。',
  icons: { icon: projectIconProps.src },
};

const appearanceKey = 'antigravity-skin.site-appearance';
const initializeAppearance = `try {
  const appearance = localStorage.getItem(${JSON.stringify(appearanceKey)});
  if (appearance === 'light' || appearance === 'dark') document.documentElement.dataset.theme = appearance;
} catch {}`;

function RepositoryLink({ stars }: { stars?: number }) {
  const label = stars === undefined ? 'GitHub 仓库' : `GitHub 仓库，${stars.toLocaleString('zh-CN')} 颗星`;
  return (
    <a className="button compact secondary header-repository" href={repositoryURL} aria-label={label} title={label}>
      <IconGithub size={15} />
      <span>GitHub</span>
      {stars !== undefined && (
        <span className="repository-stars" aria-hidden="true">
          <IconStar size={12} />
          {compactCount.format(stars)}
        </span>
      )}
    </a>
  );
}

async function RepositoryStars() {
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}`, {
      headers: { Accept: 'application/vnd.github+json' },
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) {
      const { stargazers_count: stars } = await response.json() as { stargazers_count?: number };
      if (typeof stars === 'number' && Number.isSafeInteger(stars) && stars >= 0) return <RepositoryLink stars={stars} />;
    } else {
      await response.body?.cancel();
    }
  } catch {
    // The repository link remains available when the public API is unreachable.
  }
  return <RepositoryLink />;
}

function AccountLink({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <Link className="button compact primary header-account" href={signedIn ? '/account' : '/login'}>
      {signedIn ? '账号' : '登录'}
    </Link>
  );
}

async function HeaderAccount() {
  const user = await currentUser(await headers()).catch(() => undefined);
  return <AccountLink signedIn={Boolean(user)} />;
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" className={notoSansSC.variable} data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: initializeAppearance }} /></head>
      <body>
        <header className="site-header">
          <div className="frame header-inner">
            <Link className="brand" href="/gallery">
              <img {...projectIconProps} className="brand-mark" />
              <span className="brand-wordmark">Antigravity <strong>Skin</strong></span>
            </Link>
            <Navigation downloadURL={`${repositoryURL}/releases/latest`} />
            <div className="header-actions">
              <Suspense fallback={<RepositoryLink />}><RepositoryStars /></Suspense>
              <SiteAppearance storageKey={appearanceKey} />
              <Suspense fallback={<AccountLink />}><HeaderAccount /></Suspense>
            </div>
          </div>
        </header>
        {children}
        <footer className="site-footer-wrap">
          <div className="frame site-footer">
            <div className="footer-brand">
              <strong>Antigravity Skin</strong>
              <span className="muted">Windows 版 Antigravity 主题社区</span>
            </div>
            <nav className="footer-links" aria-label="页脚链接">
              <Link href="/gallery">主题广场</Link>
              <Link href="/studio">工作室</Link>
              <a href={`${repositoryURL}/releases/latest`}>下载客户端</a>
              <a href={repositoryURL}>GitHub</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
