/**
 * Seed D1 (sabalembang-db) with INITIAL_VILLAGES, INITIAL_PRODUCTS, and INITIAL_REVIEWS
 * so D1 acts as the single source of truth.
 *
 * Usage:
 *   bun run scripts/seed_d1.ts --local
 *   bun run scripts/seed_d1.ts --remote
 */
import { writeFileSync, unlinkSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { INITIAL_PRODUCTS, INITIAL_VILLAGES, INITIAL_REVIEWS } from '../src/data/mockData';

const targetFlag = process.argv.includes('--remote') ? '--remote' : '--local';
const sqlEscape = (val: string) => val.replace(/'/g, "''");

const statements: string[] = [];

for (const v of INITIAL_VILLAGES) {
  statements.push(
    `INSERT INTO villages (id, data_json, updated_ts) VALUES ('${sqlEscape(v.id)}', '${sqlEscape(JSON.stringify(v))}', unixepoch()) ` +
    `ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_ts = unixepoch();`
  );
}

for (const p of INITIAL_PRODUCTS) {
  statements.push(
    `INSERT INTO products (id, village_id, data_json, is_deleted, updated_ts) VALUES ('${sqlEscape(p.id)}', '${sqlEscape(p.villageId)}', '${sqlEscape(JSON.stringify(p))}', 0, unixepoch()) ` +
    `ON CONFLICT(id) DO UPDATE SET village_id = excluded.village_id, data_json = excluded.data_json, is_deleted = 0, updated_ts = unixepoch();`
  );
}

for (const r of INITIAL_REVIEWS) {
  statements.push(
    `INSERT OR IGNORE INTO reviews (id, product_id, data_json, created_ts) VALUES ('${sqlEscape(r.id)}', '${sqlEscape(r.productId)}', '${sqlEscape(JSON.stringify(r))}', unixepoch());`
  );
}

const tmpSqlPath = '/tmp/sabalembang_seed.sql';
writeFileSync(tmpSqlPath, statements.join('\n'), 'utf8');

try {
  console.log(`Seeding ${INITIAL_VILLAGES.length} villages, ${INITIAL_PRODUCTS.length} products, and ${INITIAL_REVIEWS.length} reviews to D1 (${targetFlag})...`);
  execSync(`WRANGLER_HIDE_BANNER=true bunx wrangler d1 execute sabalembang-db ${targetFlag} --yes --file=${tmpSqlPath}`, {
    stdio: 'inherit',
  });
  console.log(`Done seeding D1 (${targetFlag}).`);
} finally {
  try {
    unlinkSync(tmpSqlPath);
  } catch {
    // ignore cleanup error
  }
}
