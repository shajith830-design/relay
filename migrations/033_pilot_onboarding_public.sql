ALTER TABLE pilot_onboarding_accounts
  ALTER COLUMN workspace_id DROP NOT NULL;

ALTER TABLE pilot_onboarding_accounts
  ADD COLUMN IF NOT EXISTS owner_token TEXT;

UPDATE pilot_onboarding_accounts
SET owner_token = COALESCE(owner_token, magic_token)
WHERE owner_token IS NULL;

ALTER TABLE pilot_onboarding_accounts
  ALTER COLUMN owner_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS pilot_onboarding_owner_token_uidx
  ON pilot_onboarding_accounts(owner_token);

ALTER TABLE pilot_onboarding_accounts
  ADD COLUMN IF NOT EXISTS gap_reviews JSONB NOT NULL DEFAULT '{}'::jsonb;
