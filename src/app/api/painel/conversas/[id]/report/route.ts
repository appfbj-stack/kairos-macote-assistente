import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { loadTenantRuntimeContext } from "@/lib/tenant-context";
import { checkTenantAiQuota } from "@/lib/usage/guard";
import { loadTenantMonthlyUsage } from "@/lib/usage/quota-db";
import {
  callKairosIntelligence,
  hasAnyIntelligenceProvider,
} from "@/lib/intelligence/client";
import {
  generateConversationReportHeuristic,
  REPORT_OUTCOMES,
  REPORT_SENTIMENTS,
  updateConversationReportSchema,
} from "@/lib/intelligence/tools";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id: conversationId } = await context.params;
  try {
    const pool = getPool();
    const convRes = await pool.query<{ id: string; contact_id: string }>(
      `SELECT id, contact_id
       FROM conversations
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [conversationId, session.tenantId],
    );
    const conv = convRes.rows[0];
    if (!conv) {
      return NextResponse.json({ error: "conversation_not_found" }, { status: 404 });
    }

    const [reportRes, memRes] = await Promise.all([
      pool.query(
        `SELECT summary, customer_intent, sentiment, outcome, next_action, message_count, updated_at
         FROM conversation_reports
         WHERE conversation_id = $1 AND tenant_id = $2
         LIMIT 1`,
        [conversationId, session.tenantId],
      ),
      pool.query(
        `SELECT id, category, fact_key, fact_value, updated_at
         FROM contact_memories
         WHERE contact_id = $1 AND tenant_id = $2
         ORDER BY updated_at DESC
         LIMIT 20`,
        [conv.contact_id, session.tenantId],
      ),
    ]);

    return NextResponse.json({
      report: reportRes.rows[0] ?? null,
      memories: memRes.rows,
    });
  } catch (err) {
    console.error("[painel/conversas/id/report GET] erro:", err);
    return NextResponse.json({ error: "failed_to_load_report" }, { status: 500 });
  }
}

const reportActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("regenerate_report") }),
  z.object({
    action: z.literal("add_memory"),
    category: z.string().trim().max(40).optional().default("preferencia"),
    factKey: z.string().trim().min(1).max(80),
    factValue: z.string().trim().min(1).max(400),
  }),
  z.object({
    action: z.literal("delete_memory"),
    memoryId: z.string().uuid(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id: conversationId } = await context.params;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = reportActionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_report_action" }, { status: 400 });
  }

  try {
    const pool = getPool();
    const convRes = await pool.query<{
      id: string;
      contact_id: string;
      contact_name: string;
      contact_phone: string;
    }>(
      `SELECT c.id, c.contact_id, ct.name AS contact_name, ct.phone AS contact_phone
       FROM conversations c
       JOIN contacts ct ON ct.id = c.contact_id AND ct.tenant_id = c.tenant_id
       WHERE c.id = $1 AND c.tenant_id = $2
       LIMIT 1`,
      [conversationId, session.tenantId],
    );
    const conv = convRes.rows[0];
    if (!conv) {
      return NextResponse.json({ error: "conversation_not_found" }, { status: 404 });
    }

    const payload = parsed.data;
    if (payload.action === "add_memory") {
      await pool.query(
        `INSERT INTO contact_memories (tenant_id, contact_id, category, fact_key, fact_value, source_conversation_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id, contact_id, fact_key) DO UPDATE SET
           category = EXCLUDED.category,
           fact_value = EXCLUDED.fact_value,
           updated_at = now()`,
        [
          session.tenantId,
          conv.contact_id,
          payload.category,
          payload.factKey.toLowerCase(),
          payload.factValue,
          conversationId,
        ],
      );
      return NextResponse.json({ ok: true });
    }

    if (payload.action === "delete_memory") {
      await pool.query(
        `DELETE FROM contact_memories WHERE id = $1 AND contact_id = $2 AND tenant_id = $3`,
        [payload.memoryId, conv.contact_id, session.tenantId],
      );
      return NextResponse.json({ ok: true });
    }

    // regenerate_report
    const msgRes = await pool.query<{ sender_type: string; body: string }>(
      `SELECT sender_type, body
       FROM messages
       WHERE tenant_id = $1 AND conversation_id = $2
       ORDER BY created_at ASC
       LIMIT 40`,
      [session.tenantId, conversationId],
    );

    const reportData = generateConversationReportHeuristic(
      msgRes.rows,
      conv.contact_name || conv.contact_phone,
    );

    if (msgRes.rows.length > 0 && hasAnyIntelligenceProvider()) {
      try {
        const ctx = await loadTenantRuntimeContext(session.tenantId, session.userId);
        const monthlyUsage = ctx ? await loadTenantMonthlyUsage(pool, session.tenantId) : null;
        const quota = ctx && monthlyUsage
          ? checkTenantAiQuota(
              {
                maxMessagesMonth: ctx.maxMessagesMonth,
                maxTokensMonth: ctx.maxTokensMonth,
                maxAgentRunsMonth: ctx.maxAgentRunsMonth,
                maxToolCallsMonth: ctx.maxToolCallsMonth,
              },
              monthlyUsage,
            )
          : { allowed: false, exceededMetric: "tokens" as const };

        if (ctx?.access.aiAllowed && quota.allowed) {
          const transcript = msgRes.rows
            .map((m) => `${m.sender_type === "customer" ? "Cliente" : "Atendente"}: ${m.body}`)
            .join("\n")
            .slice(0, 3000);
          const ai = await callKairosIntelligence({
            tenantId: session.tenantId,
            role: "kairos_admin",
            userId: session.userId,
            channel: "in_app",
            message:
              `Analise esta conversa e devolva APENAS um JSON puro com as chaves: ` +
              `{"summary":"...","customer_intent":"...","sentiment":"${REPORT_SENTIMENTS.join("|")}","outcome":"${REPORT_OUTCOMES.join("|")}","next_action":"..."}.\n\nConversa:\n${transcript}`,
            context: { companyName: conv.contact_name || conv.contact_phone },
          });
          await pool.query(
            `INSERT INTO ai_usage_ledger (tenant_id, source, model, prompt_tokens, completion_tokens, tool_calls)
             VALUES ($1, 'conversation_report', $2, $3, $4, $5)`,
            [
              session.tenantId,
              ai.model ?? "kairos-intelligence",
              ai.promptTokens ?? 0,
              ai.completionTokens ?? 0,
              ai.toolCalls ?? 0,
            ],
          );
          const jsonMatch = ai.reply.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsedAi = updateConversationReportSchema
              .omit({ type: true })
              .safeParse(JSON.parse(jsonMatch[0]));
            if (parsedAi.success) {
              reportData.summary = parsedAi.data.summary;
              reportData.customer_intent = parsedAi.data.customer_intent;
              reportData.sentiment = parsedAi.data.sentiment;
              reportData.outcome = parsedAi.data.outcome;
              reportData.next_action = parsedAi.data.next_action;
            }
          }
        }
      } catch {
        // Fallback heurístico já preenchido acima.
      }
    }

    const upserted = await pool.query(
      `INSERT INTO conversation_reports (
         tenant_id, conversation_id, contact_id, summary, customer_intent, sentiment, outcome, next_action, message_count, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
       ON CONFLICT (conversation_id) DO UPDATE SET
         summary = EXCLUDED.summary,
         customer_intent = EXCLUDED.customer_intent,
         sentiment = EXCLUDED.sentiment,
         outcome = EXCLUDED.outcome,
         next_action = EXCLUDED.next_action,
         message_count = EXCLUDED.message_count,
         updated_at = now()
       RETURNING summary, customer_intent, sentiment, outcome, next_action, message_count, updated_at`,
      [
        session.tenantId,
        conversationId,
        conv.contact_id,
        reportData.summary,
        reportData.customer_intent,
        reportData.sentiment,
        reportData.outcome,
        reportData.next_action,
        msgRes.rows.length,
      ],
    );

    if (reportData.customer_intent.trim()) {
      await pool.query(
        `UPDATE contacts SET interest = $3 WHERE id = $1 AND tenant_id = $2`,
        [conv.contact_id, session.tenantId, reportData.customer_intent.slice(0, 160)],
      );
    }

    return NextResponse.json({ ok: true, report: upserted.rows[0] });
  } catch (err) {
    console.error("[painel/conversas/id/report POST] erro:", err);
    return NextResponse.json({ error: "failed_to_generate_report" }, { status: 500 });
  }
}
