import { errorResponse, HttpError } from '../../../../../lib/http.mts';
import { themeDownloadDescriptor } from '../../../../../lib/theme-downloads.mts';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const item = await themeDownloadDescriptor((await params).id, request.method === 'GET');
    if (!item) throw new HttpError(404, '此版本尚未发布或已下架。');
    return Response.json(item, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
