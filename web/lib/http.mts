export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    if (error.status >= 500) {
      console.error(`Theme community request failed (HTTP ${error.status}):`, error.message);
    }
    // Cloudflare replaces origin 502/504 response bodies with its own HTML error page.
    const status = error.status === 502 || error.status === 504 ? 503 : error.status;
    return Response.json({ error: error.message }, { status });
  }
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? ` [${error.code}]` : '';
  const detail = error instanceof Error ? `${error.name}${code}: ${error.message.slice(0, 300)}` : 'Unknown error';
  console.error('Theme community request failed:', detail);
  return Response.json({ error: '服务暂时无法处理此请求，请稍后重试。' }, { status: 500 });
}

export function requireSameOrigin(request: Request): void {
  if (!process.env.SITE_URL || request.headers.get('origin') !== new URL(process.env.SITE_URL).origin) {
    throw new HttpError(403, '请从本站页面提交操作。');
  }
}

export async function limitedBody(body: ReadableStream<Uint8Array> | null, limit: number): Promise<Buffer> {
  if (!body) throw new HttpError(400, '请求缺少文件。');
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let count = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, count);
      count += value.byteLength;
      if (count > limit) throw new HttpError(413, '请求超出文件大小限制。');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
