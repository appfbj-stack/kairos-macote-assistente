-- Adiciona o plano Básico (R$ 47,99 / mês, 1 instância WhatsApp, 1.000 mensagens/mês)
INSERT INTO plans (
  slug, name, description, price_cents,
  max_messages_month, max_tokens_month, max_agent_runs_month, max_tool_calls_month,
  max_whatsapp_sessions, is_active, sort_order
)
VALUES (
  'basico',
  'Básico',
  'Plano de entrada com 1 instância de WhatsApp e até 1.000 mensagens/mês para começar no automático.',
  4799,
  1000,
  1000000,
  1200,
  2000,
  1,
  true,
  5
)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_cents = EXCLUDED.price_cents,
  max_messages_month = EXCLUDED.max_messages_month,
  max_tokens_month = EXCLUDED.max_tokens_month,
  max_agent_runs_month = EXCLUDED.max_agent_runs_month,
  max_tool_calls_month = EXCLUDED.max_tool_calls_month,
  max_whatsapp_sessions = EXCLUDED.max_whatsapp_sessions,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();
