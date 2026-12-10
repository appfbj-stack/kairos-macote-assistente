-- 0008 — Suporte a login/cadastro via Google OAuth (Gmail)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_sub text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
  ON users (google_sub)
  WHERE google_sub IS NOT NULL;
