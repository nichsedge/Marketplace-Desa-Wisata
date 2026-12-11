-- Saba Lembang D1 Schema (Orders & Visitor Funnel Analytics)

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  items_json TEXT NOT NULL,
  total_amount INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'menunggu',
  created_at TEXT NOT NULL,
  notes TEXT,
  village_id TEXT,
  village_name TEXT,
  source TEXT,
  midtrans_token TEXT,
  midtrans_redirect_url TEXT,
  midtrans_pdf_url TEXT,
  created_ts INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_orders_village_id ON orders (village_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_created_ts ON orders (created_ts DESC);

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  product_id TEXT,
  product_title TEXT,
  village_id TEXT,
  village_name TEXT,
  query TEXT,
  amount INTEGER,
  order_id TEXT,
  timestamp TEXT NOT NULL,
  created_ts INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_events_village_id ON analytics_events (village_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON analytics_events (type);
CREATE INDEX IF NOT EXISTS idx_events_created_ts ON analytics_events (created_ts DESC);
