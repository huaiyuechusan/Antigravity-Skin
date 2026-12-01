import type { Metadata } from 'next';
import { getImageProps } from 'next/image';
import Link from 'next/link';
import projectIcon from '../../docs/images/project-icon.png';
import { Navigation } from '../components/navigation';
import { SiteAppearance } from '../components/site-appearance';
import './site.css';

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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: initializeAppearance }} /></head>
      <body>
        <header className="site-header">
          <div className="frame header-inner">
            <Link className="brand" href="/gallery">
              <img {...projectIconProps} className="brand-mark" />
              <span>Antigravity <strong>Skin</strong></span>
            </Link>
            <Navigation />
            <div className="header-actions">
              <SiteAppearance storageKey={appearanceKey} />
              <a className="button compact secondary header-download" href="https://github.com/huaiyuechusan/Antigravity-Skin/releases/latest">
                获取客户端
              </a>
            </div>
          </div>
        </header>
        {children}
        <footer className="frame site-footer">
          <span>Antigravity Skin</span>
          <a href="https://github.com/huaiyuechusan/Antigravity-Skin">GitHub</a>
        </footer>
      </body>
    </html>
  );
}
