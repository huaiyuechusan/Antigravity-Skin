'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

export function FavoriteButton({ themeId, favorited }: { themeId: string; favorited: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState('');

  async function save() {
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`/api/themes/${encodeURIComponent(themeId)}/favorite`, {
        method: favorited ? 'DELETE' : 'PUT',
      });
      if (!response.ok) {
        const result = await response.json().catch(() => undefined);
        throw new Error(result?.error || '无法保存收藏，请重试。');
      }
      startRefresh(() => router.refresh());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法保存收藏，请重试。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button className="button secondary" type="button" disabled={saving || refreshing} onClick={() => void save()}>
        {favorited ? '取消收藏' : '收藏主题'}
      </button>
      {error && <p className="error favorite-error" role="alert">{error}</p>}
    </>
  );
}
