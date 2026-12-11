import { PagesEnv, errorResponse, handleOptions, jsonResponse, requireAdmin } from './_shared';

interface ProductRow {
  id: string;
  village_id: string;
  data_json: string;
  is_deleted: number;
}

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestGet(context: { env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const { results } = await db
      .prepare('SELECT id, village_id, data_json, is_deleted FROM products WHERE is_deleted = 0 ORDER BY updated_ts DESC')
      .all<ProductRow>();

    const products = [];
    for (const row of results) {
      try {
        products.push(JSON.parse(row.data_json));
      } catch {
        // skip malformed json
      }
    }

    return jsonResponse({ products });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to fetch products', 500);
  }
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const product: any = await context.request.json();
    if (!product?.id || !product?.villageId || !product?.title) {
      return errorResponse('Invalid product payload', 400);
    }

    const auth = await requireAdmin(context.request, context.env, String(product.villageId));
    if ('error' in auth) return auth.error;

    await db
      .prepare(
        `INSERT INTO products (id, village_id, data_json, is_deleted, updated_ts)
         VALUES (?, ?, ?, 0, unixepoch())
         ON CONFLICT(id) DO UPDATE SET
           village_id = excluded.village_id,
           data_json = excluded.data_json,
           is_deleted = 0,
           updated_ts = unixepoch()`
      )
      .bind(String(product.id), String(product.villageId), JSON.stringify(product))
      .run();

    return jsonResponse({ ok: true, id: product.id }, 201);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to save product', 500);
  }
}

export async function onRequestDelete(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const url = new URL(context.request.url);
    const id = url.searchParams.get('id');
    const requestedVillageId = url.searchParams.get('villageId') || undefined;
    if (!id) return errorResponse('Missing product id', 400);

    const existing = await db
      .prepare('SELECT village_id FROM products WHERE id = ?')
      .bind(String(id))
      .first<{ village_id: string }>();

    const targetVillageId = existing?.village_id || requestedVillageId;
    const auth = await requireAdmin(context.request, context.env, targetVillageId);
    if ('error' in auth) return auth.error;

    if (!targetVillageId && auth.user.picVillageId !== 'all') {
      return errorResponse('Missing villageId for product deletion', 400);
    }

    await db
      .prepare('DELETE FROM products WHERE id = ?')
      .bind(String(id))
      .run();

    return jsonResponse({ ok: true, id });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to delete product', 500);
  }
}
