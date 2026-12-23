ALTER TABLE product_workspace_subscriptions
  ADD COLUMN IF NOT EXISTS pilot_onboarding_enabled BOOLEAN NOT NULL DEFAULT FALSE;
