'use client';

import { createAuthClient } from 'better-auth/react';
import { useState } from 'react';
import type { LoginProvider } from '../lib/auth.mts';
import { IconGithub, IconLinuxDo } from './icons';

const authClient = createAuthClient();
const providerNames = { linuxdo: 'Linux DO', github: 'GitHub' } satisfies Record<LoginProvider, string>;

export function Login({ providers, next, before }: {
  providers: readonly LoginProvider[];
  next: string;
  before?: () => Promise<void>;
}) {
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<LoginProvider>();

  async function signIn(provider: LoginProvider) {
    setPending(provider);
    setMessage('');
    try {
      await before?.();
      const { error } = await authClient.signIn.social({ provider, callbackURL: next, errorCallbackURL: '/login' });
      if (error) throw new Error();
    } catch {
      setMessage(`${providerNames[provider]} 登录未能开始，请稍后重试。`);
    } finally {
      setPending(undefined);
    }
  }

  return (
    <div className="login-options">
      {providers.map((provider, index) => (
        <button key={provider} type="button" className={`button ${index === 0 ? 'primary' : 'secondary'}`}
          disabled={Boolean(pending)} onClick={() => void signIn(provider)}>
          {provider === 'github' ? <IconGithub size={16} /> : <IconLinuxDo size={16} />}
          {pending === provider ? '正在跳转…' : `使用 ${providerNames[provider]} 登录`}
        </button>
      ))}
      {message && <p className="error" role="alert">{message}</p>}
    </div>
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
