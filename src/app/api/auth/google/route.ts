import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import {
  buildGoogleAuthorizeUrl,
  createPkcePair,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE_NAME,
  OAUTH_STATE_TTL_SECONDS,
  signGoogleOAuthState,
} from "@/lib/auth/google";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function getPublicBaseUrl(req: NextRequest): string {
  return (process.env.APP_PUBLIC_URL ?? req.nextUrl.origin).trim().replace(/\/+$/, "");
}

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("mode") === "signup" ? "signup" : "login";
  const fallback = mode === "signup" ? "/cadastro" : "/entrar";
  const baseUrl = getPublicBaseUrl(req);

  const ip = extractClientIp(req);
  const ipLimit = checkRateLimit(`google_oauth:ip:${ip}`, 30, FIFTEEN_MINUTES_MS);
  if (!ipLimit.allowed) {
    return NextResponse.redirect(`${baseUrl}${fallback}?erro=google_muitas_tentativas`);
  }

  const config = getGoogleOAuthConfig();
  if (!config) {
    return NextResponse.redirect(`${baseUrl}${fallback}?erro=google_indisponivel`);
  }

  const state = crypto.randomBytes(24).toString("hex");
  const { codeVerifier, codeChallenge } = createPkcePair();
  const signedState = signGoogleOAuthState({ state, codeVerifier, mode });

  const authorizeUrl = buildGoogleAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
    codeChallenge,
  });

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, signedState, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: OAUTH_STATE_TTL_SECONDS,
  });
  return res;
}
