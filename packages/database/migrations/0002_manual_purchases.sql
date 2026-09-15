CREATE TABLE manual_purchases (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  supplier_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  purchase_date TEXT NOT NULL,
  invoice_number TEXT,
  quantity TEXT NOT NULL,
  unit TEXT,
  unit_price TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('TRY', 'EUR', 'USD')),
  exchange_rate TEXT NOT NULL,
  unit_price_try TEXT NOT NULL,
  total_price TEXT NOT NULL,
  total_price_try TEXT NOT NULL,
  notes TEXT,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, supplier_id) REFERENCES suppliers(account_id, id),
  FOREIGN KEY (account_id, product_id) REFERENCES canonical_products(account_id, id)
);

CREATE INDEX manual_purchases_product_idx ON manual_purchases(account_id, product_id, purchase_date DESC);
CREATE INDEX manual_purchases_supplier_idx ON manual_purchases(account_id, supplier_id, purchase_date DESC);

ALTER TABLE stock_movements ADD COLUMN manual_purchase_id TEXT REFERENCES manual_purchases(id);

