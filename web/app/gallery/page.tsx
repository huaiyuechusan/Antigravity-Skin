import Link from 'next/link';
import { Cover } from '../../components/cover';
import { Gallery } from '../../components/gallery';
import { catalogThemes } from '../../lib/catalog.mts';

export const dynamic = 'force-dynamic';
export const metadata = { title: '主题广场' };

export default async function GalleryPage() {
  const themes = await catalogThemes();
  const featured = themes.find((theme) => theme.versionId && theme.cover) ?? themes.find((theme) => theme.id === 'milky-way');
  return (
    <main className="frame gallery-page">
      <section className="gallery-hero" aria-labelledby="gallery-title">
        <div className="hero-content">
          <span className="hero-kicker"><span></span> WINDOWS 主题社区</span>
          <h1 id="gallery-title">给 Antigravity<br />换个风景</h1>
          <p>探索社区壁纸与配色，或在工作室做一套自己的主题。</p>
          <div className="actions">
            <a className="button primary" href="#theme-list">浏览主题</a>
            <Link className="button secondary" href="/studio">打开工作室</Link>
          </div>
        </div>
        {featured && (
          <Link className="featured-cover" href={`/gallery/${encodeURIComponent(featured.id)}`}>
            <Cover image={featured.cover} seed={featured.id} eager />
            <div className="feature-caption"><span>{featured.name}</span><small>{featured.author}</small></div>
          </Link>
        )}
      </section>
      <Gallery themes={themes} />
    </main>
  );
}
