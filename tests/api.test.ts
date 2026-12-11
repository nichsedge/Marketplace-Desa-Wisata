import { describe, expect, it, beforeEach } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { D1Database, PagesEnv, R2Bucket } from '../functions/api/_shared';
import * as authFn from '../functions/api/auth';
import * as productsFn from '../functions/api/products';
import * as villagesFn from '../functions/api/villages';
import * as ordersFn from '../functions/api/orders';
import * as eventsFn from '../functions/api/events';
import * as reviewsFn from '../functions/api/reviews';
import * as uploadFn from '../functions/api/upload';
import * as mediaFn from '../functions/api/media';
import * as webhookFn from '../functions/api/midtrans-webhook';

const MIGRATION_1 = readFileSync(join(process.cwd(), 'migrations/0001_init.sql'), 'utf-8');
const MIGRATION_2 = readFileSync(join(process.cwd(), 'migrations/0002_catalog_and_auth.sql'), 'utf-8');

function createMockD1(): D1Database {
  const sqlite = new Database(':memory:');
  sqlite.exec(MIGRATION_1);
  sqlite.exec(MIGRATION_2);

  return {
    prepare(query: string) {
      let boundValues: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          boundValues = values;
          return stmt;
        },
        async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
          const row = sqlite.query(query).get(...(boundValues as any[])) as Record<string, unknown> | null;
          if (!row) return null;
          if (colName) return (row[colName] as T) ?? null;
          return row as T;
        },
        async run() {
          sqlite.query(query).run(...(boundValues as any[]));
          return { success: true };
        },
        async all<T = Record<string, unknown>>() {
          const results = sqlite.query(query).all(...(boundValues as any[])) as T[];
          return { success: true, results };
        },
      };
      return stmt;
    },
  };
}

function createMockR2(): R2Bucket {
  const store = new Map<string, { data: ArrayBuffer; contentType?: string }>();
  return {
    async put(key: string, value: ArrayBuffer | ReadableStream | string, options?: { httpMetadata?: { contentType?: string } }) {
      const buf: ArrayBuffer =
        value instanceof ArrayBuffer
          ? value
          : typeof value === 'string'
            ? (new TextEncoder().encode(value).buffer as ArrayBuffer)
            : await new Response(value).arrayBuffer();
      store.set(key, { data: buf, contentType: options?.httpMetadata?.contentType });
    },
    async get(key: string) {
      const item = store.get(key);
      if (!item) return null;
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(item.data));
            controller.close();
          },
        }),
        httpMetadata: { contentType: item.contentType },
        size: item.data.byteLength,
      };
    },
  };
}

async function sha512Hex(input: string): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function loginAs(env: PagesEnv, usernameOrEmail: string, password: string): Promise<string> {
  const req = new Request('https://sabalembang.pages.dev/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernameOrEmail, password }),
  });
  const res = await authFn.onRequestPost({ request: req, env });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('Set-Cookie') || '';
  const cookiePair = setCookie.split(';')[0];
  expect(cookiePair.startsWith('saba_session=')).toBe(true);
  return cookiePair;
}

