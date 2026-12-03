import { NextRequest, NextResponse } from "next/server";

import { getPool } from "@/lib/db";
import { callKairosIntelligence } from "@/lib/intelligence/client";
import { evaluateTenantAccess, type TenantLifecycleStatus } from "@/lib/lifecycle";
import { checkTenantAiQuota } from "@/lib/usage/guard";
import { extractPhoneFromWahaJid } from "@/lib/whatsapp/adapter";
import { WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";

export const dynamic = "force-dynamic";

interface WahaWebhookBody {
  event?: string;
  session?: string;
  payload?: {
    id?: string;
    from?: string;
    fromMe?: boolean;
    body?: string;
    _data?: { notifyName?: string };
  };
}

export async function POST(req: NextRequest) {
  let rawBody = "";
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ error: "unreadable_body" }, { status: 400 });
  }

  const adapter = new WahaGowsAdapter();
  const sig = req.headers.get("x-webhook-hmac");
  if (!adapter.verifyWebhookSignature(rawBody, sig)) {
    return NextResponse.json({ error: "invalid_webhook_hmac" }, { status: 401 });
  }

  let body: WahaWebhookBody;
  try {
    body = JSON.parse(rawBody) as WahaWebhookBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const sessionName = body.session?.trim();
  if (!sessionName) {
    return NextResponse.json({ ok: true, ignored: "missing_session" });
  }

  const pool = getPool();
  const sessionRes = await pool.query<{
    tenant_id: string;
    auto_reply_enabled: boolean;
    tenant_status: TenantLifecycleStatus;
    trial_starts_at: Date;
    trial_ends_at: Date;
    trial_day8_notified_at: Date | null;
    subscription_status: "pending" | "active" | "late" | "paused" | "canceled" | "refunded" | null;
    max_messages_month: number;
    max_tokens_month: number;
    max_agent_runs_month: number;
    max_tool_calls_month: number;
  }>(
    `SELECT ws.tenant_id, ws.auto_reply_enabled,
            t.status AS tenant_status, t.trial_starts_at, t.trial_ends_at, t.trial_day8_notified_at,
            s.status AS subscription_status,
            COALESCE(p.max_messages_month, 1500) AS max_messages_month,
            COALESCE(p.max_tokens_month, 1500000) AS max_tokens_month,
            COALESCE(p.max_agent_runs_month, 2000) AS max_agent_runs_month,
            COALESCE(p.max_tool_calls_month, 3000) AS max_tool_calls_month
     FROM whatsapp_sessions ws
     JOIN tenants t ON t.id = ws.tenant_id
     LEFT JOIN subscriptions s ON s.tenant_id = t.id
     LEFT JOIN plans p ON p.id = COALESCE(s.plan_id, t.plan_id)
     WHERE ws.session_name = $1
     LIMIT 1`,
    [sessionName],
  );

  const ctx = sessionRes.rows[0];
  if (!ctx) {
    return NextResponse.json({ ok: true, ignored: "unknown_session" });
  }

  if (body.event !== "message.any" || !body.payload || body.payload.fromMe) {
    return NextResponse.json({ ok: true, ignored: body.event ?? "non_inbound" });
  }

  const senderPhone = extractPhoneFromWahaJid(body.payload.from);
  const messageText = (body.payload.body ?? "").trim();
  if (!senderPhone || !messageText) {
    return NextResponse.json({ ok: true, ignored: "empty_or_non_direct_message" });
  }

  // Persiste contato, conversa e mensagem mesmo se o trial venceu (regra: nunca apagar dados).
  const contactRes = await pool.query<{ id: string }>(
    `INSERT INTO contacts (tenant_id, phone, name)
     VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, phone) DO UPDATE SET
       name = CASE WHEN contacts.name = '' THEN EXCLUDED.name ELSE contacts.name END,
       last_contact_at = now()
     RETURNING id`,
    [ctx.tenant_id, senderPhone, body.payload._data?.notifyName ?? ""],
  );
  const contactId = contactRes.rows[0].id;

  const existingConv = await pool.query<{ id: string; mode: "ai" | "human" }>(
    `SELECT id, mode FROM conversations
     WHERE tenant_id = $1 AND contact_id = $2
     ORDER BY created_at DESC LIMIT 1`,
    [ctx.tenant_id, contactId],
  );

  let conversationId = existingConv.rows[0]?.id;
  const convMode = existingConv.rows[0]?.mode ?? "ai";
  if (!conversationId) {
    const newConv = await pool.query<{ id: string }>(
      `INSERT INTO conversations (tenant_id, contact_id, mode, status, unread_count)
       VALUES ($1, $2, 'ai', 'open', 1)
       RETURNING id`,
      [ctx.tenant_id, contactId],
    );
    conversationId = newConv.rows[0].id;
  } else {
    await pool.query(
      "UPDATE conversations SET last_message_at = now(), unread_count = unread_count + 1 WHERE id = $1 AND tenant_id = $2",
      [conversationId, ctx.tenant_id],
    );
  }

  const externalId = body.payload.id ?? null;
  const msgInsert = await pool.query<{ id: string }>(
    `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
     VALUES ($1, $2, 'customer', $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [ctx.tenant_id, conversationId, messageText, externalId],
  );
  if (msgInsert.rows.length === 0) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  // Gate 1: Ciclo de vida (bloqueia automaticamente após 10 dias sem contratação).
  const access = evaluateTenantAccess({
    status: ctx.tenant_status,
    trialStartsAt: new Date(ctx.trial_starts_at),
    trialEndsAt: new Date(ctx.trial_ends_at),
    trialDay8NotifiedAt: ctx.trial_day8_notified_at ? new Date(ctx.trial_day8_notified_at) : null,
    subscriptionStatus: ctx.subscription_status,
  });

  if (!access.whatsappAllowed || !access.aiAllowed || !ctx.auto_reply_enabled || convMode === "human") {
    return NextResponse.json({
      ok: true,
      ai_executed: false,
      reason: !access.aiAllowed ? access.effectiveStatus : convMode === "human" ? "manual_mode" : "auto_reply_paused",
    });
  }

  // Gate 2: Controle de consumo mensal de IA por plano.
  const usageRes = await pool.query<{
    messages: string;
    tokens: string;
    runs: string;
    tools: string;
  }>(
    `SELECT
       COUNT(*)::text AS runs,
       COALESCE(SUM(prompt_tokens + completion_tokens), 0)::text AS tokens,
       COALESCE(SUM(tool_calls), 0)::text AS tools,
       (SELECT COUNT(*) FROM messages m WHERE m.tenant_id = $1 AND m.created_at >= date_trunc('month', now()))::text AS messages
     FROM ai_usage_ledger
     WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())`,
    [ctx.tenant_id],
  );
  const u = usageRes.rows[0];
  const quota = checkTenantAiQuota(
    {
      maxMessagesMonth: ctx.max_messages_month,
      maxTokensMonth: ctx.max_tokens_month,
      maxAgentRunsMonth: ctx.max_agent_runs_month,
      maxToolCallsMonth: ctx.max_tool_calls_month,
    },
    {
      messages: Number(u?.messages ?? 0),
      tokens: Number(u?.tokens ?? 0),
      agentRuns: Number(u?.runs ?? 0),
      toolCalls: Number(u?.tools ?? 0),
    },
  );
  if (!quota.allowed) {
    return NextResponse.json({ ok: true, ai_executed: false, reason: `quota_exceeded:${quota.exceededMetric}` });
  }

  const [cfgRes, memRes, histRes] = await Promise.all([
    pool.query<{
      company_name: string;
      services_summary: string;
      business_hours: Record<string, unknown>;
      handoff_rules: Record<string, unknown>;
      commercial_info: string;
      faq: unknown[];
      tone_of_voice: string;
      greeting_message: string;
    }>(
      `SELECT company_name, services_summary, business_hours, handoff_rules,
              commercial_info, faq, tone_of_voice, greeting_message
       FROM assistant_configs
       WHERE tenant_id = $1
       LIMIT 1`,
      [ctx.tenant_id],
    ),
    pool.query<{ category: string; title: string; content: string }>(
      `SELECT category, title, content
       FROM business_memories
       WHERE tenant_id = $1 AND active = true
       ORDER BY updated_at DESC
       LIMIT 12`,
      [ctx.tenant_id],
    ),
    pool.query<{ sender_type: "customer" | "ai" | "human"; body: string }>(
      `SELECT sender_type, body
       FROM messages
       WHERE tenant_id = $1 AND conversation_id = $2
       ORDER BY created_at DESC
       LIMIT 6`,
      [ctx.tenant_id, conversationId],
    ),
  ]);

  const cfg = cfgRes.rows[0];
  const recentHistory = histRes.rows
    .slice()
    .reverse()
    .map((m) => ({
      role: m.sender_type === "customer" ? ("user" as const) : ("assistant" as const),
      content: m.body,
    }));

  // Chama KAIROS Intelligence / MiniMax com papel restrito de atendente final (`customer_attendant`).
  const aiResult = await callKairosIntelligence({
    tenantId: ctx.tenant_id,
    role: "customer_attendant",
    channel: "whatsapp",
    senderPhone,
    message: messageText,
    context: {
      companyName: cfg?.company_name ?? "",
      servicesSummary: cfg?.services_summary ?? "",
      businessHours: cfg?.business_hours ?? {},
      handoffRules: cfg?.handoff_rules ?? {},
      commercialInfo: cfg?.commercial_info ?? "",
      faq: cfg?.faq ?? [],
      toneOfVoice: cfg?.tone_of_voice ?? "cordial e objetivo",
      greetingMessage: cfg?.greeting_message ?? "",
      memories: memRes.rows,
      recentHistory,
    },
  });

  const sent = await adapter.sendText(sessionName, senderPhone, aiResult.reply);

  await pool.query(
    `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
     VALUES ($1, $2, 'ai', $3, $4)`,
    [ctx.tenant_id, conversationId, aiResult.reply, sent.externalId],
  );
  await pool.query(
    `INSERT INTO ai_usage_ledger (tenant_id, source, model, prompt_tokens, completion_tokens, tool_calls)
     VALUES ($1, 'whatsapp_agent', $2, $3, $4, $5)`,
    [
      ctx.tenant_id,
      aiResult.model ?? "kairos-intelligence",
      aiResult.promptTokens ?? 0,
      aiResult.completionTokens ?? 0,
      aiResult.toolCalls ?? 0,
    ],
  );

  return NextResponse.json({ ok: true, ai_executed: true });
}
