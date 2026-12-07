import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IconArrowLeft } from '../../../../components/icons';
import { canReview, currentUser } from '../../../../lib/auth.mts';
import { loadGalleryThemeEditor } from '../../../../lib/gallery-theme-editor.mts';
import { ReviewerGate } from '../../admin-ui';
import { GalleryThemeEditor } from './theme-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: '编辑广场主题', robots: { index: false, follow: false } };

export default async function EditGalleryThemePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser(await headers());
  const allowed = user && await canReview(user.id);
  const themePath = encodeURIComponent(id);
  const editor = allowed ? await loadGalleryThemeEditor(id) : undefined;
  if (allowed && !editor) notFound();

  return (
    <main className="frame inner-page admin-page">
      <Link className="back-link" href="/admin/gallery" prefetch={false}>
        <IconArrowLeft size={15} />
        <span>返回广场管理</span>
      </Link>
      <div className="page-heading gallery-editor-heading">
        <div>
          <h1>编辑广场主题</h1>
          {editor && <p className="muted">保存后更新此主题在广场的展示。</p>}
        </div>
        {editor && <Link className="button compact secondary" href={`/gallery/${themePath}`} prefetch={false}>查看主题</Link>}
      </div>
      {editor ? <GalleryThemeEditor key={id} {...editor} />
        : <ReviewerGate signedIn={Boolean(user)} next={`/admin/gallery/${themePath}`} />}
    </main>
  );
}
