PRAGMA foreign_keys = ON;

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL,
  UNIQUE (account_id, id)
);

CREATE TABLE suppliers (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  tax_number TEXT,
  parser_type TEXT,
  notes TEXT,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id)
);
CREATE INDEX suppliers_account_name_idx ON suppliers(account_id, name);

CREATE TABLE canonical_products (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  primary_code TEXT,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id),
  UNIQUE (account_id, primary_code)
);
CREATE INDEX products_account_name_idx ON canonical_products(account_id, name);

CREATE TABLE supplier_products (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  supplier_id TEXT NOT NULL,
  canonical_product_id TEXT,
  supplier_product_code TEXT NOT NULL,
  supplier_product_name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id),
  UNIQUE (account_id, supplier_id, supplier_product_code),
  FOREIGN KEY (account_id, supplier_id) REFERENCES suppliers(account_id, id),
  FOREIGN KEY (account_id, canonical_product_id) REFERENCES canonical_products(account_id, id)
);
CREATE INDEX supplier_products_product_idx ON supplier_products(account_id, canonical_product_id);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  supplier_id TEXT,
  invoice_number TEXT,
  invoice_date TEXT,
  pdf_reference TEXT,
  pdf_hash TEXT,
  currency TEXT CHECK (currency IN ('TRY', 'EUR', 'USD')),
  parser_type TEXT,
  parser_version TEXT,
  status TEXT NOT NULL CHECK (status IN ('local_pending', 'uploading', 'processing', 'needs_review', 'confirmed', 'sync_failed', 'archived')),
  confidence REAL,
  warnings_json TEXT NOT NULL DEFAULT '[]',
  archived_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id),
  UNIQUE (account_id, pdf_hash),
  FOREIGN KEY (account_id, supplier_id) REFERENCES suppliers(account_id, id)
);
CREATE UNIQUE INDEX invoices_supplier_number_idx
  ON invoices(account_id, supplier_id, invoice_number)
  WHERE supplier_id IS NOT NULL AND invoice_number IS NOT NULL AND status != 'archived';

CREATE TABLE invoice_items (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  invoice_id TEXT NOT NULL,
  supplier_product_id TEXT,
  raw_product_code TEXT,
  raw_product_name TEXT,
  quantity TEXT,
  unit TEXT,
  gross_unit_price TEXT,
  unit_price TEXT,
  currency TEXT CHECK (currency IN ('TRY', 'EUR', 'USD')),
  discount_json TEXT,
  vat_json TEXT,
  net_unit_cost TEXT,
  exchange_rate TEXT,
  unit_cost_try TEXT,
  confidence REAL,
  warnings_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, invoice_id) REFERENCES invoices(account_id, id),
  FOREIGN KEY (account_id, supplier_product_id) REFERENCES supplier_products(account_id, id)
);
CREATE INDEX invoice_items_invoice_idx ON invoice_items(account_id, invoice_id);

-- Review rows deliberately allow missing parser output. Moving an invoice to
-- confirmed is the trust boundary: every required business value must exist.
CREATE TRIGGER invoices_confirm_requires_items
BEFORE UPDATE OF status ON invoices
WHEN NEW.status = 'confirmed' AND OLD.status != 'confirmed'
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM invoice_items
    WHERE account_id = NEW.account_id AND invoice_id = NEW.id
  ) THEN RAISE(ABORT, 'confirmed invoice requires at least one item') END;

  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM invoice_items
    WHERE account_id = NEW.account_id AND invoice_id = NEW.id
      AND (
        raw_product_name IS NULL OR trim(raw_product_name) = '' OR
        quantity IS NULL OR trim(quantity) = '' OR
        unit_price IS NULL OR trim(unit_price) = '' OR
        currency IS NULL
      )
  ) THEN RAISE(ABORT, 'confirmed invoice contains incomplete items') END;
END;

CREATE TRIGGER confirmed_invoice_item_insert_requires_fields
BEFORE INSERT ON invoice_items
WHEN EXISTS (
  SELECT 1 FROM invoices
  WHERE account_id = NEW.account_id AND id = NEW.invoice_id AND status = 'confirmed'
)
AND (
  NEW.raw_product_name IS NULL OR trim(NEW.raw_product_name) = '' OR
  NEW.quantity IS NULL OR trim(NEW.quantity) = '' OR
  NEW.unit_price IS NULL OR trim(NEW.unit_price) = '' OR
  NEW.currency IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'confirmed invoice item requires business fields');
END;

CREATE TRIGGER confirmed_invoice_item_update_requires_fields
BEFORE UPDATE ON invoice_items
WHEN EXISTS (
  SELECT 1 FROM invoices
  WHERE account_id = NEW.account_id AND id = NEW.invoice_id AND status = 'confirmed'
)
AND (
  NEW.raw_product_name IS NULL OR trim(NEW.raw_product_name) = '' OR
  NEW.quantity IS NULL OR trim(NEW.quantity) = '' OR
  NEW.unit_price IS NULL OR trim(NEW.unit_price) = '' OR
  NEW.currency IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'confirmed invoice item requires business fields');
END;

CREATE TABLE currency_rates (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  rate_date TEXT NOT NULL,
  base_currency TEXT NOT NULL CHECK (base_currency IN ('TRY', 'EUR', 'USD')),
  quote_currency TEXT NOT NULL CHECK (quote_currency IN ('TRY', 'EUR', 'USD')),
  rate TEXT NOT NULL,
  source TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (account_id, rate_date, base_currency, quote_currency, source)
);

CREATE TABLE stock_movements (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  product_id TEXT NOT NULL,
  invoice_item_id TEXT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'manual_add', 'manual_remove', 'correction')),
  quantity TEXT NOT NULL,
  movement_date TEXT NOT NULL,
  notes TEXT,
  archived_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, product_id) REFERENCES canonical_products(account_id, id),
  FOREIGN KEY (account_id, invoice_item_id) REFERENCES invoice_items(account_id, id)
);

CREATE TABLE sync_operations (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  client_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'applied', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL,
  applied_at TEXT,
  UNIQUE (account_id, client_id, idempotency_key)
);
CREATE INDEX sync_operations_pending_idx ON sync_operations(account_id, status, created_at);
