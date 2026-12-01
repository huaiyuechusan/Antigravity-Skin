import { maxThemePackageBytes } from '../../../../desktop/src/theme-package.mts';
import { currentUser } from '../../../lib/auth.mts';
import { submitTheme } from '../../../lib/community.mts';
import { errorResponse, HttpError, limitedBody, requireSameOrigin } from '../../../lib/http.mts';

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await currentUser(request.headers);
    if (!user) throw new HttpError(401, '请先登录 GitHub。');
    const contentType = request.headers.get('content-type');
    if (!contentType?.startsWith('multipart/form-data;')) throw new HttpError(415, '请上传主题 ZIP。');
    const body = await limitedBody(request.body, maxThemePackageBytes + 16_384);
    let form;
    try {
      form = await new Response(new Uint8Array(body), { headers: { 'content-type': contentType } }).formData();
    } catch {
      throw new HttpError(400, '投稿表单无法读取。');
    }
    return Response.json(await submitTheme(user.id, form), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
