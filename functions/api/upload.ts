import { PagesEnv, errorResponse, handleOptions, jsonResponse, requireAdmin } from './_shared';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  const bucket = context.env.MEDIA_BUCKET;
  if (!bucket) return errorResponse('R2 bucket binding (MEDIA_BUCKET) is not configured', 503);

  const auth = await requireAdmin(context.request, context.env);
  if ('error' in auth) return auth.error;

  try {
    const formData = await context.request.formData();
    const file = formData.get('file');

    if (!file || typeof file === 'string') {
      return errorResponse('Missing image file in form-data ("file")', 400);
    }

    const contentType = file.type || 'image/jpeg';
    if (!ALLOWED_TYPES.has(contentType)) {
      return errorResponse('Unsupported image type. Allowed: JPEG, PNG, WebP, GIF.', 400);
    }

    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_BYTES) {
      return errorResponse('File too large (max 5 MB).', 400);
    }

    const ext = EXT_BY_TYPE[contentType] || 'jpg';
    const villageSlug = auth.user.picVillageId || 'all';
    const key = `uploads/${villageSlug}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

    await bucket.put(key, arrayBuffer, {
      httpMetadata: { contentType },
    });

    return jsonResponse({ ok: true, key, url: `/api/media?key=${encodeURIComponent(key)}` }, 201);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to upload image', 500);
  }
}
