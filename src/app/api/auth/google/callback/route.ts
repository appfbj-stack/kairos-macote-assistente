import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import {
  exchangeGoogleCodeForProfile,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE_NAME,
  verifyGoogleOAuthState,
} from "@/lib/auth/google";
import { hashPassword } from "@/lib/auth/password";
import { attachSessionCookie, signSessionToken } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { createTrialWindow } from "@/lib/lifecycle";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { buildTenantSessionName } from "@/lib/whatsapp/adapter";

export const dynamic = "force-dynamic";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

function getPublicBaseUrl(req: NextRequest): string {
  return (process.env.APP_PUBLIC_URL ?? req.nextUrl.origin).trim().replace(/\/+$/, "");
}

function redirectWithClearCookie(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 0,
  });
  return res;
}

function buildTenantSlug(companyName: string): string {
  const base = companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "empresa"}-${suffix}`;
}

function statesMatch(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
}

export async function GET(req: NextRequest) {
  const baseUrl = getPublicBaseUrl(req);
  const ip = extractClientIp(req);
  const cbLimit = checkRateLimit(`google_oauth_cb:ip:${ip}`, 30, FIFTEEN_MINUTES_MS);

  const cookieToken = req.cookies.get(GOOGLE_OAUTH_COOKIE_NAME)?.value;
  const saved = verifyGoogleOAuthState(cookieToken);
  const fallback = saved?.mode === "signup" ? "/cadastro" : "/entrar";

  if (!cbLimit.allowed) {
    return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_muitas_tentativas`);
  }

  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_cancelado`);
  }

  const code = (req.nextUrl.searchParams.get("code") ?? "").trim();
  const state = (req.nextUrl.searchParams.get("state") ?? "").trim();
  if (!saved || !code || !state || !statesMatch(state, saved.state)) {
    return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_estado_invalido`);
  }

  const config = getGoogleOAuthConfig();
  if (!config) {
    return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_indisponivel`);
  }

  let profile;
  try {
    profile = await exchangeGoogleCodeForProfile({
      code,
      codeVerifier: saved.codeVerifier,
      config,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message === "google_email_unverified") {
      return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_email_nao_verificado`);
    }
    console.warn("[auth/google/callback] falha na troca OAuth:", message);
    return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_falhou`);
  }

  const pool = getPool();

  try {
    const existingRes = await pool.query<{
      id: string;
      google_sub: string | null;
      is_platform_admin: boolean;
      tenant_id: string;
      role: "owner" | "member";
    }>(
      `SELECT u.id, u.google_sub, u.is_platform_admin, tm.tenant_id, tm.role
       FROM users u
       JOIN tenant_members tm ON tm.user_id = u.id
       WHERE u.google_sub = $1 OR u.email = $2
       ORDER BY tm.created_at ASC
       LIMIT 1`,
      [profile.sub, profile.email],
    );

    const existing = existingRes.rows[0];
    if (existing) {
      if (existing.google_sub && existing.google_sub !== profile.sub) {
        return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_conflito`);
      }

      if (!existing.google_sub) {
        await pool.query(
          "UPDATE users SET google_sub = $2, updated_at = now() WHERE id = $1",
          [existing.id, profile.sub],
        );
      }

      const token = signSessionToken({
        userId: existing.id,
        tenantId: existing.tenant_id,
        role: existing.role,
        isPlatformAdmin: existing.is_platform_admin,
      });

      const target = existing.is_platform_admin ? "/admin" : "/painel";
      const res = redirectWithClearCookie(`${baseUrl}${target}`);
      attachSessionCookie(res, token);
      return res;
    }

    const signupLimit = checkRateLimit(`signup:ip:${ip}`, 5, ONE_HOUR_MS);
    if (!signupLimit.allowed) {
      return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_muitas_tentativas`);
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const defaultPlan = await client.query<{ id: string }>(
        "SELECT id FROM plans WHERE is_active = true ORDER BY sort_order ASC LIMIT 1",
      );
      const planId = defaultPlan.rows[0]?.id ?? null;

      const { trialStartsAt, trialEndsAt } = createTrialWindow();
      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (name, slug, status, plan_id, trial_starts_at, trial_ends_at)
         VALUES ($1, $2, 'trial_ativo', $3, $4, $5)
         RETURNING id`,
        [
          profile.defaultCompanyName,
          buildTenantSlug(profile.defaultCompanyName),
          planId,
          trialStartsAt,
          trialEndsAt,
        ],
      );
      const tenantId = tenantRes.rows[0].id;

      const randomPasswordHash = hashPassword(crypto.randomBytes(32).toString("hex"));
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, google_sub)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [profile.email, randomPasswordHash, profile.fullName, profile.sub],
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
        [tenantId, profile.defaultCompanyName],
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

      const res = redirectWithClearCookie(`${baseUrl}/painel/assistente`);
      attachSessionCookie(res, token);
      return res;
    } catch (txErr) {
      await client.query("ROLLBACK");
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("[auth/google/callback] erro ao autenticar:", err);
    return redirectWithClearCookie(`${baseUrl}${fallback}?erro=google_falhou`);
  }
}
