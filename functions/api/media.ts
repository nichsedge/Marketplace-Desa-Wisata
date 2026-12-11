import { PagesEnv, errorResponse } from './_shared';

export async function onRequestGet(context: { request: Request; env: PagesEnv }) {
  const bucket = context.env.MEDIA_BUCKET;
  if (!bucket) return errorResponse('R2 bucket binding (MEDIA_BUCKET) is not configured', 503);

  const url = new URL(context.request.url);
  const key = url.searchParams.get('key');
  if (!key || !key.startsWith('uploads/')) {
    return errorResponse('Invalid media key', 400);
  }

  const obj = await bucket.get(key);
  if (!obj) {
    return errorResponse('Media not found', 404);
  }

  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
