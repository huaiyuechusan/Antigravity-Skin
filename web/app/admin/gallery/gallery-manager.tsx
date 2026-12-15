'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Cover } from '../../../components/cover';
import { IconSearch } from '../../../components/icons';
import type { GalleryTheme } from '../../../lib/catalog.mts';
import type { GalleryChange } from '../../../lib/gallery-display.mts';
import { runBatch, type BatchFailure, type BatchProgress } from '../batch-actions';
import { BatchFeedback, BatchSelection } from '../list-controls';

const visibilityFilters = { all: '全部', visible: '展示中', hidden: '已隐藏' } as const;
const pageSizes = [6, 12, 24, 48, 96];
const messages = {
  hide: '已从广场隐藏。',
  show: '已恢复广场展示。',
  feature: '已设为广场主图。',
  automatic: '已恢复自动选图。',
  delete: '主题、素材及 GitHub Release 附件已删除。',
};
const batchLabels = { hide: '隐藏', show: '恢复展示', delete: '删除' } as const;

type ThemeName = Pick<GalleryTheme, 'id' | 'name' | 'author'>;
type AdminChange = GalleryChange | { action: 'delete'; themeId: string };
type BatchAction = keyof typeof batchLabels;

type Props = {
  themes: GalleryTheme[];
  hiddenThemeIds: string[];
  featured?: GalleryTheme;
  featuredThemeId: string | null;
  deletingThemes: ThemeName[];
};

async function submitChange(change: AdminChange) {
  const response = await fetch('/api/admin/gallery', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => undefined);
    throw new Error(result?.error || `广场设置保存失败（HTTP ${response.status}）。`);
  }
}

