// Shared D1, R2, Auth, and HTTP helpers for Cloudflare Pages Functions

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = unknown>(): Promise<{ success: boolean; results?: T[]; meta?: Record<string, unknown> }>;
  all<T = Record<string, unknown>>(): Promise<{ success: boolean; results: T[]; meta?: Record<string, unknown> }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface R2ObjectBody {
  body: ReadableStream;
  httpMetadata?: { contentType?: string };
  size: number;
}

export interface R2Bucket {
  put(key: string, value: ArrayBuffer | ReadableStream | string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
}

export interface PagesEnv {
  DB?: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  MIDTRANS_SERVER_KEY?: string;
  VITE_MIDTRANS_IS_PRODUCTION?: string;
  AUTH_SECRET?: string;
}

export interface SessionUser {
  id: string;
  name: string;
  username: string;
  email: string;
  role: 'penjual';
  phone: string;
  avatar: string;
  villageName: string;
  sellerName: string;
  picVillageId: string;
  picVillageName: string;
  picRoleTitle: string;
  exp: number;
}

export const SESSION_COOKIE_NAME = 'saba_session';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS, ...extraHeaders },
  });
}

export function errorResponse(message: string, status = 500): Response {
  return jsonResponse({ error: message }, status);
}

export function handleOptions(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

const getSigningSecret = (env: PagesEnv): string | null => {
  return env.AUTH_SECRET?.trim() || env.MIDTRANS_SERVER_KEY?.trim() || null;
};

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (str: string): Uint8Array => {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

async function signPayload(payloadB64: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return toBase64Url(new Uint8Array(sig));
}

export async function createSessionToken(user: Omit<SessionUser, 'exp'>, env: PagesEnv): Promise<string> {
  const secret = getSigningSecret(env);
  if (!secret) {
    throw new Error('AUTH_SECRET or MIDTRANS_SERVER_KEY must be configured to sign sessions');
  }
  const session: SessionUser = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7, // 7 days
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(session)));
  const sigB64 = await signPayload(payloadB64, secret);
  return `${payloadB64}.${sigB64}`;
}

export async function verifySession(request: Request, env: PagesEnv): Promise<SessionUser | null> {
  const secret = getSigningSecret(env);
  if (!secret) return null;

  const cookieHeader = request.headers.get('Cookie') || '';
  const match = cookieHeader
    .split(';')
    .map(c => c.trim())
    .find(c => c.startsWith(`${SESSION_COOKIE_NAME}=`));

  if (!match) return null;
  const token = match.slice(SESSION_COOKIE_NAME.length + 1);
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  const expectedSig = await signPayload(payloadB64, secret);
  if (sigB64 !== expectedSig) return null;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as SessionUser;
    if (!parsed?.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function requireAdmin(
  request: Request,
  env: PagesEnv,
  targetVillageId?: string
): Promise<{ user: SessionUser } | { error: Response }> {
  const user = await verifySession(request, env);
  if (!user) {
    return { error: errorResponse('Unauthorized: Admin session required', 401) };
  }
  if (targetVillageId && user.picVillageId !== 'all' && user.picVillageId !== targetVillageId) {
    return { error: errorResponse('Forbidden: Village scope mismatch', 403) };
  }
  return { user };
}
