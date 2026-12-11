-- Saba Lembang D1 Schema v2: Catalog Overrides, Village Profiles & Reviews

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  village_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  updated_ts INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_products_village_id ON products (village_id);
CREATE INDEX IF NOT EXISTS idx_products_deleted ON products (is_deleted);

CREATE TABLE IF NOT EXISTS villages (
  id TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_ts INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_ts INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_reviews_product_id ON reviews (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_created_ts ON reviews (created_ts DESC);
