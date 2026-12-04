import { NextRequest, NextResponse } from "next/server";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { loadTenantRuntimeContext } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const ctx = await loadTenantRuntimeContext(session.tenantId, session.userId);
    if (!ctx) {
      return NextResponse.json({ error: "tenant_not_found" }, { status: 404 });
    }

    const pool = getPool();
    const [
      convCountRes,
      contactCountRes,
      recentRes,
      msgMonthRes,
      aiMonthRes,
      opsCountRes,
    ] = await Promise.all([
      pool.query<{ total: string; pending_human: string }>(
        `SELECT COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE status = 'pending_human' OR mode = 'human')::text AS pending_human
         FROM conversations
         WHERE tenant_id = $1`,
        [session.tenantId],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM contacts
         WHERE tenant_id = $1`,
        [session.tenantId],
      ),
      pool.query<{
        id: string;
        mode: string;
        status: string;
        unread_count: number;
        last_message_at: Date;
        contact_name: string;
        contact_phone: string;
        contact_interest: string;
        last_message_body: string | null;
      }>(
        `SELECT c.id, c.mode, c.status, c.unread_count, c.last_message_at,
                ct.name AS contact_name, ct.phone AS contact_phone, ct.interest AS contact_interest,
                lm.body AS last_message_body
         FROM conversations c
         JOIN contacts ct ON ct.id = c.contact_id AND ct.tenant_id = c.tenant_id
         LEFT JOIN LATERAL (
           SELECT m.body
           FROM messages m
           WHERE m.conversation_id = c.id AND m.tenant_id = c.tenant_id
           ORDER BY m.created_at DESC
           LIMIT 1
         ) lm ON true
         WHERE c.tenant_id = $1
         ORDER BY c.last_message_at DESC
         LIMIT 5`,
        [session.tenantId],
      ),
      pool.query<{ messages: string }>(
        `SELECT COUNT(*)::text AS messages
         FROM messages
         WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())`,
        [session.tenantId],
      ),
      pool.query<{ tokens: string; runs: string }>(
        `SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0)::text AS tokens,
                COUNT(*)::text AS runs
         FROM ai_usage_ledger
         WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())`,
        [session.tenantId],
      ),
      pool.query<{
        appointments_today: string;
        open_tasks: string;
        pending_reminders: string;
        reports_count: string;
      }>(
        `SELECT
           (SELECT COUNT(*) FROM appointments a
            WHERE a.tenant_id = $1
              AND a.status IN ('scheduled', 'confirmed')
              AND a.starts_at >= date_trunc('day', now())
              AND a.starts_at < date_trunc('day', now()) + interval '1 day')::text AS appointments_today,
           (SELECT COUNT(*) FROM tasks tk
            WHERE tk.tenant_id = $1 AND tk.status IN ('open', 'in_progress'))::text AS open_tasks,
           (SELECT COUNT(*) FROM reminders rm
            WHERE rm.tenant_id = $1 AND rm.status = 'pending')::text AS pending_reminders,
           (SELECT COUNT(*) FROM conversation_reports cr
            WHERE cr.tenant_id = $1)::text AS reports_count`,
        [session.tenantId],
      ),
    ]);

    const opsRow = opsCountRes.rows[0];

    return NextResponse.json({
      tenantName: ctx.tenantName,
      userFullName: ctx.userFullName,
      onboardingCompleted: ctx.onboardingCompleted,
      whatsappStatus: ctx.whatsappStatus,
      whatsappPhone: ctx.whatsappPhone,
      autoReplyEnabled: ctx.autoReplyEnabled,
      assistantActive: ctx.access.aiAllowed && ctx.autoReplyEnabled,
      lifecycle: {
        effectiveStatus: ctx.access.effectiveStatus,
        aiAllowed: ctx.access.aiAllowed,
        whatsappAllowed: ctx.access.whatsappAllowed,
        billingOnly: ctx.access.billingOnly,
        daysRemaining: ctx.access.daysRemaining,
        shouldSendDay8Warning: ctx.access.shouldSendDay8Warning,
        subscriptionStatus: ctx.subscriptionStatus,
        planName: ctx.planName ?? "Essencial",
      },
      metrics: {
        conversationsTotal: Number(convCountRes.rows[0]?.total ?? 0),
        pendingHuman: Number(convCountRes.rows[0]?.pending_human ?? 0),
        contactsTotal: Number(contactCountRes.rows[0]?.total ?? 0),
      },
      usage: {
        messages: Number(msgMonthRes.rows[0]?.messages ?? 0),
        maxMessages: ctx.maxMessagesMonth,
        tokens: Number(aiMonthRes.rows[0]?.tokens ?? 0),
        maxTokens: ctx.maxTokensMonth,
        agentRuns: Number(aiMonthRes.rows[0]?.runs ?? 0),
        maxAgentRuns: ctx.maxAgentRunsMonth,
      },
      operations: {
        appointmentsToday: Number(opsRow?.appointments_today ?? 0),
        openTasks: Number(opsRow?.open_tasks ?? 0),
        pendingReminders: Number(opsRow?.pending_reminders ?? 0),
        reportsCount: Number(opsRow?.reports_count ?? 0),
      },
      recentConversations: recentRes.rows,
    });
  } catch (err) {
    console.error("[painel/overview] erro:", err);
    return NextResponse.json({ error: "failed_to_load_overview" }, { status: 500 });
  }
}
