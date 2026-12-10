import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { readSessionFromRequest } from "@/lib/auth/session";
import {
  encryptCalendarToken,
  exchangeGoogleCalendarCode,
  getGoogleCalendarOAuthConfig,
  GOOGLE_CALENDAR_OAUTH_COOKIE_NAME,
  verifyGoogleCalendarOAuthState,
} from "@/lib/calendar/google-calendar";
import { getPool } from "@/lib/db";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function getPublicBaseUrl(req: NextRequest): string {
  return (process.env.APP_PUBLIC_URL ?? req.nextUrl.origin).trim().replace(/\/+$/, "");
}

function redirectWithClearCookie(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_CALENDAR_OAUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google/calendar",
    maxAge: 0,
  });
  return res;
}

function statesMatch(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
}

export async function GET(req: NextRequest) {
  const baseUrl = getPublicBaseUrl(req);
  const ip = extractClientIp(req);
  const cbLimit = checkRateLimit(`gcal_oauth_cb:ip:${ip}`, 30, FIFTEEN_MINUTES_MS);

  const cookieToken = req.cookies.get(GOOGLE_CALENDAR_OAUTH_COOKIE_NAME)?.value;
  const saved = verifyGoogleCalendarOAuthState(cookieToken);
  const returnTo = saved?.returnTo ?? "/painel/operacao";

  const session = readSessionFromRequest(req);
  if (!session) {
    return redirectWithClearCookie(`${baseUrl}/entrar?erro=google_estado_invalido`);
  }

  if (!cbLimit.allowed) {
    return redirectWithClearCookie(`${baseUrl}${returnTo}?gcal=muitas_tentativas`);
  }

  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return redirectWithClearCookie(`${baseUrl}${returnTo}?gcal=cancelado`);
  }

  const code = (req.nextUrl.searchParams.get("code") ?? "").trim();
  const state = (req.nextUrl.searchParams.get("state") ?? "").trim();
  if (
    !saved ||
    !code ||
    !state ||
    !statesMatch(state, saved.state) ||
    saved.tenantId !== session.tenantId ||
    saved.userId !== session.userId
  ) {
    return redirectWithClearCookie(`${baseUrl}${returnTo}?gcal=estado_invalido`);
  }

  const config = getGoogleCalendarOAuthConfig();
  if (!config) {
    return redirectWithClearCookie(`${baseUrl}${returnTo}?gcal=indisponivel`);
  }

  try {
    const exchanged = await exchangeGoogleCalendarCode({
      code,
      codeVerifier: saved.codeVerifier,
      config,
    });

    const encryptedRefresh = encryptCalendarToken(exchanged.refreshToken);
    const pool = getPool();
    await pool.query(
      `INSERT INTO google_calendar_connections (
         tenant_id, user_id, google_email, calendar_id, encrypted_refresh_token, enabled, last_error, updated_at
       )
       VALUES ($1, $2, $3, 'primary', $4, true, NULL, now())
       ON CONFLICT (tenant_id) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         google_email = CASE
           WHEN EXCLUDED.google_email <> '' THEN EXCLUDED.google_email
           ELSE google_calendar_connections.google_email
         END,
         encrypted_refresh_token = EXCLUDED.encrypted_refresh_token,
         enabled = true,
         last_error = NULL,
         updated_at = now()`,
      [session.tenantId, session.userId, exchanged.email, encryptedRefresh],
    );

    return redirectWithClearCookie(`${baseUrl}${returnTo}?gcal=conectado`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("[auth/google/calendar/callback] falha:", message);
    return redirectWithClearCookie(`${baseUrl}${returnTo}?gcal=falhou`);
  }
}