describe('Cloudflare Pages Functions API & Security Integration', () => {
  let env: PagesEnv;

  beforeEach(() => {
    env = {
      DB: createMockD1(),
      MEDIA_BUCKET: createMockR2(),
      AUTH_SECRET: 'test-auth-secret-key-2026',
      MIDTRANS_SERVER_KEY: 'SB-Mid-server-test-key',
    };
  });

  describe('Auth & Session Integrity (/api/auth)', () => {
    it('returns null user when unauthenticated', async () => {
      const req = new Request('https://sabalembang.pages.dev/api/auth');
      const res = await authFn.onRequestGet({ request: req, env });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.user).toBeNull();
    });

    it('authenticates pic.suntenjaya, sets HttpOnly cookie, and verifies session', async () => {
      const cookie = await loginAs(env, 'pic.suntenjaya', 'suntenjaya123');
      const getReq = new Request('https://sabalembang.pages.dev/api/auth', {
        headers: { Cookie: cookie },
      });
      const getRes = await authFn.onRequestGet({ request: getReq, env });
      const data = await getRes.json();
      expect(data.user).not.toBeNull();
      expect(data.user.picVillageId).toBe('des-01');
    });

    it('rejects disabled villages (cibodas, cikahuripan) and wrong passwords', async () => {
      for (const [user, pass] of [
        ['pic.cibodas', 'cibodas123'],
        ['pic.cikahuripan', 'cikahuripan123'],
        ['pic.suntenjaya', 'wrongpass'],
      ]) {
        const req = new Request('https://sabalembang.pages.dev/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usernameOrEmail: user, password: pass }),
        });
        const res = await authFn.onRequestPost({ request: req, env });
        expect(res.status).toBe(401);
      }
    });

    it('rejects tampered session cookies', async () => {
      const cookie = await loginAs(env, 'pic.suntenjaya', 'suntenjaya123');
      const tampered = cookie.slice(0, -4) + 'AAAA';
      const req = new Request('https://sabalembang.pages.dev/api/orders', {
        headers: { Cookie: tampered },
      });
      const res = await ordersFn.onRequestGet({ request: req, env });
      expect(res.status).toBe(401);
    });
  });

  describe('RBAC & Cross-Village Isolation', () => {
    it('blocks unauthenticated access to protected endpoints', async () => {
      const ordersRes = await ordersFn.onRequestGet({
        request: new Request('https://sabalembang.pages.dev/api/orders'),
        env,
      });
      expect(ordersRes.status).toBe(401);

      const eventsRes = await eventsFn.onRequestGet({
        request: new Request('https://sabalembang.pages.dev/api/events'),
        env,
      });
      expect(eventsRes.status).toBe(401);

      const prodRes = await productsFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'p-1', villageId: 'des-01', title: 'Test' }),
        }),
        env,
      });
      expect(prodRes.status).toBe(401);

      const villageRes = await villagesFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/villages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'des-01', name: 'Suntenjaya' }),
        }),
        env,
      });
      expect(villageRes.status).toBe(401);
    });

    it('prevents village PIC from mutating or reading another village data', async () => {
      const suntenCookie = await loginAs(env, 'pic.suntenjaya', 'suntenjaya123');

      // Allowed: create product for des-01
      const okProd = await productsFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: suntenCookie },
          body: JSON.stringify({ id: 'prod-s1', villageId: 'des-01', title: 'Kopi Suntenjaya' }),
        }),
        env,
      });
      expect(okProd.status).toBe(201);

      // Forbidden: create product for des-03 (Cikole)
      const forbiddenProd = await productsFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: suntenCookie },
          body: JSON.stringify({ id: 'prod-c1', villageId: 'des-03', title: 'Camp Cikole' }),
        }),
        env,
      });
      expect(forbiddenProd.status).toBe(403);

      // Create orders in des-01 and des-03
      for (const [id, vId] of [
        ['ord-s1', 'des-01'],
        ['ord-c1', 'des-03'],
      ]) {
        const res = await ordersFn.onRequestPost({
          request: new Request('https://sabalembang.pages.dev/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id,
              customerName: 'Budi',
              items: [{ id: 'p1', title: 'Item', price: 10000, quantity: 1 }],
              totalAmount: 10000,
              villageId: vId,
            }),
          }),
          env,
        });
        expect(res.status).toBe(201);
      }

      // Suntenjaya PIC requesting ?villageId=all still only gets des-01
      const listRes = await ordersFn.onRequestGet({
        request: new Request('https://sabalembang.pages.dev/api/orders?villageId=all', {
          headers: { Cookie: suntenCookie },
        }),
        env,
      });
      expect(listRes.status).toBe(200);
      const listData = await listRes.json();
      expect(listData.orders).toHaveLength(1);
      expect(listData.orders[0].id).toBe('ord-s1');

      // Suntenjaya PIC cannot PATCH ord-c1
      const patchForbidden = await ordersFn.onRequestPatch({
        request: new Request('https://sabalembang.pages.dev/api/orders', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: suntenCookie },
          body: JSON.stringify({ id: 'ord-c1', status: 'selesai' }),
        }),
        env,
      });
      expect(patchForbidden.status).toBe(403);

      // Super admin (admin.lembang) sees all orders
      const adminCookie = await loginAs(env, 'admin.lembang', 'lembang2026');
      const adminListRes = await ordersFn.onRequestGet({
        request: new Request('https://sabalembang.pages.dev/api/orders', {
          headers: { Cookie: adminCookie },
        }),
        env,
      });
      const adminListData = await adminListRes.json();
      expect(adminListData.orders).toHaveLength(2);
    });
  });

  describe('Orders, Reviews & Midtrans Webhook', () => {
    it('forces new public orders to menunggu even if client sends selesai', async () => {
      const createRes = await ordersFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'ord-spoof',
            customerName: 'Tester',
            items: [{ id: 'p1', title: 'Kopi', price: 50000, quantity: 1 }],
            totalAmount: 50000,
            status: 'selesai',
            villageId: 'des-01',
          }),
        }),
        env,
      });
      expect(createRes.status).toBe(201);

      const adminCookie = await loginAs(env, 'admin.lembang', 'lembang2026');
      const getRes = await ordersFn.onRequestGet({
        request: new Request('https://sabalembang.pages.dev/api/orders', {
          headers: { Cookie: adminCookie },
        }),
        env,
      });
      const data = await getRes.json();
      expect(data.orders[0].status).toBe('menunggu');
    });

    it('validates Midtrans webhook signature and settles order + logs analytics', async () => {
      await ordersFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'SABA-ORD-100',
            customerName: 'Siti',
            items: [{ id: 'p1', title: 'Kopi', price: 75000, quantity: 1 }],
            totalAmount: 75000,
            villageId: 'des-01',
            villageName: 'Desa Wisata Suntenjaya',
          }),
        }),
        env,
      });

      // Invalid signature -> 403
      const badHook = await webhookFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/midtrans-webhook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: 'SABA-ORD-100',
            status_code: '200',
            gross_amount: '75000.00',
            signature_key: 'bad-sig',
            transaction_status: 'settlement',
          }),
        }),
        env,
      });
      expect(badHook.status).toBe(403);

      // Valid signature -> 200 & order becomes selesai
      const validSig = await sha512Hex(`SABA-ORD-10020075000.00${env.MIDTRANS_SERVER_KEY}`);
      const okHook = await webhookFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/midtrans-webhook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: 'SABA-ORD-100',
            status_code: '200',
            gross_amount: '75000.00',
            signature_key: validSig,
            transaction_status: 'settlement',
          }),
        }),
        env,
      });
      expect(okHook.status).toBe(200);
      const hookData = await okHook.json();
      expect(hookData.status).toBe('selesai');

      const adminCookie = await loginAs(env, 'admin.lembang', 'lembang2026');
      const evRes = await eventsFn.onRequestGet({
        request: new Request('https://sabalembang.pages.dev/api/events', {
          headers: { Cookie: adminCookie },
        }),
        env,
      });
      const evData = await evRes.json();
      expect(evData.events.some((e: any) => e.type === 'deal_completed' && e.orderId === 'SABA-ORD-100')).toBe(true);
    });

    it('persists and returns reviews', async () => {
      const postRes = await reviewsFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'rev-1',
            productId: 'prod-1',
            userName: 'Andi',
            rating: 5,
            comment: 'Kopi mantap!',
            date: '2026-12-11',
          }),
        }),
        env,
      });
      expect(postRes.status).toBe(201);

      const getRes = await reviewsFn.onRequestGet({ env });
      const data = await getRes.json();
      expect(data.reviews).toHaveLength(1);
      expect(data.reviews[0].comment).toBe('Kopi mantap!');
    });
  });

  describe('R2 Media Upload & Serving (/api/upload & /api/media)', () => {
    it('uploads valid image to R2 and serves it back', async () => {
      const cookie = await loginAs(env, 'pic.suntenjaya', 'suntenjaya123');
      const formData = new FormData();
      formData.append('file', new File([new Uint8Array([137, 80, 78, 71])], 'test.png', { type: 'image/png' }));

      const upRes = await uploadFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/upload', {
          method: 'POST',
          headers: { Cookie: cookie },
          body: formData,
        }),
        env,
      });
      expect(upRes.status).toBe(201);
      const upData = await upRes.json();
      expect(upData.url).toContain('/api/media?key=');

      const mediaRes = await mediaFn.onRequestGet({
        request: new Request(`https://sabalembang.pages.dev${upData.url}`),
        env,
      });
      expect(mediaRes.status).toBe(200);
      expect(mediaRes.headers.get('Content-Type')).toBe('image/png');
    });

    it('rejects unsupported file types', async () => {
      const cookie = await loginAs(env, 'pic.suntenjaya', 'suntenjaya123');
      const formData = new FormData();
      formData.append('file', new File(['<html></html>'], 'bad.html', { type: 'text/html' }));

      const upRes = await uploadFn.onRequestPost({
        request: new Request('https://sabalembang.pages.dev/api/upload', {
          method: 'POST',
          headers: { Cookie: cookie },
          body: formData,
        }),
        env,
      });
      expect(upRes.status).toBe(400);
    });
  });
});
