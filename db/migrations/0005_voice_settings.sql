-- KAIROS Assistente — Fase 2: Preferência de resposta por voz no WhatsApp
ALTER TABLE whatsapp_sessions
  ADD COLUMN IF NOT EXISTS voice_reply_enabled boolean NOT NULL DEFAULT false;
