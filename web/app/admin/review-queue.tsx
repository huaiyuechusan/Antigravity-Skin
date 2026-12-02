'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ReviewForm, submitReview, type ReviewDecision } from '../../components/review-form';
import type { versions } from '../../lib/schema.mts';
import { runBatch, type BatchFailure, type BatchProgress } from './batch-actions';
import { BatchFeedback, BatchSelection } from './list-controls';

type Status = (typeof versions.$inferSelect)['status'];
type ReviewItem = Pick<typeof versions.$inferSelect, 'id' | 'themeId' | 'name' | 'author' | 'number'
  | 'description' | 'source' | 'license' | 'reason'> & { date: string; picture: string | null; published: boolean };
type Selection = { id: string; key: string; name: string };

const states: Record<Status, string> = { pending: '待审核', approved: '已通过', rejected: '已驳回', withdrawn: '已下架' };
const decisions = { approve: '通过', reject: '驳回', withdraw: '下架' };

export function ReviewQueue({ status, items, total, page, pageCount }: {
  status: Status;
  items: ReviewItem[];
  total: number;
  page: number;
  pageCount: number;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Map<string, Selection>>(() => new Map());
  const [reason, setReason] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [failures, setFailures] = useState<BatchFailure[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const busy = reviewing || refreshing || progress !== null;
  const actionable = status === 'pending' || status === 'approved';
  const unit = status === 'approved' ? '套主题' : '个版本';

  // Withdrawing any approved version withdraws the entire theme.
  const selectionKey = (item: ReviewItem) => status === 'approved' ? item.themeId : item.id;
  const versionName = (item: ReviewItem) => `${item.name} · 版本 ${item.number}`;

  function selectItems(targets: readonly ReviewItem[], checked: boolean) {
    setSelected((current) => {
      const next = new Map(current);
      for (const item of targets) {
        const key = selectionKey(item);
        if (checked) next.set(key, { key, id: item.id, name: status === 'approved' ? item.name : versionName(item) });
        else next.delete(key);
      }
      return next;
    });
  }

  async function reviewBatch(decision: ReviewDecision) {
    if (!selected.size) return;
    if (decision !== 'approve' && !reason.trim()) {
      setError('请填写批量审核原因。');
      return;
    }
    if (decision === 'withdraw' && !window.confirm(`从主题广场下架选中的 ${selected.size} 套主题及其所有已发布版本？`)) return;

    setMessage('');
    setError('');
    setFailures([]);
    const result = await runBatch([...selected.values()], ({ id }) => submitReview(id, decision, reason), setProgress);
    setSelected((current) => {
      const next = new Map(current);
      for (const item of result.succeeded) next.delete(item.key);
      return next;
    });
    setFailures(result.failures);
    if (result.succeeded.length) setMessage(`已${decisions[decision]} ${result.succeeded.length} ${unit}。`);
    if (!result.failures.length) setReason('');
    startRefresh(() => router.refresh());
    setProgress(null);
  }

  function guardNavigation(event: React.MouseEvent<HTMLAnchorElement>) {
    if (busy) event.preventDefault();
  }

  return (
    <>
      <div className="section-heading admin-review-heading">
        <nav className="segmented admin-tabs" aria-label="审核状态">
          {(Object.keys(states) as Status[]).map((key) => (
            <Link key={key} href={`/admin?status=${key}`} prefetch={false} aria-current={status === key ? 'page' : undefined}
              aria-disabled={busy || undefined} tabIndex={busy ? -1 : undefined} onClick={guardNavigation}>{states[key]}</Link>
          ))}
        </nav>
        <p aria-live="polite">{total} 个版本</p>
      </div>
      <BatchFeedback progress={progress} message={refreshing ? '' : message} failures={failures} />
      {error && <p className="error admin-feedback" role="alert">{error}</p>}
      {actionable && (items.length > 0 || selected.size > 0) && (
        <div className="panel admin-batch-toolbar">
          <BatchSelection pageIds={items.map(selectionKey)} selected={selected} count={selected.size} unit={unit}
            disabled={busy} onSelectPage={(checked) => selectItems(items, checked)} onClear={() => setSelected(new Map())} />
          <div className="actions">
            {status === 'pending' ? (
              <>
                <button className="button compact primary" type="button" disabled={busy || !selected.size}
                  onClick={() => reviewBatch('approve')}>批量通过并上传 ZIP</button>
                <button className="button compact secondary" type="button" disabled={busy || !selected.size}
                  onClick={() => reviewBatch('reject')}>批量驳回</button>
              </>
            ) : (
              <button className="button compact secondary" type="button" disabled={busy || !selected.size}
                onClick={() => reviewBatch('withdraw')}>批量下架</button>
            )}
          </div>
          {selected.size > 0 && (
            <label className="field admin-batch-reason">批量审核备注
              <textarea rows={2} maxLength={1000} disabled={busy} value={reason}
                placeholder={status === 'pending' ? '驳回时须填写原因' : '填写下架原因'}
                onChange={(event) => { setReason(event.target.value); setError(''); }} />
            </label>
          )}
        </div>
      )}
      <div className="records">
        {items.map((item) => (
          <article key={item.id} className="panel review-card">
            <div className="review-cover">{item.picture ? <img src={item.picture} alt={`${item.name}预览`} loading="lazy" /> : <span>暂无网站预览</span>}</div>
            <div className="review-copy">
              <div className="admin-review-title">
                {actionable && (
                  <input className="admin-checkbox" type="checkbox" aria-label={`选择 ${status === 'approved' ? item.name : versionName(item)}`}
                    checked={selected.has(selectionKey(item))} disabled={busy}
                    onChange={(event) => selectItems([item], event.target.checked)} />
                )}
                <h2>{item.name}</h2>
              </div>
              <p className="muted small">{item.author} · 版本 {item.number} · {item.date}</p>
              {item.description && <p className="description">{item.description}</p>}
              <dl className="facts">
                <div><dt>来源</dt><dd>{/^https?:\/\//i.test(item.source) ? <a href={item.source} target="_blank" rel="noreferrer">{item.source}</a> : item.source}</dd></div>
                <div><dt>许可</dt><dd>{item.license}</dd></div>
                {item.reason && <div><dt>备注</dt><dd>{item.reason}</dd></div>}
              </dl>
              {status === 'approved' && (
                <p className="muted small">{item.published
                  ? <Link href={`/gallery/${encodeURIComponent(item.themeId)}`} prefetch={false}>在广场查看</Link>
                  : '发布附件不可用。'}</p>
              )}
              {actionable && <ReviewForm id={item.id} status={status} disabled={busy} onBusyChange={setReviewing} />}
            </div>
          </article>
        ))}
        {!items.length && <div className="empty"><h3>没有{states[status]}的版本</h3></div>}
      </div>
      {pageCount > 1 && (
        <nav className="pagination" aria-label="主题审核分页">
          {page > 1 && (
            <Link className="button compact secondary" href={`/admin?status=${status}&page=${page - 1}`}
              prefetch={false} aria-disabled={busy || undefined} tabIndex={busy ? -1 : undefined} onClick={guardNavigation}>上一页</Link>
          )}
          <span>第 {page} / {pageCount} 页</span>
          {page < pageCount && (
            <Link className="button compact secondary" href={`/admin?status=${status}&page=${page + 1}`}
              prefetch={false} aria-disabled={busy || undefined} tabIndex={busy ? -1 : undefined} onClick={guardNavigation}>下一页</Link>
          )}
        </nav>
      )}
    </>
  );
}
