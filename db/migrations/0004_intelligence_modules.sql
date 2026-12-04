-- KAIROS Assistente — Fase 1: Módulos de Inteligência (Memória, Agenda, Lembretes, Tarefas e Relatórios)
-- Migração aditiva e compatível com tenants já existentes.

-- ─── 1. MEMÓRIA INTELIGENTE POR CLIENTE ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS contact_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'preferencia',
  fact_key text NOT NULL,
  fact_value text NOT NULL,
  confidence smallint NOT NULL DEFAULT 90,
  source_conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, contact_id, fact_key)
);

CREATE INDEX IF NOT EXISTS idx_contact_memories_tenant_contact
  ON contact_memories (tenant_id, contact_id, updated_at DESC);

-- ─── 2. AGENDA INTELIGENTE ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  title text NOT NULL,
  service_name text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (
    status IN ('scheduled', 'confirmed', 'completed', 'canceled', 'no_show')
  ),
  notes text NOT NULL DEFAULT '',
  reminder_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_appointments_tenant_starts
  ON appointments (tenant_id, starts_at);

-- ─── 3. LEMBRETES AUTOMÁTICOS ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  appointment_id uuid REFERENCES appointments(id) ON DELETE CASCADE,
  target_phone text NOT NULL,
  message text NOT NULL,
  send_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'sent', 'failed', 'canceled')
  ),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminders_due
  ON reminders (status, send_at);

CREATE INDEX IF NOT EXISTS idx_reminders_tenant_send
  ON reminders (tenant_id, send_at DESC);

-- ─── 4. EXECUÇÃO DE TAREFAS (OPERACIONAL) ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  status text NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'in_progress', 'done', 'canceled')
  ),
  due_at timestamptz,
  created_by text NOT NULL DEFAULT 'ai' CHECK (created_by IN ('ai', 'human')),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_tenant_status_due
  ON tasks (tenant_id, status, due_at);

-- ─── 5. RELATÓRIO POR CONVERSA ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS conversation_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  summary text NOT NULL DEFAULT '',
  customer_intent text NOT NULL DEFAULT '',
  sentiment text NOT NULL DEFAULT 'neutro' CHECK (
    sentiment IN ('positivo', 'neutro', 'negativo')
  ),
  outcome text NOT NULL DEFAULT 'em_andamento' CHECK (
    outcome IN (
      'em_andamento',
      'qualificado',
      'agendado',
      'venda',
      'suporte',
      'encaminhado_humano',
      'perdido'
    )
  ),
  next_action text NOT NULL DEFAULT '',
  message_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversation_reports_tenant_updated
  ON conversation_reports (tenant_id, updated_at DESC);

-- ─── 6. AJUSTE DE COTA DO PLANO ESSENCIAL ────────────────────────────────────

UPDATE plans
SET max_tokens_month = 1500000
WHERE slug = 'essencial' AND max_tokens_month < 1500000;
