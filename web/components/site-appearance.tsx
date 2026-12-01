'use client';

import { useEffect, useState } from 'react';

const appearances = { light: '浅色', dark: '深色' } as const;
type Appearance = keyof typeof appearances;

export function SiteAppearance({ storageKey }: { storageKey: string }) {
  const [appearance, setAppearance] = useState<Appearance>('dark');
  useEffect(() => {
    if (document.documentElement.dataset.theme === 'light') setAppearance('light');
  }, []);

  function select(mode: Appearance) {
    document.documentElement.dataset.theme = mode;
    setAppearance(mode);
    try { localStorage.setItem(storageKey, mode); } catch {}
  }

  return (
    <div className="segmented site-appearance" role="group" aria-label="网站外观">
      {(['light', 'dark'] as const).map((mode) => (
        <button key={mode} type="button" aria-pressed={appearance === mode} onClick={() => select(mode)}>
          {appearances[mode]}
        </button>
      ))}
    </div>
  );
}
