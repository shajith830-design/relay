ALTER TABLE product_implementation_steps
  ADD COLUMN IF NOT EXISTS blocker_category TEXT NOT NULL DEFAULT '';

ALTER TABLE product_implementation_steps
  DROP CONSTRAINT IF EXISTS product_implementation_steps_blocker_category_check;

ALTER TABLE product_implementation_steps
  ADD CONSTRAINT product_implementation_steps_blocker_category_check
  CHECK (blocker_category IN (
    '',
    'customer_input',
    'external_approval',
    'access_or_data',
    'internal_handoff',
    'technical_dependency',
    'other'
  ));
