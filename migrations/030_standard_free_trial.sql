ALTER TABLE product_founding50_workspaces
  ADD COLUMN trial_type TEXT NOT NULL DEFAULT 'founding50'
    CHECK (trial_type IN ('founding50', 'standard'));
