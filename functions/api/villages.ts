import { PagesEnv, errorResponse, handleOptions, jsonResponse, requireAdmin } from './_shared';

interface VillageRow {
  id: string;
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
      .prepare('SELECT id, data_json FROM villages ORDER BY updated_ts DESC')
      .all<VillageRow>();

    const villages = [];
    for (const row of results) {
      try {
        villages.push(JSON.parse(row.data_json));
      } catch {
        // skip malformed json
      }
    }

    return jsonResponse({ villages });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to fetch villages', 500);
  }
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  const db = context.env.DB;
  if (!db) return errorResponse('D1 database binding (DB) is not configured', 503);

  try {
    const village: any = await context.request.json();
    if (!village?.id || !village?.name) {
      return errorResponse('Invalid village payload', 400);
    }

    const auth = await requireAdmin(context.request, context.env, String(village.id));
    if ('error' in auth) return auth.error;

    await db
      .prepare(
        `INSERT INTO villages (id, data_json, updated_ts)
         VALUES (?, ?, unixepoch())
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json,
           updated_ts = unixepoch()`
      )
      .bind(String(village.id), JSON.stringify(village))
      .run();

    return jsonResponse({ ok: true, id: village.id }, 200);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to save village', 500);
  }
}
