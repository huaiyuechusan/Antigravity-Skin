import { canReview, currentUser } from '../../../../../lib/auth.mts';
import { pendingPreview } from '../../../../../lib/community.mts';
import { errorResponse, HttpError } from '../../../../../lib/http.mts';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser(request.headers);
    if (!user || !await canReview(user.id)) throw new HttpError(403, '需要审核员权限。');
    const image = await pendingPreview((await params).id);
    return new Response(new Uint8Array(image), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
