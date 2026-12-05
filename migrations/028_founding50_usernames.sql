ALTER TABLE product_users
  ALTER COLUMN email DROP NOT NULL,
  ADD COLUMN username TEXT,
  ADD CONSTRAINT product_users_identifier_present
    CHECK (email IS NOT NULL OR username IS NOT NULL),
  ADD CONSTRAINT product_users_username_format
    CHECK (username IS NULL OR username ~ '^[a-z0-9][a-z0-9._-]{2,31}$');

CREATE UNIQUE INDEX product_users_login_identifier_idx
  ON product_users (lower(COALESCE(username, email)));
