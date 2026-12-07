import Link from 'next/link';
import { IconArrowLeft, IconSliders } from '../components/icons';

export default function NotFound() {
  return (
    <main className="frame inner-page not-found-page">
      <section className="panel not-found-card" aria-labelledby="not-found-title">
        <span className="not-found-code" aria-hidden="true">404</span>
        <h1 id="not-found-title">没有找到这个页面</h1>
        <p className="muted">该主题可能已被下架、隐藏，或链接地址有误。你可以返回主题广场继续浏览，或在工作室制作自己的主题。</p>
        <div className="actions">
          <Link className="button primary" href="/gallery">
            <IconArrowLeft size={16} />
            返回主题广场
          </Link>
          <Link className="button secondary" href="/studio">
            <IconSliders size={16} />
            打开工作室
          </Link>
        </div>
      </section>
    </main>
  );
}
