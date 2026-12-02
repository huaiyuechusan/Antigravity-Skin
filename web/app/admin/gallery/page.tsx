import { headers } from 'next/headers';
import { canReview, currentUser } from '../../../lib/auth.mts';
import { getLegacyThemes } from '../../../lib/catalog.mts';
import { themesAwaitingDeletion } from '../../../lib/community.mts';
import { galleryDisplay } from '../../../lib/gallery-display.mts';
import { libraryDeletionsInProgress } from '../../../lib/library-deletions.mts';
import { AdminNavigation, ReviewerGate } from '../admin-ui';
import { GalleryManager } from './gallery-manager';

export const dynamic = 'force-dynamic';
export const metadata = { title: '广场管理', robots: { index: false, follow: false } };

export default async function AdminGalleryPage() {
  const user = await currentUser(await headers());
  const allowed = user && await canReview(user.id);
  const [display, deletingCommunity, deletingLibrary] = allowed
    ? await Promise.all([galleryDisplay(), themesAwaitingDeletion(), libraryDeletionsInProgress()])
    : [null, [], []];
  const legacy = getLegacyThemes();
  const deletingThemes = [...deletingCommunity,
    ...deletingLibrary.map(({ id }) => legacy.find((theme) => theme.id === id) ?? { id, name: id, author: '主题库' }),
  ];

  return (
    <main className="frame inner-page admin-page">
      <div className="page-heading"><h1>广场管理</h1></div>
      {display ? (
        <>
          <AdminNavigation current="/admin/gallery" />
          <GalleryManager themes={display.allThemes} hiddenThemeIds={display.hiddenThemeIds}
            featured={display.featured} featuredThemeId={display.featuredThemeId} deletingThemes={deletingThemes} />
        </>
      ) : <ReviewerGate signedIn={Boolean(user)} next="/admin/gallery" />}
    </main>
  );
}
