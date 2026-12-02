'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Navigation({ downloadURL }: { downloadURL: string }) {
  const path = usePathname();
  return (
    <nav className="site-nav" aria-label="主导航">
      {([['/gallery', '主题广场'], ['/studio', '工作室'], ['/account', '我的投稿']] as const).map(([href, label]) => (
        <Link key={href} href={href} aria-current={path.startsWith(href) ? 'page' : undefined}>{label}</Link>
      ))}
      <a href={downloadURL}>获取客户端</a>
    </nav>
  );
}
