import { getAuth } from '../../../../lib/auth.mts';

async function handle(request: Request) {
  const auth = getAuth();
  if (!auth) return Response.json({ error: '社区登录尚未配置。' }, { status: 503 });
  return auth.handler(request);
}

export { handle as GET, handle as POST };
