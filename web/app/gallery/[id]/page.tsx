import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FavoriteButton } from '../../../components/favorite-button';
import { IconArrowLeft, IconArrowUpRight, IconDownload, IconHeart, IconSparkles } from '../../../components/icons';
import { ThemeShowcase } from '../../../components/theme-showcase';
import { currentUser, loginProviders } from '../../../lib/auth.mts';
import { catalogThemes } from '../../../lib/catalog.mts';
import { hasThemeFavorite } from '../../../lib/theme-favorites.mts';

export const dynamic = 'force-dynamic';

const modeLabels = { auto: '自动明暗', dark: '深色', light: '浅色' } as const;
const swatchLabels = [
  ['background', '背景'],
  ['panel', '面板'],
  ['accent', '强调色'],
  ['text', '文字'],
] as const;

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
  const sourceKind = theme.builtIn ? '内置主题' : theme.versionId ? '社区投稿' : '主题库';
  const swatchPalette = theme.palette ?? theme.darkPalette;

  return (
    <main className="frame inner-page detail-page">
      <nav className="breadcrumb" aria-label="页面路径">
        <Link className="back-link" href="/gallery">
          <IconArrowLeft size={15} />
          <span>返回主题广场</span>
        </Link>
      </nav>
      <div className="theme-detail">
        <div className="detail-showcase">
          <ThemeShowcase theme={theme} />
          {swatchPalette && (
            <section className="panel palette-strip" aria-label="主题配色">
              <span className="palette-strip-title">主题配色</span>
              <div className="palette-swatches">
                {swatchLabels.map(([key, label]) => (
                  <div className="palette-chip" key={key}>
                    <span className="palette-dot" style={{ background: swatchPalette[key] }} aria-hidden="true" />
                    <span className="palette-chip-meta">
                      <span>{label}</span>
                      <code>{swatchPalette[key]}</code>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
        <section className="panel detail-panel">
          <h1>{theme.name}</h1>
          <div className="detail-byline">
            <span className="muted detail-author">作者 {theme.author}</span>
            <div className="detail-badges">
              <span className="meta-badge">{sourceKind}</span>
              <span className="meta-badge">{modeLabels[theme.appearance]}</span>
              {theme.number && <span className="meta-badge">版本 {theme.number}</span>}
            </div>
          </div>
          {theme.description && <p className="description">{theme.description}</p>}

          <dl className="detail-stats">
            <div className="stat-cell">
              <dt><IconDownload size={14} /> 本站下载</dt>
              <dd>{theme.downloads.toLocaleString('zh-CN')}</dd>
            </div>
            <div className="stat-cell">
              <dt><IconHeart size={14} /> 本站收藏</dt>
              <dd>{theme.favorites.toLocaleString('zh-CN')}</dd>
            </div>
          </dl>

          <dl className="facts">
            <div><dt>素材来源</dt><dd>{source ? <a href={theme.source} target="_blank" rel="noreferrer">查看来源</a> : theme.source}</dd></div>
            <div><dt>作品许可</dt><dd>{theme.license}</dd></div>
          </dl>

          <div className="actions detail-primary-actions">
            <a className="button primary" href={`antigravity-skin://${install}`}>
              <IconSparkles size={16} />
              一键换肤
            </a>
            {downloadId && (
              <a className="button secondary" href={`/api/themes/${encodeURIComponent(downloadId)}/download`}>
                <IconDownload size={16} />
                下载 ZIP
              </a>
            )}
            {viewer ? <FavoriteButton themeId={id} favorited={favorited} /> : loginProviders().length > 0 && (
              <Link className="button secondary" href={`/login?next=${encodeURIComponent(themePath)}`}>
                <IconHeart size={16} />
                登录后收藏
              </Link>
            )}
          </div>

          {(theme.wallpaper || (!theme.versionId && /^https:\/\/dreamskin\.cc\/themes\//i.test(theme.source))) && (
            <div className="detail-links">
              {theme.wallpaper && (
                <a className="inline-link" href={theme.wallpaper} target="_blank" rel="noreferrer">
                  <span>查看原图</span>
                  <IconArrowUpRight size={14} />
                </a>
              )}
              {!theme.versionId && /^https:\/\/dreamskin\.cc\/themes\//i.test(theme.source) && (
                <a className="inline-link" href={theme.source} target="_blank" rel="noreferrer">
                  <span>查看 DreamSkin 原帖</span>
                  <IconArrowUpRight size={14} />
                </a>
              )}
            </div>
          )}

          <p className="detail-note muted small">
            {theme.versionId
              ? '需要 Windows 版 Antigravity Skin 0.5.0 或兼容版本。也可在开始菜单打开「Antigravity Skin - 导入主题 ZIP」。'
              : theme.builtIn
                ? '已随客户端内置，确认后即可切换。'
                : '需要 Windows 版 Antigravity Skin 0.5.6 或更新版本。客户端从 Supabase 下载主题包，应用后可在「我的主题与壁纸」中离线切换。'}
          </p>
        </section>
      </div>
    </main>
  );
}
