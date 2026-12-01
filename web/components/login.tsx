'use client';

import { createAuthClient } from 'better-auth/react';
import { useState } from 'react';

const authClient = createAuthClient();

export function Login({ next, before }: { next: string; before?: () => Promise<void> }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" className="button primary" disabled={busy} onClick={async () => {
        setBusy(true);
        setMessage('');
        try {
          await before?.();
          const { error } = await authClient.signIn.social({ provider: 'github', callbackURL: next });
          if (error) throw new Error();
        } catch {
          setMessage('GitHub 登录未能开始，请稍后重试。');
        } finally {
          setBusy(false);
        }
      }}>{busy ? '正在登录…' : '使用 GitHub 登录'}</button>
      {message && <p className="error" role="alert">{message}</p>}
    </>
  );
}

export function Logout() {
  const [message, setMessage] = useState('');
  return (
    <>
      <button className="button secondary compact" type="button" onClick={async () => {
        try {
          const { error } = await authClient.signOut();
          if (error) throw new Error();
          location.assign('/account');
        } catch {
          setMessage('退出失败，请重试。');
        }
      }}>退出登录</button>
      {message && <span className="error" role="alert">{message}</span>}
    </>
  );
}
