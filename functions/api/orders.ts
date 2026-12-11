import { PagesEnv, errorResponse, handleOptions, jsonResponse, requireAdmin } from './_shared';

interface OrderRow {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  items_json: string;
  total_amount: number;
  payment_method: string;
  status: string;
  created_at: string;
  notes: string | null;
  village_id: string | null;
  village_name: string | null;
  source: string | null;
  midtrans_token: string | null;
  midtrans_redirect_url: string | null;
  midtrans_pdf_url: string | null;
}

const mapRowToOrder = (row: OrderRow) => {
  let items = [];
  try {
    items = JSON.parse(row.items_json);
  } catch {
    items = [];
  }
  return {
    id: row.id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    items,
    totalAmount: row.total_amount,
    paymentMethod: row.payment_method,
    status: row.status,
    createdAt: row.created_at,
    notes: row.notes || undefined,
    villageId: row.village_id || undefined,
    villageName: row.village_name || undefined,
    source: row.source || undefined,
    midtransToken: row.midtrans_token || undefined,
    midtransRedirectUrl: row.midtrans_redirect_url || undefined,
    midtransPdfUrl: row.midtrans_pdf_url || undefined,
  };
};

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

    const stmt = scopedVillageId && scopedVillageId !== 'all'
      ? db.prepare('SELECT * FROM orders WHERE village_id = ? ORDER BY created_ts DESC LIMIT 500').bind(scopedVillageId)
      : db.prepare('SELECT * FROM orders ORDER BY created_ts DESC LIMIT 500');

    const { results } = await stmt.all<OrderRow>();
    return jsonResponse({ orders: results.map(mapRowToOrder) });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to fetch orders', 500);
  }
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const order: any = await context.request.json();
    if (!order?.id || !order?.customerName || !Array.isArray(order?.items)) {
      return errorResponse('Invalid order payload', 400);
    }

    await db
      .prepare(
        `INSERT INTO orders (
          id, customer_name, customer_email, customer_phone, items_json,
          total_amount, payment_method, status, created_at, notes,
          village_id, village_name, source, midtrans_token,
          midtrans_redirect_url, midtrans_pdf_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          midtrans_token = COALESCE(excluded.midtrans_token, orders.midtrans_token),
          midtrans_redirect_url = COALESCE(excluded.midtrans_redirect_url, orders.midtrans_redirect_url),
          midtrans_pdf_url = COALESCE(excluded.midtrans_pdf_url, orders.midtrans_pdf_url)`
      )
      .bind(
        String(order.id),
        String(order.customerName),
        String(order.customerEmail || ''),
        String(order.customerPhone || ''),
        JSON.stringify(order.items),
        Math.round(Number(order.totalAmount) || 0),
        String(order.paymentMethod || 'WhatsApp Fast Checkout'),
        'menunggu',
        String(order.createdAt || new Date().toISOString()),
        order.notes ? String(order.notes) : null,
        order.villageId ? String(order.villageId) : null,
        order.villageName ? String(order.villageName) : null,
        order.source ? String(order.source) : 'cart_checkout',
        order.midtransToken ? String(order.midtransToken) : null,
        order.midtransRedirectUrl ? String(order.midtransRedirectUrl) : null,
        order.midtransPdfUrl ? String(order.midtransPdfUrl) : null
      )
      .run();

    return jsonResponse({ ok: true, id: order.id }, 201);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to save order', 500);
  }
}

export async function onRequestPatch(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const body: any = await context.request.json();
    const { id, status } = body || {};
    if (!id || !status) {
      return errorResponse('Missing order id or status', 400);
    }

    const allowedStatuses = new Set(['menunggu', 'diproses', 'selesai', 'dibatalkan']);
    if (!allowedStatuses.has(status)) {
      return errorResponse('Invalid order status', 400);
    }

    const existing = await db
      .prepare('SELECT id, village_id FROM orders WHERE id = ?')
      .bind(String(id))
      .first<{ id: string; village_id: string | null }>();

    if (!existing) {
      return errorResponse('Order not found', 404);
    }

    const auth = await requireAdmin(context.request, context.env, existing.village_id || undefined);
    if ('error' in auth) return auth.error;

    if (!existing.village_id && auth.user.picVillageId !== 'all') {
      return errorResponse('Forbidden: Village scope mismatch', 403);
    }

    await db
      .prepare('UPDATE orders SET status = ? WHERE id = ?')
      .bind(String(status), String(id))
      .run();

    return jsonResponse({ ok: true, id, status });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to update order status', 500);
  }
}
