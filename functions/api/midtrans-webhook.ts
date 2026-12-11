import { PagesEnv, errorResponse, handleOptions, jsonResponse } from './_shared';

async function sha512Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-512', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  const serverKey = context.env.MIDTRANS_SERVER_KEY?.trim();

  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);
  if (!serverKey) return errorResponse('MIDTRANS_SERVER_KEY is not configured', 500);

  try {
    const payload: any = await context.request.json();
    const {
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      signature_key: signatureKey,
      transaction_status: transactionStatus,
      fraud_status: fraudStatus,
    } = payload || {};

    if (!orderId || !statusCode || !grossAmount || !signatureKey) {
      return errorResponse('Missing Midtrans webhook signature fields', 400);
    }

    const expectedSig = await sha512Hex(`${orderId}${statusCode}${grossAmount}${serverKey}`);
    if (expectedSig !== String(signatureKey).toLowerCase()) {
      return errorResponse('Invalid Midtrans signature', 403);
    }

    let nextStatus: 'menunggu' | 'diproses' | 'selesai' | 'dibatalkan' = 'menunggu';
    if (transactionStatus === 'settlement' || (transactionStatus === 'capture' && fraudStatus !== 'challenge')) {
      nextStatus = 'selesai';
    } else if (transactionStatus === 'deny' || transactionStatus === 'cancel' || transactionStatus === 'expire') {
      nextStatus = 'dibatalkan';
    } else if (transactionStatus === 'pending') {
      nextStatus = 'menunggu';
    }

    const existing = await db
      .prepare('SELECT id, status, village_id, village_name, total_amount FROM orders WHERE id = ?')
      .bind(String(orderId))
      .first<{
        id: string;
        status: string;
        village_id: string | null;
        village_name: string | null;
        total_amount: number;
      }>();

    if (existing) {
      await db
        .prepare('UPDATE orders SET status = ? WHERE id = ?')
        .bind(nextStatus, String(orderId))
        .run();

      if (nextStatus === 'selesai' && existing.status !== 'selesai') {
        await db
          .prepare(
            `INSERT OR IGNORE INTO analytics_events (
              id, type, village_id, village_name, amount, order_id, timestamp
            ) VALUES (?, 'deal_completed', ?, ?, ?, ?, ?)`
          )
          .bind(
            `ev-deal-${orderId}`,
            existing.village_id,
            existing.village_name,
            existing.total_amount,
            String(orderId),
            new Date().toISOString()
          )
          .run();
      }
    }

    return jsonResponse({ ok: true, orderId, status: nextStatus });
  } catch (err: any) {
    return errorResponse(err?.message || 'Webhook processing failed', 500);
  }
}
