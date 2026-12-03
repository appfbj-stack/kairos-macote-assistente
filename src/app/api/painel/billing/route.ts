import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { loadTenantRuntimeContext } from "@/lib/tenant-context";
import { checkTenantAiQuota } from "@/lib/usage/guard";

export const dynamic = "force-dynamic";

const checkoutSchema = z.object({
  planSlug: z.enum(["basico", "essencial", "profissional", "escala"]),
  paymentMethod: z.enum(["pix_automatico", "cartao_credito"]),
});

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
    const [plansRes, usageRes, msgRes] = await Promise.all([
      pool.query<{
        id: string;
        slug: string;
        name: string;
        description: string;
        price_cents: number;
        cakto_product_id: string | null;
        cakto_offer_id: string | null;
        max_messages_month: number;
        max_tokens_month: number;
        max_agent_runs_month: number;
        max_tool_calls_month: number;
        max_whatsapp_sessions: number;
      }>(
        `SELECT id, slug, name, description, price_cents, cakto_product_id, cakto_offer_id,
                max_messages_month, max_tokens_month, max_agent_runs_month,
                max_tool_calls_month, max_whatsapp_sessions
         FROM plans
         WHERE is_active = true
         ORDER BY sort_order ASC`,
      ),
      pool.query<{
        tokens: string;
        runs: string;
        tools: string;
      }>(
        `SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0)::text AS tokens,
                COUNT(*)::text AS runs,
                COALESCE(SUM(tool_calls), 0)::text AS tools
         FROM ai_usage_ledger
         WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())`,
        [session.tenantId],
      ),
      pool.query<{ messages: string }>(
        `SELECT COUNT(*)::text AS messages
         FROM messages
         WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())`,
        [session.tenantId],
      ),
    ]);

    const usage = {
      messages: Number(msgRes.rows[0]?.messages ?? 0),
      tokens: Number(usageRes.rows[0]?.tokens ?? 0),
      agentRuns: Number(usageRes.rows[0]?.runs ?? 0),
      toolCalls: Number(usageRes.rows[0]?.tools ?? 0),
    };

    const limits = {
      maxMessagesMonth: ctx.maxMessagesMonth,
      maxTokensMonth: ctx.maxTokensMonth,
      maxAgentRunsMonth: ctx.maxAgentRunsMonth,
      maxToolCallsMonth: ctx.maxToolCallsMonth,
    };

    const quota = checkTenantAiQuota(limits, usage);

    return NextResponse.json({
      tenantName: ctx.tenantName,
      lifecycle: ctx.access,
      subscriptionStatus: ctx.subscriptionStatus,
      currentPlanSlug: ctx.planSlug ?? "essencial",
      currentPlanName: ctx.planName ?? "Essencial",
      trialEndsAt: ctx.trialEndsAt.toISOString(),
      usage,
      limits,
      quota,
      plans: plansRes.rows,
    });
  } catch (err) {
    console.error("[painel/billing GET] erro:", err);
    return NextResponse.json({ error: "failed_to_load_billing" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_checkout_request" }, { status: 400 });
  }

  try {
    const pool = getPool();
    const [planRes, userRes] = await Promise.all([
      pool.query<{
        id: string;
        slug: string;
        name: string;
        price_cents: number;
        cakto_offer_id: string | null;
        cakto_product_id: string | null;
      }>(
        "SELECT id, slug, name, price_cents, cakto_offer_id, cakto_product_id FROM plans WHERE slug = $1 LIMIT 1",
        [parsed.data.planSlug],
      ),
      pool.query<{ email: string; full_name: string }>(
        "SELECT email, full_name FROM users WHERE id = $1 LIMIT 1",
        [session.userId],
      ),
    ]);

    const plan = planRes.rows[0];
    if (!plan) {
      return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
    }

    await pool.query(
      `INSERT INTO subscriptions (tenant_id, plan_id, cakto_product_id, cakto_offer_id, payment_method, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       ON CONFLICT (tenant_id) DO UPDATE
       SET plan_id = EXCLUDED.plan_id,
           cakto_product_id = EXCLUDED.cakto_product_id,
           cakto_offer_id = EXCLUDED.cakto_offer_id,
           payment_method = EXCLUDED.payment_method,
           updated_at = now()`,
      [
        session.tenantId,
        plan.id,
        plan.cakto_product_id,
        plan.cakto_offer_id,
        parsed.data.paymentMethod,
      ],
    );

    const envUrlKey = `CAKTO_CHECKOUT_URL_${plan.slug.toUpperCase()}`;
    const configuredUrl = process.env[envUrlKey] || process.env.CAKTO_CHECKOUT_BASE_URL || "";
    const userEmail = userRes.rows[0]?.email ?? "";
    const userName = userRes.rows[0]?.full_name ?? "";

    let checkoutUrl: string | null = null;
    if (configuredUrl) {
      const target = plan.cakto_offer_id && !configuredUrl.includes(plan.cakto_offer_id)
        ? `${configuredUrl.replace(/\/+$/, "")}/${plan.cakto_offer_id}`
        : configuredUrl;
      const url = new URL(target);
      url.searchParams.set("email", userEmail);
      url.searchParams.set("name", userName);
      url.searchParams.set("paymentMethod", parsed.data.paymentMethod);
      url.searchParams.set("metadata_tenant_id", session.tenantId);
      checkoutUrl = url.toString();
    }

    return NextResponse.json({
      ok: true,
      planSlug: plan.slug,
      paymentMethod: parsed.data.paymentMethod,
      checkoutUrl,
      configured: Boolean(checkoutUrl),
      message: checkoutUrl
        ? "Link de assinatura Cakto gerado com identificação da sua empresa."
        : "Pedido de assinatura registrado. Defina CAKTO_CHECKOUT_URL_* nas variáveis de ambiente para abrir o checkout direto.",
    });
  } catch (err) {
    console.error("[painel/billing POST] erro:", err);
    return NextResponse.json({ error: "checkout_failed" }, { status: 500 });
  }
}
