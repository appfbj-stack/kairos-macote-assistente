-- KAIROS Assistente — Schema inicial do banco dedicado `kairos_assistente` (PostgreSQL 16)
-- Totalmente isolado do banco do CRM; todas as tabelas de cliente carregam tenant_id.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ─── 1. PLANOS CONFIGURÁVEIS ─────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  currency text NOT NULL DEFAULT 'BRL',
  cakto_product_id text,
  cakto_offer_id text,
  max_messages_month integer NOT NULL DEFAULT 1500,
  max_tokens_month integer NOT NULL DEFAULT 1500000,
  max_agent_runs_month integer NOT NULL DEFAULT 2000,
  max_tool_calls_month integer NOT NULL DEFAULT 3000,
  max_whatsapp_sessions integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO plans (
  slug, name, description, price_cents,
  max_messages_month, max_tokens_month, max_agent_runs_month, max_tool_calls_month,
  max_whatsapp_sessions, sort_order
)
VALUES
  (
    'essencial', 'Essencial',
    'Atendimento automático 24h no WhatsApp com o KAIROS para pequenos negócios.',
    9700, 1500, 1500000, 2000, 3000, 1, 10
  ),
  (
    'profissional', 'Profissional',
    'Mais volume de atendimentos, memória expandida e regras personalizadas.',
    19700, 5000, 5000000, 6000, 10000, 1, 20
  ),
  (
    'escala', 'Escala',
    'Para empresas com alto fluxo diário de mensagens no WhatsApp.',
    34700, 15000, 15000000, 18000, 30000, 2, 30
  )
ON CONFLICT (slug) DO NOTHING;

-- ─── 2. TENANTS (EMPRESAS) E CICLO DE VIDA ───────────────────────────────────

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'trial_ativo' CHECK (
    status IN (
      'cadastro_pendente',
      'trial_ativo',
      'configurando',
      'whatsapp_pendente',
      'ativo',
      'trial_expirado',
      'cobranca_pendente',
      'inadimplente',
      'cancelado',
      'bloqueado'
    )
  ),
  plan_id uuid REFERENCES plans(id) ON DELETE SET NULL,
  trial_starts_at timestamptz NOT NULL DEFAULT now(),
  trial_ends_at timestamptz NOT NULL DEFAULT (now() + interval '10 days'),
  trial_day8_notified_at timestamptz,
  blocked_reason text,
  onboarding_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenants_status_trial ON tenants (status, trial_ends_at);

-- ─── 3. USUÁRIOS E VÍNCULOS ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  is_platform_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenant_members (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON tenant_members (user_id);

-- ─── 4. ASSINATURAS E EVENTOS CAKTO (IDEMPOTÊNCIA) ──────────────────────────

CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  cakto_customer_id text,
  cakto_subscription_id text,
  cakto_product_id text,
  cakto_offer_id text,
  payment_method text CHECK (payment_method IN ('pix_automatico', 'cartao_credito')),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'active', 'late', 'paused', 'canceled', 'refunded')
  ),
  started_at timestamptz,
  current_period_end timestamptz,
  canceled_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_cakto_sub ON subscriptions (cakto_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_cakto_cust ON subscriptions (cakto_customer_id);

CREATE TABLE IF NOT EXISTS cakto_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  signature_valid boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT now(),
  error text
);

CREATE INDEX IF NOT EXISTS idx_cakto_webhook_events_type ON cakto_webhook_events (event_type, processed_at DESC);

-- ─── 5. SESSÕES WHATSAPP (WAHA GOWS / ADAPTADOR MODULAR) ─────────────────────

CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'waha_gows' CHECK (provider IN ('waha_gows', 'meta_cloud')),
  session_name text NOT NULL UNIQUE,
  phone_number text,
  status text NOT NULL DEFAULT 'disconnected' CHECK (
    status IN ('disconnected', 'starting', 'scan_qr', 'connected', 'error')
  ),
  auto_reply_enabled boolean NOT NULL DEFAULT true,
  last_error text,
  connected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_sessions_tenant ON whatsapp_sessions (tenant_id);

-- ─── 6. CONFIGURAÇÃO CONVERSACIONAL & MEMÓRIA DO NEGÓCIO ─────────────────────

CREATE TABLE IF NOT EXISTS assistant_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  company_name text NOT NULL DEFAULT '',
  services_summary text NOT NULL DEFAULT '',
  business_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  qualification_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  handoff_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  commercial_info text NOT NULL DEFAULT '',
  faq jsonb NOT NULL DEFAULT '[]'::jsonb,
  tone_of_voice text NOT NULL DEFAULT 'cordial e objetivo',
  greeting_message text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_configs_tenant ON assistant_configs (tenant_id);

CREATE TABLE IF NOT EXISTS business_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'geral',
  title text NOT NULL,
  content text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_memories_tenant ON business_memories (tenant_id, active, updated_at DESC);

-- ─── 7. CONTATOS, CONVERSAS E MENSAGENS ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  phone text NOT NULL,
  name text NOT NULL DEFAULT '',
  interest text NOT NULL DEFAULT '',
  attendance_status text NOT NULL DEFAULT 'novo',
  first_contact_at timestamptz NOT NULL DEFAULT now(),
  last_contact_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_contacts_tenant_last ON contacts (tenant_id, last_contact_at DESC);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'ai' CHECK (mode IN ('ai', 'human')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending_human', 'closed')),
  unread_count integer NOT NULL DEFAULT 0,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_tenant_last ON conversations (tenant_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('customer', 'ai', 'human')),
  body text NOT NULL,
  external_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_messages_tenant_external
  ON messages (tenant_id, external_id)
  WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_tenant_conv ON messages (tenant_id, conversation_id, created_at ASC);

-- ─── 8. CONSUMO DE IA E LOGS DE INTEGRAÇÃO ───────────────────────────────────

CREATE TABLE IF NOT EXISTS ai_usage_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('whatsapp_agent', 'kairos_config', 'simulator')),
  model text NOT NULL,
  prompt_tokens integer NOT NULL DEFAULT 0,
  completion_tokens integer NOT NULL DEFAULT 0,
  tool_calls integer NOT NULL DEFAULT 0,
  estimated_cost_usd_cents integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_tenant_month ON ai_usage_ledger (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS integration_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  provider text NOT NULL,
  level text NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warn', 'error')),
  message text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_integration_logs_tenant_time ON integration_logs (tenant_id, created_at DESC);
