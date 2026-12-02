import { communityIdPattern } from '../../../../../desktop/src/theme-package.mts';
import { canReview, currentUser } from '../../../../lib/auth.mts';
import { libraryDescriptor } from '../../../../lib/catalog.mts';
import { deleteCommunityTheme } from '../../../../lib/community.mts';
import { updateGalleryDisplay } from '../../../../lib/gallery-display.mts';
import { errorResponse, HttpError, limitedBody, requireSameOrigin } from '../../../../lib/http.mts';
import { deleteLibraryTheme } from '../../../../lib/library-deletions.mts';

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await currentUser(request.headers);
    if (!user || !await canReview(user.id)) throw new HttpError(403, '需要审核员权限。');
    const body = await limitedBody(request.body, 2048);
    let input;
    try {
      input = JSON.parse(body.toString('utf8'));
    } catch {
      throw new HttpError(400, '广场设置无法读取。');
    }
    if (input?.action === 'delete') {
      const id = input.themeId;
      if (typeof id !== 'string') throw new HttpError(400, '主题标识无效。');
      if (communityIdPattern.test(id)) await deleteCommunityTheme(id);
      else await deleteLibraryTheme(id, libraryDescriptor(id));
    } else {
      await updateGalleryDisplay(input?.action, input?.themeId);
    }
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
