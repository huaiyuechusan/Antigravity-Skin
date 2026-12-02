'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { GalleryTheme } from '../lib/catalog.mts';
import { Cover } from './cover';

const perPage = 12;
const modes = { auto: '自动明暗', dark: '深色', light: '浅色' };

export function Gallery({ themes }: { themes: GalleryTheme[] }) {
  const [query, setQuery] = useState('');
  const [appearance, setAppearance] = useState('all');
  const [source, setSource] = useState('all');
  const [sort, setSort] = useState('featured');
  const [page, setPage] = useState(1);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    const list = themes.filter((theme) => (!term || [theme.name, theme.author, theme.id]
      .some((part) => part.toLocaleLowerCase().includes(term)))
      && (appearance === 'all' || theme.appearance === appearance)
      && (source === 'all' || (source === 'built-in' && theme.builtIn)
        || (source === 'library' && !theme.builtIn && !theme.versionId) || (source === 'zip' && !theme.builtIn)));
    if (sort === 'popular') return list.sort((left, right) => right.downloads - left.downloads);
    if (sort === 'new') return list.sort((left, right) => (right.publishedAt ?? '').localeCompare(left.publishedAt ?? ''));
    return list.sort((left, right) => Number(Boolean(right.cover)) - Number(Boolean(left.cover)));
  }, [themes, query, appearance, source, sort]);
  const pages = Math.ceil(filtered.length / perPage);
  return (
    <section className="themes-section" aria-labelledby="theme-list">
      <div className="section-heading">
        <h2 id="theme-list">浏览主题</h2>
        <p aria-live="polite">{filtered.length} 套主题</p>
      </div>
      <div className="gallery-toolbar">
        <div className="segmented" aria-label="主题来源">
          {([['all', '全部'], ['built-in', '内置主题'], ['library', '主题库'], ['zip', '可下载 ZIP']] as const).map(([value, label]) => (
            <button type="button" key={value} aria-pressed={source === value} onClick={() => { setSource(value); setPage(1); }}>{label}</button>
          ))}
        </div>
        <div className="gallery-filters">
          <label className="search">
            <span className="search-icon" aria-hidden="true"></span>
            <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }}
              type="search" placeholder="搜索主题或作者" aria-label="搜索主题或作者" />
          </label>
          <select value={appearance} onChange={(event) => { setAppearance(event.target.value); setPage(1); }} aria-label="明暗模式">
            <option value="all">全部外观</option>
            {Object.entries(modes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }} aria-label="排序">
            <option value="featured">推荐</option>
            <option value="new">最新发布</option>
            <option value="popular">下载热度</option>
          </select>
        </div>
      </div>
      {filtered.length ? (
        <div className="theme-grid">
          {filtered.slice((page - 1) * perPage, page * perPage).map((theme) => (
            <Link className="theme-card" key={theme.id} href={`/gallery/${encodeURIComponent(theme.id)}`} prefetch={false}>
              <Cover image={theme.cover} palette={theme.palette} seed={theme.id} />
              <div className="theme-caption">
                <div className="theme-title">
                  <div><h3>{theme.name}</h3><p>{theme.author}</p></div>
                  <span>{theme.builtIn ? '内置' : theme.versionId ? modes[theme.appearance] : '主题库'}</span>
                </div>
                <dl className="theme-stats">
                  <div><dt>下载</dt><dd>{theme.downloads.toLocaleString('zh-CN')}</dd></div>
                  <div><dt>收藏</dt><dd>{theme.favorites.toLocaleString('zh-CN')}</dd></div>
                </dl>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty"><h3>没有符合条件的主题</h3><p>可以调整搜索和筛选条件，或在工作室制作一套主题。</p></div>
      )}
      {pages > 1 && (
        <div className="pagination" aria-label="分页">
          <button className="button secondary compact" disabled={page === 1} onClick={() => setPage(page - 1)}>上一页</button>
          <span>{page} / {pages}</span>
          <button className="button secondary compact" disabled={page === pages} onClick={() => setPage(page + 1)}>下一页</button>
        </div>
      )}
    </section>
  );
}
