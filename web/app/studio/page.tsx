import { headers } from 'next/headers';
import { Studio } from '../../components/studio';
import { currentUser, loginEnabled } from '../../lib/auth.mts';
import { availableLegacyThemes } from '../../lib/catalog.mts';
import { authorVersions } from '../../lib/community.mts';
import type { DraftInfo } from '../../lib/studio.mts';

export const dynamic = 'force-dynamic';
export const metadata = { title: '主题工作室' };

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const user = await currentUser(await headers());
  const query = await searchParams;
  let revision: DraftInfo | undefined;
  if (user && typeof query.theme === 'string') {
    const [version] = await authorVersions(user.id, query.theme);
    if (version) {
      const { themeId, name, author, description, source, license, appearance } = version;
      revision = { themeId, name, author, description, source, license, appearance };
    }
  }
  const sample = (await availableLegacyThemes()).find(({ id }) => id === 'milky-way')?.cover ?? undefined;
  return (
    <main className="frame inner-page studio-page">
      <div className="page-heading"><h1>{revision ? `更新「${revision.name}」` : '主题工作室'}</h1>
        <p className="muted">调整壁纸、焦点和明暗配色，即时查看在工作区中的效果。</p></div>
      <Studio key={revision?.themeId ?? 'new'} revision={revision} signedIn={Boolean(user)} loginAvailable={loginEnabled()} sample={sample} />
    </main>
  );
}
