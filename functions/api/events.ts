import { PagesEnv, errorResponse, handleOptions, jsonResponse, requireAdmin } from './_shared';

interface EventRow {
  id: string;
  type: string;
  product_id: string | null;
  product_title: string | null;
  village_id: string | null;
  village_name: string | null;
  query: string | null;
  amount: number | null;
  order_id: string | null;
  timestamp: string;
}

const mapRowToEvent = (row: EventRow) => ({
  id: row.id,
  type: row.type,
  productId: row.product_id || undefined,
  productTitle: row.product_title || undefined,
  villageId: row.village_id || undefined,
  villageName: row.village_name || undefined,
  query: row.query || undefined,
  amount: row.amount ?? undefined,
  orderId: row.order_id || undefined,
  timestamp: row.timestamp,
});

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestGet(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  const auth = await requireAdmin(context.request, context.env);
  if ('error' in auth) return auth.error;

  try {
    const url = new URL(context.request.url);
    const requestedVillageId = url.searchParams.get('villageId');
    const scopedVillageId =
      auth.user.picVillageId === 'all' ? requestedVillageId : auth.user.picVillageId;
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 500));

    const stmt = scopedVillageId && scopedVillageId !== 'all'
      ? db
          .prepare(
            "SELECT * FROM analytics_events WHERE type = 'search' OR village_id = ? ORDER BY created_ts DESC LIMIT ?"
          )
          .bind(scopedVillageId, limit)
      : db.prepare('SELECT * FROM analytics_events ORDER BY created_ts DESC LIMIT ?').bind(limit);

    const { results } = await stmt.all<EventRow>();
    return jsonResponse({ events: results.map(mapRowToEvent) });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to fetch analytics events', 500);
  }
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const ev: any = await context.request.json();
    const allowedTypes = new Set(['product_tap', 'search', 'wa_chat', 'deal_completed']);
    if (!ev?.id || !allowedTypes.has(ev?.type)) {
      return errorResponse('Invalid analytics event payload', 400);
    }

    await db
      .prepare(
        `INSERT OR IGNORE INTO analytics_events (
          id, type, product_id, product_title, village_id,
          village_name, query, amount, order_id, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        String(ev.id),
        String(ev.type),
        ev.productId ? String(ev.productId) : null,
        ev.productTitle ? String(ev.productTitle) : null,
        ev.villageId ? String(ev.villageId) : null,
        ev.villageName ? String(ev.villageName) : null,
        ev.query ? String(ev.query) : null,
        typeof ev.amount === 'number' ? Math.round(ev.amount) : null,
        ev.orderId ? String(ev.orderId) : null,
        String(ev.timestamp || new Date().toISOString())
      )
      .run();

    return jsonResponse({ ok: true, id: ev.id }, 201);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to save analytics event', 500);
  }
}
