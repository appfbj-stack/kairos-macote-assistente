-- KAIROS Assistente — Fase 3: Automação Real 24h (Pausa pelo celular + Debounce + Cron de lembretes)
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ai_paused_until timestamptz;

ALTER TABLE whatsapp_sessions
  ADD COLUMN IF NOT EXISTS human_pause_minutes integer NOT NULL DEFAULT 60;
