'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export type ReviewDecision = 'approve' | 'reject' | 'withdraw';

export async function submitReview(id: string, decision: ReviewDecision, reason: string) {
  const response = await fetch(`/api/review/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, reason }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status) {
    throw new Error(result?.error || (response.ok ? '审核操作失败。' : `审核操作失败（HTTP ${response.status}）。`));
  }
  return result.status;
}

export function ReviewForm({ id, status, disabled, onBusyChange }: {
  id: string;
  status: 'pending' | 'approved';
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function decide(decision: ReviewDecision) {
    if (decision !== 'approve' && !reason.trim()) {
      setMessage('请填写审核原因。');
      return;
    }
    if (decision === 'withdraw' && !window.confirm('从主题广场下架这套主题及其所有已发布版本？')) return;
    setBusy(true);
    onBusyChange(true);
    setMessage('');
    try {
      const nextStatus = await submitReview(id, decision, reason);
      router.replace(`/admin?status=${nextStatus}`);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '审核操作失败。');
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="review-form">
      <label className="field">审核备注
        <textarea rows={2} maxLength={1000} value={reason} disabled={busy || disabled} onChange={(event) => setReason(event.target.value)}
          placeholder={status === 'pending' ? '驳回时须填写原因' : '填写下架原因'} />
      </label>
      <div className="actions">
        {status === 'pending' ? <>
          <button type="button" className="button primary compact" disabled={busy || disabled} onClick={() => decide('approve')}>通过并上传 ZIP</button>
          <button type="button" className="button secondary compact" disabled={busy || disabled} onClick={() => decide('reject')}>驳回</button>
        </> : <button type="button" className="button secondary compact" disabled={busy || disabled} onClick={() => decide('withdraw')}>从本站下架</button>}
      </div>
      {busy && <p className="muted small" role="status">正在保存审核操作…</p>}
      {message && <p className="error" role="alert">{message}</p>}
    </div>
  );
}
