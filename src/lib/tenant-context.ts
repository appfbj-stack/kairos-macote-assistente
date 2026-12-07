import { getPool } from "@/lib/db";
import {
  evaluateTenantAccess,
  type TenantAccessEvaluation,
  type TenantLifecycleStatus,
} from "@/lib/lifecycle";
import { resolveEffectiveQuotaLimits } from "@/lib/usage/guard";

export interface TenantRuntimeContext {
  tenantId: string;
  tenantName: string;
  userFullName: string;
  status: TenantLifecycleStatus;
  onboardingCompleted: boolean;
  trialStartsAt: Date;
  trialEndsAt: Date;
  trialDay8NotifiedAt: Date | null;
  subscriptionStatus: "pending" | "active" | "late" | "paused" | "canceled" | "refunded" | null;
  planId: string | null;
  planSlug: string | null;
  planName: string | null;
  planPriceCents: number | null;
  maxMessagesMonth: number;
  maxTokensMonth: number;
  maxAgentRunsMonth: number;
  maxToolCallsMonth: number;
  whatsappStatus: string;
  whatsappSessionName: string | null;
  whatsappPhone: string | null;
  autoReplyEnabled: boolean;
  voiceReplyEnabled: boolean;
  access: TenantAccessEvaluation;
}

export async function loadTenantRuntimeContext(
  tenantId: string,
  userId: string,
): Promise<TenantRuntimeContext | null> {
  const pool = getPool();
  const res = await pool.query<{
    tenant_id: string;
    tenant_name: string;
    user_full_name: string;
    status: TenantLifecycleStatus;
    onboarding_completed: boolean;
    trial_starts_at: Date;
    trial_ends_at: Date;
    trial_day8_notified_at: Date | null;
    subscription_status: "pending" | "active" | "late" | "paused" | "canceled" | "refunded" | null;
    plan_id: string | null;
    plan_slug: string | null;
    plan_name: string | null;
    plan_price_cents: number | null;
    max_messages_month: number | null;
    max_tokens_month: number | null;
    max_agent_runs_month: number | null;
    max_tool_calls_month: number | null;
    whatsapp_status: string | null;
    whatsapp_session_name: string | null;
    whatsapp_phone: string | null;
    auto_reply_enabled: boolean | null;
    voice_reply_enabled: boolean | null;
  }>(
    `SELECT t.id AS tenant_id,
            t.name AS tenant_name,
            u.full_name AS user_full_name,
            t.status,
            t.onboarding_completed,
            t.trial_starts_at,
            t.trial_ends_at,
            t.trial_day8_notified_at,
            s.status AS subscription_status,
            p.id AS plan_id,
            p.slug AS plan_slug,
            p.name AS plan_name,
            p.price_cents AS plan_price_cents,
            p.max_messages_month,
            p.max_tokens_month,
            p.max_agent_runs_month,
            p.max_tool_calls_month,
            ws.status AS whatsapp_status,
            ws.session_name AS whatsapp_session_name,
            ws.phone_number AS whatsapp_phone,
            ws.auto_reply_enabled,
            COALESCE(ws.voice_reply_enabled, false) AS voice_reply_enabled
     FROM tenants t
     JOIN tenant_members tm ON tm.tenant_id = t.id AND tm.user_id = $2
     JOIN users u ON u.id = tm.user_id
     LEFT JOIN subscriptions s ON s.tenant_id = t.id
     LEFT JOIN plans p ON p.id = CASE WHEN s.status = 'active' THEN s.plan_id ELSE t.plan_id END
     LEFT JOIN whatsapp_sessions ws ON ws.tenant_id = t.id
     WHERE t.id = $1
     LIMIT 1`,
    [tenantId, userId],
  );

  const row = res.rows[0];
  if (!row) return null;

  const access = evaluateTenantAccess({
    status: row.status,
    trialStartsAt: new Date(row.trial_starts_at),
    trialEndsAt: new Date(row.trial_ends_at),
    trialDay8NotifiedAt: row.trial_day8_notified_at
      ? new Date(row.trial_day8_notified_at)
      : null,
    subscriptionStatus: row.subscription_status,
  });

  if (access.shouldSendDay8Warning && !row.trial_day8_notified_at) {
    await pool.query(
      "UPDATE tenants SET trial_day8_notified_at = now(), updated_at = now() WHERE id = $1",
      [tenantId],
    );
  }

  const effectiveLimits = resolveEffectiveQuotaLimits(
    {
      maxMessagesMonth: row.max_messages_month ?? 1500,
      maxTokensMonth: row.max_tokens_month ?? 1500000,
      maxAgentRunsMonth: row.max_agent_runs_month ?? 2000,
      maxToolCallsMonth: row.max_tool_calls_month ?? 3000,
    },
    row.subscription_status,
  );

  return {
    tenantId: row.tenant_id,
    tenantName: row.tenant_name,
    userFullName: row.user_full_name,
    status: row.status,
    onboardingCompleted: row.onboarding_completed,
    trialStartsAt: new Date(row.trial_starts_at),
    trialEndsAt: new Date(row.trial_ends_at),
    trialDay8NotifiedAt: row.trial_day8_notified_at
      ? new Date(row.trial_day8_notified_at)
      : null,
    subscriptionStatus: row.subscription_status,
    planId: row.plan_id,
    planSlug: row.plan_slug,
    planName: row.plan_name,
    planPriceCents: row.plan_price_cents,
    maxMessagesMonth: effectiveLimits.maxMessagesMonth,
    maxTokensMonth: effectiveLimits.maxTokensMonth,
    maxAgentRunsMonth: effectiveLimits.maxAgentRunsMonth,
    maxToolCallsMonth: effectiveLimits.maxToolCallsMonth,
    whatsappStatus: row.whatsapp_status ?? "disconnected",
    whatsappSessionName: row.whatsapp_session_name,
    whatsappPhone: row.whatsapp_phone,
    autoReplyEnabled: row.auto_reply_enabled ?? true,
    voiceReplyEnabled: row.voice_reply_enabled ?? false,
    access,
  };
}
