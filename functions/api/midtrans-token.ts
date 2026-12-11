// functions/api/midtrans-token.ts
// Cloudflare Pages Functions - Zero-config migration fallback for Midtrans Snap Token

import { CORS_HEADERS, PagesEnv, errorResponse, handleOptions, jsonResponse } from './_shared';

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  try {
    const body: any = await context.request.json();
    const { orderId, grossAmount, customerDetails, items } = body || {};

    if (!orderId || !grossAmount) {
      return errorResponse('Missing orderId or grossAmount', 400);
    }

    const serverKey = context.env.MIDTRANS_SERVER_KEY?.trim();
    if (!serverKey) {
      return errorResponse('MIDTRANS_SERVER_KEY is not configured on Cloudflare Pages', 500);
    }

    const isProd = context.env.VITE_MIDTRANS_IS_PRODUCTION === 'true' && !serverKey.startsWith('SB-');

    const snapUrl = isProd
      ? 'https://app.midtrans.com/snap/v1/transactions'
      : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

    const authHeader = `Basic ${btoa(`${serverKey}:`)}`;

    let itemDetails: any[] | undefined = undefined;
    if (Array.isArray(items) && items.length > 0) {
      const formatted = items.map((it, idx) => ({
        id: String(it.id || `item-${idx + 1}`).substring(0, 50),
        price: Math.round(Number(it.price) || 0),
        quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
        name: String(it.name || 'Produk Desa').substring(0, 50),
      }));

      const sum = formatted.reduce((acc, it) => acc + it.price * it.quantity, 0);
      const diff = Math.round(grossAmount) - sum;

      if (diff !== 0 && formatted.length > 0) {
        if (formatted[0].quantity === 1) {
          formatted[0].price += diff;
        } else {
          formatted.push({
            id: 'adj-01',
            price: diff,
            quantity: 1,
            name: 'Penyesuaian Biaya',
          });
        }
      }
      itemDetails = formatted;
    }

    const midtransPayload: Record<string, any> = {
      transaction_details: {
        order_id: String(orderId),
        gross_amount: Math.round(grossAmount),
      },
      customer_details: {
        first_name: customerDetails?.name || 'Wisatawan Saba Lembang',
        email: customerDetails?.email || 'wisatawan@sabalembang.id',
        phone: customerDetails?.phone || '08123456789',
      },
      credit_card: {
        secure: true,
      },
    };

    if (itemDetails && itemDetails.length > 0) {
      midtransPayload.item_details = itemDetails;
    }

    const midtransRes = await fetch(snapUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify(midtransPayload),
    });

    const data = await midtransRes.json();

    if (!midtransRes.ok) {
      return jsonResponse({ error: 'Midtrans gateway error', details: data }, midtransRes.status);
    }

    return jsonResponse({ token: data.token, redirect_url: data.redirect_url }, 200);
  } catch (err: any) {
    return jsonResponse({ error: 'Failed to create token', message: err?.message }, 500);
  }
}
