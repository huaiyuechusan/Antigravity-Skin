'use client';

import Link from 'next/link';
import { type FormEvent, useId, useMemo, useRef, useState } from 'react';
import type { GalleryTheme } from '../lib/catalog.mts';
import { Cover } from './cover';
import {
  IconArrowUpRight,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconHeart,
  IconRotateCcw,
  IconSearch,
  IconSliders,
  IconX,
} from './icons';

const perPage = 12;
const modes = { auto: '自动明暗', dark: '深色', light: '浅色' };

export function Gallery({ themes }: { themes: GalleryTheme[] }) {
  const listRef = useRef<HTMLElement>(null);
  const jumpInputId = useId();
  const [query, setQuery] = useState('');
  const [appearance, setAppearance] = useState('all');
  const [source, setSource] = useState('all');
  const [sort, setSort] = useState('featured');
  const [page, setPage] = useState(1);
  const [jumpPage, setJumpPage] = useState('');

  const hasFilters = Boolean(query.trim()) || appearance !== 'all' || source !== 'all';

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    const list = themes.filter((theme) => (!term || [theme.name, theme.author, theme.id]
      .some((part) => part.toLocaleLowerCase().includes(term)))
      && (appearance === 'all' || theme.appearance === appearance)
      && (source === 'all' || (source === 'built-in' && theme.builtIn)
        || (source === 'library' && !theme.builtIn && !theme.versionId) || (source === 'zip' && !theme.builtIn)));
    if (sort === 'popular') return list.sort((left, right) => right.downloads - left.downloads);
    if (sort === 'favorites') return list.sort((left, right) => right.favorites - left.favorites || right.downloads - left.downloads);
    if (sort === 'new') return list.sort((left, right) => (right.publishedAt ?? '').localeCompare(left.publishedAt ?? ''));
    return list.sort((left, right) => Number(Boolean(right.cover)) - Number(Boolean(left.cover)));
  }, [themes, query, appearance, source, sort]);

  const pages = Math.ceil(filtered.length / perPage);
  const currentPage = pages ? Math.min(page, pages) : 1;

  function resetPage() {
    setPage(1);
    setJumpPage('');
  }

  function resetFilters() {
    setQuery('');
    setAppearance('all');
    setSource('all');
    resetPage();
  }

  function changePage(nextPage: number) {
    const target = Math.min(Math.max(1, pages), Math.max(1, nextPage));
    setPage(target);
    setJumpPage('');
    listRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function handlePageJump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!jumpPage || pages <= 1) return;
    const parsed = Number.parseInt(jumpPage, 10);
    if (!Number.isFinite(parsed)) return;
    const target = Math.min(pages, Math.max(1, parsed));
    setJumpPage('');
    if (target !== currentPage) {
      changePage(target);
    }
  }

  return (
    <section ref={listRef} className="themes-section" aria-labelledby="theme-list">
      <div className="section-heading gallery-section-heading">
        <div className="section-title-group">
          <h2 id="theme-list">社区主题画廊</h2>
          <span className="count-pill" aria-live="polite">
            {hasFilters
              ? `${filtered.length.toLocaleString('zh-CN')} / ${themes.length.toLocaleString('zh-CN')}`
              : `${filtered.length.toLocaleString('zh-CN')} 套主题`}
          </span>
        </div>
        {hasFilters && (
          <button type="button" className="text-button reset-filters" onClick={resetFilters}>
            <IconRotateCcw size={14} />
            重置筛选
          </button>
        )}
      </div>

      <div className="gallery-dock">
        <div className="segmented" role="group" aria-label="主题来源">
          {([['all', '全部'], ['built-in', '内置主题'], ['library', '主题库'], ['zip', '可下载 ZIP']] as const).map(([value, label]) => (
            <button type="button" key={value} aria-pressed={source === value} onClick={() => { setSource(value); resetPage(); }}>{label}</button>
          ))}
        </div>
        <div className="gallery-filters">
          <div className="search">
            <IconSearch size={15} className="search-svg" />
            <input
              value={query}
              onChange={(event) => { setQuery(event.target.value); resetPage(); }}
              type="search"
              placeholder="搜索主题或作者"
              aria-label="搜索主题或作者"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                aria-label="清空搜索"
                onClick={() => { setQuery(''); resetPage(); }}
              >
                <IconX size={13} />
              </button>
            )}
          </div>
          <select value={appearance} onChange={(event) => { setAppearance(event.target.value); resetPage(); }} aria-label="明暗模式">
            <option value="all">全部外观</option>
            {Object.entries(modes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <select value={sort} onChange={(event) => { setSort(event.target.value); resetPage(); }} aria-label="排序">
            <option value="featured">推荐排序</option>
            <option value="new">最新发布</option>
            <option value="popular">下载热度</option>
            <option value="favorites">最多收藏</option>
          </select>
        </div>
      </div>

      {filtered.length ? (
        <div className="theme-grid">
          {filtered.slice((currentPage - 1) * perPage, currentPage * perPage).map((theme) => {
            const swatchSource = theme.palette ?? theme.darkPalette;
            const kindLabel = theme.builtIn ? '内置' : theme.versionId ? modes[theme.appearance] : '主题库';
            return (
              <Link className="theme-card" key={theme.id} href={`/gallery/${encodeURIComponent(theme.id)}`} prefetch={false}>
                <div className="card-media">
                  <Cover theme={theme} eager />
                  <span className="card-hover-pill" aria-hidden="true">
                    <span>查看并换肤</span>
                    <IconArrowUpRight size={13} />
                  </span>
                </div>
                <div className="theme-caption">
                  <div className="theme-headline">
                    <h3 className="theme-name">{theme.name}</h3>
                    <span className="theme-kind">{kindLabel}</span>
                  </div>
                  <div className="theme-foot">
                    <p className="theme-author">{theme.author}</p>
                    <div className="theme-foot-right">
                      {swatchSource && (
                        <span className="theme-swatches" aria-hidden="true">
                          <span style={{ background: swatchSource.background }} />
                          <span style={{ background: swatchSource.panel }} />
                          <span style={{ background: swatchSource.accent }} />
                        </span>
                      )}
                      <dl className="theme-stats">
                        <div title={`下载 ${theme.downloads.toLocaleString('zh-CN')} 次`}>
                          <dt className="sr-only">下载</dt>
                          <IconDownload size={13} />
                          <dd>{theme.downloads.toLocaleString('zh-CN')}</dd>
                        </div>
                        <div title={`收藏 ${theme.favorites.toLocaleString('zh-CN')} 次`}>
                          <dt className="sr-only">收藏</dt>
                          <IconHeart size={13} />
                          <dd>{theme.favorites.toLocaleString('zh-CN')}</dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="empty">
          <h3>没有符合条件的主题</h3>
          <p>可以调整搜索和筛选条件，或在工作室制作一套主题。</p>
          <div className="actions empty-actions">
            {hasFilters && (
              <button type="button" className="button secondary compact" onClick={resetFilters}>
                <IconRotateCcw size={14} />
                重置筛选
              </button>
            )}
            <Link className="button primary compact" href="/studio">
              <IconSliders size={14} />
              打开工作室
            </Link>
          </div>
        </div>
      )}

      {pages > 1 && (
        <nav className="pagination gallery-pagination" aria-label="分页">
          <div className="pagination-controls">
            <button type="button" className="button secondary compact" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}>
              <IconChevronLeft size={15} />
              上一页
            </button>
            <span className="pagination-status" aria-live="polite">第 {currentPage} / {pages} 页</span>
            <button type="button" className="button secondary compact" disabled={currentPage === pages} onClick={() => changePage(currentPage + 1)}>
              下一页
              <IconChevronRight size={15} />
            </button>
          </div>
          <span className="pagination-divider" aria-hidden="true" />
          <form className="pagination-jump" onSubmit={handlePageJump}>
            <label className="pagination-jump-label" htmlFor={jumpInputId}>
              <span>跳至</span>
              <input
                id={jumpInputId}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                spellCheck={false}
                maxLength={Math.max(4, String(pages).length + 1)}
                value={jumpPage}
                placeholder={String(currentPage)}
                aria-label={`跳转到第几页（共 ${pages} 页）`}
                onChange={(event) => setJumpPage(event.target.value.replace(/\D+/g, ''))}
              />
              <span>页</span>
            </label>
            <button type="submit" className="button secondary compact" disabled={!jumpPage}>
              跳转
            </button>
          </form>
        </nav>
      )}
    </section>
  );
}