export function GalleryManager({ themes, hiddenThemeIds, featured, featuredThemeId, deletingThemes }: Props) {
  const router = useRouter();
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState('');
  const [visibility, setVisibility] = useState<keyof typeof visibilityFilters>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [featureChoice, setFeatureChoice] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [failures, setFailures] = useState<BatchFailure[]>([]);
  const [batchMessage, setBatchMessage] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const busy = saving || refreshing || progress !== null;

  const hidden = new Set(hiddenThemeIds);
  const visibleThemes = themes.filter((theme) => !hidden.has(theme.id));
  const chosenTheme = visibleThemes.find((theme) => theme.id === featureChoice);
  const term = query.trim().toLocaleLowerCase();
  const filtered = themes.filter((theme) => (visibility === 'all' || hidden.has(theme.id) === (visibility === 'hidden'))
    && (!term || [theme.name, theme.author, theme.id].some((part) => part.toLocaleLowerCase().includes(term))));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageThemes = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageIds = pageThemes.map(({ id }) => id);
  const selected = themes.filter((theme) => selectedIds.has(theme.id));
  const batchTargets = {
    hide: selected.filter(({ id }) => !hidden.has(id)),
    show: selected.filter(({ id }) => hidden.has(id)),
    delete: selected.filter(({ builtIn }) => !builtIn),
  };

  function selectThemes(ids: readonly string[], checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    listHeading.current?.scrollIntoView({ block: 'start' });
  }

  async function save(change: AdminChange) {
    setSaving(true);
    setMessage('');
    setError('');
    setBatchMessage('');
    setFailures([]);
    try {
      await submitChange(change);
      if (change.action === 'feature' || change.action === 'automatic') setFeatureChoice('');
      if (change.action === 'delete') selectThemes([change.themeId], false);
      startRefresh(() => router.refresh());
      setMessage(messages[change.action]);
    } catch (failure) {
      if (change.action === 'delete') startRefresh(() => router.refresh());
      setError(failure instanceof Error ? failure.message : '广场操作失败。');
    } finally {
      setSaving(false);
    }
  }

  async function saveBatch(action: BatchAction) {
    const targets = batchTargets[action];
    if (!targets.length) return;
    if (action === 'delete' && !window.confirm(
      `永久删除选中的 ${targets.length} 套主题及其全部版本？\n\n${targets.map(({ name }) => name).join('、')}\n\n站内记录、素材和对应的 ZIP 安装包都会被删除。此操作无法撤销。`,
    )) return;

    setMessage('');
    setError('');
    setBatchMessage('');
    setFailures([]);
    const result = await runBatch(targets, ({ id }) => submitChange({ action, themeId: id }), setProgress);
    selectThemes(result.succeeded.map(({ id }) => id), false);
    setFailures(result.failures);
    if (result.succeeded.length) setBatchMessage(`已${batchLabels[action]} ${result.succeeded.length} 套主题。`);
    startRefresh(() => router.refresh());
    setProgress(null);
  }

  function remove(theme: ThemeName) {
    if (window.confirm(`永久删除「${theme.name}」及其全部版本？站内记录、素材和 GitHub Release 中对应的 ZIP 附件都会被删除。此操作无法撤销。`)) {
      void save({ action: 'delete', themeId: theme.id });
    }
  }

  return (
    <>
      <section className="panel admin-gallery-feature" aria-labelledby="gallery-feature-heading">
        <div>
          <h2 id="gallery-feature-heading">当前主图</h2>
          <p className="muted">{featured
            ? `${featured.name} · ${featured.id === featuredThemeId ? '手动指定' : '自动选择'}`
            : '暂无展示主题'}</p>
        </div>
        <div className="actions">
          <form className="admin-feature-picker" onSubmit={(event) => {
            event.preventDefault();
            if (chosenTheme && !busy && chosenTheme.id !== featuredThemeId) {
              void save({ action: 'feature', themeId: chosenTheme.id });
            }
          }}>
            <select aria-label="指定主图主题" value={chosenTheme?.id ?? ''} disabled={busy || !visibleThemes.length}
              onChange={(event) => setFeatureChoice(event.target.value)}>
              <option value="">选择主图主题</option>
              {visibleThemes.map((theme) => <option key={theme.id} value={theme.id}>{theme.name} · {theme.author}</option>)}
            </select>
            <button className="button compact primary" type="submit"
              disabled={busy || !chosenTheme || chosenTheme.id === featuredThemeId}>保存主图</button>
          </form>
          {featuredThemeId && (
            <button className="button compact secondary" type="button" disabled={busy}
              onClick={() => save({ action: 'automatic' })}>恢复自动选图</button>
          )}
          <Link className="button compact secondary" href="/gallery" prefetch={false}>查看主题广场</Link>
        </div>
      </section>
      {saving && <p className="muted small admin-feedback" role="status">正在处理广场操作…</p>}
      {!busy && message && <p className="notice admin-feedback" role="status">{message}</p>}
      {error && <p className="error admin-feedback" role="alert">{error}</p>}
      {deletingThemes.length > 0 && (
        <section className="records admin-gallery-deletions" aria-labelledby="gallery-deletions-heading">
          <h2 id="gallery-deletions-heading">待完成删除</h2>
          {deletingThemes.map((theme) => (
            <article key={theme.id} className="panel admin-gallery-row">
              <div>
                <h3>{theme.name}</h3>
                <p className="muted small">{theme.author}</p>
              </div>
              <button className="button compact danger" type="button" disabled={busy}
                aria-label={`继续删除 ${theme.name}`} onClick={() => remove(theme)}>继续删除</button>
            </article>
          ))}
        </section>
      )}
      <section aria-labelledby="gallery-management-heading">
        <div className="section-heading">
          <h2 id="gallery-management-heading" ref={listHeading}>主题列表</h2>
          <p aria-live="polite">{filtered.length} 套主题</p>
        </div>
        <div className="gallery-toolbar">
          <div className="segmented" role="group" aria-label="展示状态">
            {(Object.keys(visibilityFilters) as (keyof typeof visibilityFilters)[]).map((filter) => (
              <button type="button" key={filter} aria-pressed={filter === visibility}
                onClick={() => { setVisibility(filter); setPage(1); }}>{visibilityFilters[filter]}</button>
            ))}
          </div>
          <label className="search">
            <IconSearch size={15} className="search-svg" />
            <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }}
              placeholder="搜索主题或作者" aria-label="搜索主题或作者" />
          </label>
        </div>
        {(pageThemes.length > 0 || selected.length > 0) && (
          <div className="panel admin-batch-toolbar">
            <BatchSelection pageIds={pageIds} selected={selectedIds} count={selected.length} unit="套主题"
              disabled={busy} onSelectPage={(checked) => selectThemes(pageIds, checked)} onClear={() => setSelectedIds(new Set())} />
            <div className="actions">
              {(Object.keys(batchLabels) as BatchAction[]).map((action) => (
                <button type="button" key={action} className={`button compact ${action === 'delete' ? 'danger' : 'secondary'}`}
                  disabled={busy || !batchTargets[action].length} onClick={() => saveBatch(action)}>
                  批量{batchLabels[action]}{batchTargets[action].length > 0 ? `（${batchTargets[action].length}）` : ''}
                </button>
              ))}
            </div>
          </div>
        )}
        <BatchFeedback progress={progress} message={busy ? '' : batchMessage} failures={failures} />
        <div className="records">
          {pageThemes.map((theme) => {
            const isHidden = hidden.has(theme.id);
            const isFeatured = featured?.id === theme.id;
            return (
              <article key={theme.id} className="panel admin-gallery-row">
                <div className="admin-gallery-theme">
                  <input className="admin-checkbox" type="checkbox" aria-label={`选择 ${theme.name}`}
                    checked={selectedIds.has(theme.id)} disabled={busy}
                    onChange={(event) => selectThemes([theme.id], event.target.checked)} />
                  <Link className="admin-gallery-editor-link" href={`/admin/gallery/${encodeURIComponent(theme.id)}`}
                    aria-label={`编辑 ${theme.name}`} prefetch={false}>
                    <Cover theme={theme} />
                    <div>
                      <h3>{theme.name}</h3>
                      <p className="muted small">{theme.author} · {theme.builtIn ? '内置主题' : theme.versionId ? '社区投稿' : '主题库'}</p>
                    </div>
                  </Link>
                </div>
                <div className="actions">
                  <span className={`status${isHidden ? '' : ' approved'}`}>
                    {isHidden ? '已隐藏' : isFeatured ? '当前主图' : '展示中'}
                  </span>
                  {!isHidden && featuredThemeId !== theme.id && (
                    <button className="button compact secondary" type="button" disabled={busy}
                      aria-label={`设为主图 ${theme.name}`} onClick={() => save({ action: 'feature', themeId: theme.id })}>
                      设为主图
                    </button>
                  )}
                  <button className="button compact secondary" type="button" disabled={busy}
                    aria-label={`${isHidden ? '恢复展示' : '隐藏'} ${theme.name}`}
                    onClick={() => save({ action: isHidden ? 'show' : 'hide', themeId: theme.id })}>
                    {isHidden ? '恢复展示' : '隐藏'}
                  </button>
                  {!theme.builtIn && (
                    <button className="button compact danger" type="button" disabled={busy}
                      aria-label={`删除主题 ${theme.name}`} onClick={() => remove(theme)}>删除主题</button>
                  )}
                </div>
              </article>
            );
          })}
          {!filtered.length && <div className="empty"><h3>没有符合条件的主题</h3></div>}
        </div>
        <nav className="pagination admin-gallery-pagination" aria-label="主题列表分页">
          {pageCount > 1 && (
            <>
              <button type="button" className="button compact secondary" disabled={busy || currentPage === 1}
                onClick={() => goToPage(currentPage - 1)}>上一页</button>
              <span aria-live="polite">第 {currentPage} / {pageCount} 页</span>
              <button type="button" className="button compact secondary" disabled={busy || currentPage === pageCount}
                onClick={() => goToPage(currentPage + 1)}>下一页</button>
            </>
          )}
          <label className="admin-gallery-page-size">
            每页显示
            <select value={pageSize} disabled={busy} onChange={(event) => {
              setPageSize(Number(event.target.value));
              goToPage(1);
            }}>
              {pageSizes.map((size) => <option key={size} value={size}>{size} 套</option>)}
            </select>
          </label>
        </nav>
      </section>
    </>
  );
}
