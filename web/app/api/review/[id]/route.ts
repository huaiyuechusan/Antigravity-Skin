import { canReview, currentUser } from '../../../../lib/auth.mts';
import { reviewVersion } from '../../../../lib/community.mts';
import { errorResponse, HttpError, limitedBody, requireSameOrigin } from '../../../../lib/http.mts';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const user = await currentUser(request.headers);
    if (!user || !await canReview(user.id)) throw new HttpError(403, '需要审核员权限。');
    let input;
    try {
      input = JSON.parse((await limitedBody(request.body, 8192)).toString('utf8'));
    } catch {
      throw new HttpError(400, '审核表单无法读取。');
    }
    const { id } = await params;
    return Response.json({ status: await reviewVersion(id, user.id, input?.decision, input?.reason) });
  } catch (error) {
    return errorResponse(error);
  }
}
