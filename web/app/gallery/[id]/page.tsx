import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Cover } from '../../../components/cover';
import { catalogThemes } from '../../../lib/catalog.mts';

export const dynamic = 'force-dynamic';

export default async function ThemePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const theme = (await catalogThemes()).find((entry) => entry.id === id);
  if (!theme) notFound();
  const source = /^https?:\/\//i.test(theme.source);
  return (
    <main className="frame inner-page">
      <Link className="back-link" href="/gallery">主题广场</Link>
      <div className="theme-detail">
        <Cover image={theme.cover} palette={theme.palette} seed={theme.id} eager />
        <section className="detail-panel">
          <p className="muted">{theme.author}{theme.number ? ` · 版本 ${theme.number}` : ''}</p>
          <h1>{theme.name}</h1>
          {theme.description && <p className="description">{theme.description}</p>}
          <dl className="facts">
            <div><dt>素材来源</dt><dd>{source ? <a href={theme.source} target="_blank" rel="noreferrer">查看来源</a> : theme.source}</dd></div>
            <div><dt>许可</dt><dd>{theme.license}</dd></div>
            <div><dt>{theme.versionId ? '本站下载' : '原站下载'}</dt><dd>{theme.downloads > 0 ? theme.downloads.toLocaleString('zh-CN') : theme.versionId ? '0' : '暂无记录'}</dd></div>
          </dl>
          {theme.versionId ? (
            <>
              <div className="actions">
                <a className="button primary" href={`antigravity-skin://install/${theme.versionId}`}>一键换肤</a>
                <a className="button secondary" href={`/api/themes/${theme.versionId}/download`}>下载 ZIP</a>
                {theme.wallpaper && (
                  <a className="button secondary" href={theme.wallpaper} target="_blank" rel="noreferrer">查看原图</a>
                )}
              </div>
              <p className="muted small">需要 Windows 版 Antigravity Skin 0.5.0 或兼容版本。也可在开始菜单打开「Antigravity Skin - 导入主题 ZIP」。</p>
            </>
          ) : (
            <>
              <div className="actions">
                <a className="button primary" href={`antigravity-skin://select/${encodeURIComponent(theme.id)}`}>一键换肤</a>
                {theme.wallpaper && (
                  <a className="button secondary" href={theme.wallpaper} target="_blank" rel="noreferrer">查看原图</a>
                )}
                <a className="button secondary" href={theme.source} target="_blank" rel="noreferrer">查看 DreamSkin 原帖</a>
              </div>
              <p className="muted small">{theme.builtIn
                ? '已随客户端内置，确认后即可切换。'
                : '客户端从 GitHub Releases 下载主题包。应用后，可在「我的主题与壁纸」中离线切换。'}</p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
