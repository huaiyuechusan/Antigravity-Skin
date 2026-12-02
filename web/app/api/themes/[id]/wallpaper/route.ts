import { getLegacyThemes } from '../../../../../lib/catalog.mts';
import { resolvePublishedAsset } from '../../../../../lib/community.mts';
import { errorResponse, HttpError } from '../../../../../lib/http.mts';
import { isDeletedLibraryTheme } from '../../../../../lib/library-deletions.mts';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const legacy = getLegacyThemes().find((theme) => theme.id === id);
    if (legacy) {
      if (!legacy.builtIn && await isDeletedLibraryTheme(id)) throw new HttpError(404, '此主题已删除。');
      if (!legacy.wallpaper) throw new HttpError(404, '该主题未配置在线原图地址。');
      return new Response(null, {
        status: 302,
        headers: { Location: legacy.wallpaper, 'Cache-Control': 'public, max-age=3600' },
      });
    }
    const result = await resolvePublishedAsset(id, 'wallpaper');
    if ('redirectUrl' in result) {
      return new Response(null, {
        status: 302,
        headers: { Location: result.redirectUrl, 'Cache-Control': 'no-store' },
      });
    }
    return new Response(new Uint8Array(result.bytes), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
