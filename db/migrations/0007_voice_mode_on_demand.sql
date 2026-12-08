-- KAIROS Assistente — Fase 4: Modo voz sob demanda por conversa
-- O cliente pede ("me responda falando") e a conversa inteira passa a responder em áudio.
-- Ele pode encerrar o modo voz ("responde por texto") e voltar ao atendimento normal.
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS voice_mode_enabled boolean NOT NULL DEFAULT false;
