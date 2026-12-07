import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { hashPassword } from "@/lib/auth/password";
import { attachSessionCookie, signSessionToken } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { createTrialWindow } from "@/lib/lifecycle";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { buildTenantSessionName } from "@/lib/whatsapp/adapter";

export const dynamic = "force-dynamic";

const ONE_HOUR_MS = 60 * 60 * 1000;

const signupSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  companyName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
});

function buildSlug(companyName: string): string {
  const base = companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "empresa"}-${suffix}`;
}

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation_error", issues: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const ip = extractClientIp(req);
  const ipLimit = checkRateLimit(`signup:ip:${ip}`, 5, ONE_HOUR_MS);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "too_many_signups" },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } },
    );
  }

  const email = parsed.data.email.toLowerCase();
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const existing = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [email],
    );
    if (existing.rows.length > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "email_already_registered" }, { status: 409 });
    }

    const defaultPlan = await client.query<{ id: string }>(
      "SELECT id FROM plans WHERE is_active = true ORDER BY sort_order ASC LIMIT 1",
    );
    const planId = defaultPlan.rows[0]?.id ?? null;

    const { trialStartsAt, trialEndsAt } = createTrialWindow();
    const tenantRes = await client.query<{ id: string }>(
      `INSERT INTO tenants (name, slug, status, plan_id, trial_starts_at, trial_ends_at)
       VALUES ($1, $2, 'trial_ativo', $3, $4, $5)
       RETURNING id`,
      [parsed.data.companyName, buildSlug(parsed.data.companyName), planId, trialStartsAt, trialEndsAt],
    );
    const tenantId = tenantRes.rows[0].id;

    const userRes = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [email, hashPassword(parsed.data.password), parsed.data.fullName],
    );
    const userId = userRes.rows[0].id;

    await client.query(
      `INSERT INTO tenant_members (tenant_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [tenantId, userId],
    );

    await client.query(
      `INSERT INTO assistant_configs (tenant_id, company_name)
       VALUES ($1, $2)`,
      [tenantId, parsed.data.companyName],
    );

    await client.query(
      `INSERT INTO whatsapp_sessions (tenant_id, provider, session_name, status)
       VALUES ($1, 'waha_gows', $2, 'disconnected')`,
      [tenantId, buildTenantSessionName(tenantId)],
    );

    await client.query("COMMIT");

    const token = signSessionToken({
      userId,
      tenantId,
      role: "owner",
      isPlatformAdmin: false,
    });

    const res = NextResponse.json(
      {
        ok: true,
        tenantId,
        status: "trial_ativo",
        trialEndsAt: trialEndsAt.toISOString(),
      },
      { status: 201 },
    );
    attachSessionCookie(res, token);
    return res;
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[auth/signup] erro:", err);
    return NextResponse.json({ error: "signup_failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
