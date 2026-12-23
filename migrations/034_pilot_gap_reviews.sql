ALTER TABLE pilot_onboarding_accounts
  ADD COLUMN IF NOT EXISTS gap_reviews JSONB NOT NULL DEFAULT '{}'::jsonb;
