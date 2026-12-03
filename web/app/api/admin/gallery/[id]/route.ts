import { maxThemePackageBytes } from '../../../../../../desktop/src/theme-package.mts';
import { canReview, currentUser } from '../../../../../lib/auth.mts';
import { saveGalleryThemeEdit } from '../../../../../lib/gallery-theme-editor.mts';
import { errorResponse, HttpError, limitedBody, requireSameOrigin } from '../../../../../lib/http.mts';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const user = await currentUser(request.headers);
    if (!user || !await canReview(user.id)) throw new HttpError(403, '需要审核员权限。');
    const contentType = request.headers.get('content-type');
    if (!contentType?.startsWith('multipart/form-data;')) throw new HttpError(415, '请从主题编辑页提交设置。');
    const body = await limitedBody(request.body, maxThemePackageBytes + 16_384);
    let form: FormData;
    try {
      form = await new Response(new Uint8Array(body), { headers: { 'content-type': contentType } }).formData();
    } catch {
      throw new HttpError(400, '主题设置无法读取。');
    }
    return Response.json(await saveGalleryThemeEdit((await params).id, form));
  } catch (error) {
    return errorResponse(error);
  }
}
