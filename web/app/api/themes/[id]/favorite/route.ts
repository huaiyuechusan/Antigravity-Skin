import { currentUser } from '../../../../../lib/auth.mts';
import { errorResponse, HttpError, requireSameOrigin } from '../../../../../lib/http.mts';
import { setThemeFavorite } from '../../../../../lib/theme-favorites.mts';

type ThemeParams = { params: Promise<{ id: string }> };

async function changeFavorite(request: Request, { params }: ThemeParams, favorite: boolean) {
  try {
    requireSameOrigin(request);
    const user = await currentUser(request.headers);
    if (!user) throw new HttpError(401, '请先登录再收藏主题。');
    await setThemeFavorite((await params).id, user.id, favorite);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}

export function PUT(request: Request, context: ThemeParams) {
  return changeFavorite(request, context, true);
}

export function DELETE(request: Request, context: ThemeParams) {
  return changeFavorite(request, context, false);
}
