ALTER TABLE product_customer_contacts
  ADD COLUMN IF NOT EXISTS pending_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS pending_expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS product_customer_contacts_pending_token_hash_idx
  ON product_customer_contacts(pending_token_hash)
  WHERE pending_token_hash IS NOT NULL;
