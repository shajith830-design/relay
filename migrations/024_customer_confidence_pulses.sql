CREATE TABLE IF NOT EXISTS product_customer_confidence_pulses (
  contact_id INTEGER PRIMARY KEY REFERENCES product_customer_contacts(id) ON DELETE CASCADE,
  response TEXT NOT NULL
    CHECK (response IN ('on_track', 'some_concerns', 'unsure', 'need_support')),
  consented_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS product_customer_confidence_pulses_expiry_idx
  ON product_customer_confidence_pulses(expires_at);
