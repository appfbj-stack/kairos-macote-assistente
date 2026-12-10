import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { readSessionFromRequest } from "@/lib/auth/session";
import {
  buildGoogleCalendarAuthorizeUrl,
  createCalendarPkcePair,
  getGoogleCalendarOAuthConfig,
  GOOGLE_CALENDAR_OAUTH_COOKIE_NAME,
  GOOGLE_CALENDAR_STATE_TTL_SECONDS,
  normalizeCalendarReturnTo,
  signGoogleCalendarOAuthState,
} from "@/lib/calendar/google-calendar";
import { getPool } from "@/lib/db";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function getPublicBaseUrl(req: NextRequest): string {
  return (process.env.APP_PUBLIC_URL ?? req.nextUrl.origin).trim().replace(/\/+$/, "");
}

export async function GET(req: NextRequest) {
  const baseUrl = getPublicBaseUrl(req);
  const returnTo = normalizeCalendarReturnTo(req.nextUrl.searchParams.get("from"));

  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.redirect(`${baseUrl}/entrar`);
  }

  const ip = extractClientIp(req);
  const ipLimit = checkRateLimit(`gcal_oauth:ip:${ip}`, 30, FIFTEEN_MINUTES_MS);
  if (!ipLimit.allowed) {
    return NextResponse.redirect(`${baseUrl}${returnTo}?gcal=muitas_tentativas`);
  }

  const config = getGoogleCalendarOAuthConfig();
  if (!config) {
    return NextResponse.redirect(`${baseUrl}${returnTo}?gcal=indisponivel`);
  }

  let loginHint: string | null = null;
  try {
    const userRes = await getPool().query<{ email: string }>(
      "SELECT email FROM users WHERE id = $1 LIMIT 1",
      [session.userId],
    );
    loginHint = userRes.rows[0]?.email ?? null;
  } catch {
    // loginHint é opcional
  }

  const state = crypto.randomBytes(24).toString("hex");
  const { codeVerifier, codeChallenge } = createCalendarPkcePair();
  const signedState = signGoogleCalendarOAuthState({
    state,
    codeVerifier,
    tenantId: session.tenantId,
    userId: session.userId,
    returnTo,
  });

  const authorizeUrl = buildGoogleCalendarAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
    codeChallenge,
    loginHint,
  });

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set(GOOGLE_CALENDAR_OAUTH_COOKIE_NAME, signedState, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google/calendar",
    maxAge: GOOGLE_CALENDAR_STATE_TTL_SECONDS,
  });
  return res;
}
