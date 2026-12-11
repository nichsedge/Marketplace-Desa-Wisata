import { PagesEnv, errorResponse, handleOptions, jsonResponse } from './_shared';

interface ReviewRow {
  id: string;
  product_id: string;
  data_json: string;
}

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestGet(context: { env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const { results } = await db
      .prepare('SELECT id, product_id, data_json FROM reviews ORDER BY created_ts DESC LIMIT 500')
      .all<ReviewRow>();

    const reviews = [];
    for (const row of results) {
      try {
        reviews.push(JSON.parse(row.data_json));
      } catch {
        // skip malformed json
      }
    }

    return jsonResponse({ reviews });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to fetch reviews', 500);
  }
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const review: any = await context.request.json();
    if (!review?.id || !review?.productId || !review?.comment) {
      return errorResponse('Invalid review payload', 400);
    }

    await db
      .prepare(
        `INSERT OR IGNORE INTO reviews (id, product_id, data_json, created_ts)
         VALUES (?, ?, ?, unixepoch())`
      )
      .bind(String(review.id), String(review.productId), JSON.stringify(review))
      .run();

    return jsonResponse({ ok: true, id: review.id }, 201);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to save review', 500);
  }
}
