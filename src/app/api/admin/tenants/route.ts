import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { TenantIsolationError, assertPlatformAdmin } from "@/lib/security/tenant-scope";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    assertPlatformAdmin(session.isPlatformAdmin);
  } catch (err) {
    if (err instanceof TenantIsolationError) {
      return NextResponse.json({ error: "forbidden_platform_admin_only" }, { status: 403 });
    }
    throw err;
  }

  const pool = getPool();
  const res = await pool.query(
    `SELECT t.id, t.name, t.status, t.trial_starts_at, t.trial_ends_at,
            p.slug AS plan_slug, p.name AS plan_name,
            s.status AS subscription_status, s.payment_method,
            ws.status AS whatsapp_status, ws.phone_number,
            COALESCE(u.tokens_month, 0) AS tokens_month,
            COALESCE(u.runs_month, 0) AS runs_month
     FROM tenants t
     LEFT JOIN plans p ON p.id = t.plan_id
     LEFT JOIN subscriptions s ON s.tenant_id = t.id
     LEFT JOIN whatsapp_sessions ws ON ws.tenant_id = t.id
     LEFT JOIN (
       SELECT tenant_id,
              SUM(prompt_tokens + completion_tokens) AS tokens_month,
              COUNT(*) AS runs_month
       FROM ai_usage_ledger
       WHERE created_at >= date_trunc('month', now())
       GROUP BY tenant_id
     ) u ON u.tenant_id = t.id
     ORDER BY t.created_at DESC
     LIMIT 100`,
  );

  return NextResponse.json({ items: res.rows });
}

const adminActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("block"),
    tenantId: z.string().uuid(),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("unblock"),
    tenantId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("extend_trial"),
    tenantId: z.string().uuid(),
    extraDays: z.number().int().min(1).max(60),
  }),
  z.object({
    action: z.literal("change_plan"),
    tenantId: z.string().uuid(),
    planSlug: z.enum(["basico", "essencial", "profissional", "escala"]),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    assertPlatformAdmin(session.isPlatformAdmin);
  } catch (err) {
    if (err instanceof TenantIsolationError) {
      return NextResponse.json({ error: "forbidden_platform_admin_only" }, { status: 403 });
    }
    throw err;
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = adminActionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_admin_action" }, { status: 400 });
  }

  const pool = getPool();
  const payload = parsed.data;

  if (payload.action === "block") {
    await pool.query(
      `UPDATE tenants
       SET status = 'bloqueado', blocked_reason = $2, updated_at = now()
       WHERE id = $1`,
      [payload.tenantId, payload.reason ?? "Bloqueio administrativo"],
    );
    return NextResponse.json({ ok: true });
  }

  if (payload.action === "unblock") {
    await pool.query(
      `UPDATE tenants
       SET status = 'trial_ativo', blocked_reason = NULL, updated_at = now()
       WHERE id = $1`,
      [payload.tenantId],
    );
    return NextResponse.json({ ok: true });
  }

  if (payload.action === "extend_trial") {
    await pool.query(
      `UPDATE tenants
       SET trial_ends_at = GREATEST(trial_ends_at, now()) + make_interval(days => $2),
           status = CASE WHEN status IN ('trial_expirado', 'cobranca_pendente') THEN 'trial_ativo' ELSE status END,
           updated_at = now()
       WHERE id = $1`,
      [payload.tenantId, payload.extraDays],
    );
    return NextResponse.json({ ok: true });
  }

  const planRes = await pool.query<{ id: string }>(
    "SELECT id FROM plans WHERE slug = $1 LIMIT 1",
    [payload.planSlug],
  );
  if (!planRes.rows[0]) {
    return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
  }

  await pool.query(
    "UPDATE tenants SET plan_id = $2, updated_at = now() WHERE id = $1",
    [payload.tenantId, planRes.rows[0].id],
  );

  return NextResponse.json({ ok: true });
}
