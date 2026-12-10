-- KAIROS Assistente — Integração silenciosa com Google Calendar (lembretes no celular)
-- Armazena tokens OAuth criptografados por tenant e guarda o google_event_id espelhado.

CREATE TABLE IF NOT EXISTS google_calendar_connections (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  google_email text NOT NULL DEFAULT '',
  calendar_id text NOT NULL DEFAULT 'primary',
  encrypted_refresh_token text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS google_event_id text;

ALTER TABLE reminders
  ADD COLUMN IF NOT EXISTS google_event_id text;

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS google_event_id text;
