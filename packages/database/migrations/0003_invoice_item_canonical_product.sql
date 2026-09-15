ALTER TABLE invoice_items ADD COLUMN canonical_product_id TEXT REFERENCES canonical_products(id);
CREATE INDEX IF NOT EXISTS invoice_items_canonical_product_idx ON invoice_items(account_id, canonical_product_id);

