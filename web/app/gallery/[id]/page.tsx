import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Cover } from '../../../components/cover';
import { FavoriteButton } from '../../../components/favorite-button';
import { currentUser, loginProviders } from '../../../lib/auth.mts';
import { catalogThemes } from '../../../lib/catalog.mts';
import { hasThemeFavorite } from '../../../lib/theme-favorites.mts';

export const dynamic = 'force-dynamic';

export default async function ThemePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const theme = (await catalogThemes()).find((entry) => entry.id === id);
  if (!theme) notFound();
  const source = /^https?:\/\//i.test(theme.source);
  const viewer = await currentUser(await headers());
  const favorited = viewer ? await hasThemeFavorite(id, viewer.id) : false;
  const themePath = `/gallery/${encodeURIComponent(id)}`;
  const install = theme.versionId ? `install/${theme.versionId}` : `select/${encodeURIComponent(id)}`;
  const downloadId = theme.versionId ?? (theme.builtIn ? undefined : id);
  return (
    <main className="frame inner-page">
      <Link className="back-link" href="/gallery">主题广场</Link>
      <div className="theme-detail">
        <Cover theme={theme} eager />
        <section className="detail-panel">
          <p className="muted">{theme.author}{theme.number ? ` · 版本 ${theme.number}` : ''}</p>
          <h1>{theme.name}</h1>
          {theme.description && <p className="description">{theme.description}</p>}
          <dl className="facts">
            <div><dt>素材来源</dt><dd>{source ? <a href={theme.source} target="_blank" rel="noreferrer">查看来源</a> : theme.source}</dd></div>
            <div><dt>许可</dt><dd>{theme.license}</dd></div>
            <div><dt>本站下载</dt><dd>{theme.downloads.toLocaleString('zh-CN')}</dd></div>
            <div><dt>本站收藏</dt><dd>{theme.favorites.toLocaleString('zh-CN')}</dd></div>
          </dl>
          <div className="actions">
            <a className="button primary" href={`antigravity-skin://${install}`}>一键换肤</a>
            {downloadId && <a className="button secondary" href={`/api/themes/${encodeURIComponent(downloadId)}/download`}>下载 ZIP</a>}
            {theme.wallpaper && <a className="button secondary" href={theme.wallpaper} target="_blank" rel="noreferrer">查看原图</a>}
            {!theme.versionId && /^https:\/\/dreamskin\.cc\/themes\//i.test(theme.source) && (
              <a className="button secondary" href={theme.source} target="_blank" rel="noreferrer">查看 DreamSkin 原帖</a>
            )}
            {viewer ? <FavoriteButton themeId={id} favorited={favorited} /> : loginProviders().length > 0 && (
              <Link className="button secondary" href={`/login?next=${encodeURIComponent(themePath)}`}>登录后收藏</Link>
            )}
          </div>
          {theme.versionId ? (
            <p className="muted small">需要 Windows 版 Antigravity Skin 0.5.0 或兼容版本。也可在开始菜单打开「Antigravity Skin - 导入主题 ZIP」。</p>
          ) : (
            <p className="muted small">{theme.builtIn
              ? '已随客户端内置，确认后即可切换。'
              : '需要 Windows 版 Antigravity Skin 0.5.6 或更新版本。客户端从 Supabase 下载主题包，应用后可在「我的主题与壁纸」中离线切换。'}</p>
          )}
        </section>
      </div>
    </main>
  );
}
