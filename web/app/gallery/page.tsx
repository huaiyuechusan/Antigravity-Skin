import { Gallery } from '../../components/gallery';
import { HeroStage } from '../../components/hero-stage';
import type { GalleryTheme } from '../../lib/catalog.mts';
import { galleryDisplay } from '../../lib/gallery-display.mts';

export const dynamic = 'force-dynamic';
export const metadata = { title: '主题广场' };

const downloadURL = 'https://github.com/huaiyuechusan/Antigravity-Skin/releases/latest';
const curatedOrder = ['lucy-moon', 'guiming.ink.morning-mist', 'reze', 'milky-way', 'deepseek', 'cecilylove002'];

function pickShowcaseThemes(
  visibleThemes: GalleryTheme[],
  featured: GalleryTheme | undefined,
  featuredThemeId: string | null,
): GalleryTheme[] {
  const picked = featured && featured.id === featuredThemeId ? [featured] : [];
  const seen = new Set(picked.map((theme) => theme.id));
  const add = (theme?: GalleryTheme) => {
    if (!theme || !theme.cover || seen.has(theme.id) || picked.length >= 6) return;
    seen.add(theme.id);
    picked.push(theme);
  };

  for (const [index, id] of curatedOrder.entries()) {
    add(visibleThemes.find((theme) => theme.id === id));
    if (index === 0) add(featured);
  }
  for (const theme of visibleThemes) {
    add(theme);
    if (picked.length >= 6) break;
  }
  return picked;
}

export default async function GalleryPage() {
  const { visibleThemes, featured, featuredThemeId } = await galleryDisplay();
  const showcase = pickShowcaseThemes(visibleThemes, featured, featuredThemeId);
  return (
    <main className="frame gallery-page">
      <HeroStage showcase={showcase} totalCount={visibleThemes.length} downloadURL={downloadURL} />
      <Gallery themes={visibleThemes} />
    </main>
  );
}
