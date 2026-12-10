import crypto from "node:crypto";

export const GOOGLE_OAUTH_COOKIE_NAME = "ka_google_oauth";
export const OAUTH_STATE_TTL_SECONDS = 600; // 10 minutos

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface GoogleOAuthStatePayload {
  state: string;
  codeVerifier: string;
  mode: "login" | "signup";
  exp: number;
}

export interface GoogleProfile {
  sub: string;
  email: string;
  fullName: string;
  defaultCompanyName: string;
}

function getOAuthSigningSecret(explicitSecret?: string): string {
  const secret = (explicitSecret ?? process.env.SESSION_SECRET ?? "").trim();
  if (!secret) {
    throw new Error("SESSION_SECRET não configurada.");
  }
  return secret;
}

export function getGoogleOAuthConfig(
  env: Record<string, string | undefined> = process.env,
): GoogleOAuthConfig | null {
  const clientId = (env.GOOGLE_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GOOGLE_CLIENT_SECRET ?? "").trim();
  if (!clientId || !clientSecret) {
    return null;
  }

  const explicitRedirect = (env.GOOGLE_REDIRECT_URI ?? "").trim();
  const baseUrl = (env.APP_PUBLIC_URL ?? "https://assistente.kairostecnologia.cloud")
    .trim()
    .replace(/\/+$/, "");

  return {
    clientId,
    clientSecret,
    redirectUri: explicitRedirect || `${baseUrl}/api/auth/google/callback`,
  };
}

export function isGoogleAuthEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(getGoogleOAuthConfig(env));
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function signGoogleOAuthState(
  payload: Omit<GoogleOAuthStatePayload, "exp">,
  options?: { secret?: string; nowSeconds?: number; ttlSeconds?: number },
): string {
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const full: GoogleOAuthStatePayload = {
    ...payload,
    exp: now + (options?.ttlSeconds ?? OAUTH_STATE_TTL_SECONDS),
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getOAuthSigningSecret(options?.secret))
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifyGoogleOAuthState(
  token: string | undefined | null,
  options?: { secret?: string; nowSeconds?: number },
): GoogleOAuthStatePayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  let secret: string;
  try {
    secret = getOAuthSigningSecret(options?.secret);
  } catch {
    return null;
  }

  const expectedSig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as GoogleOAuthStatePayload;
    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (
      typeof parsed.state !== "string" ||
      !parsed.state ||
      typeof parsed.codeVerifier !== "string" ||
      !parsed.codeVerifier ||
      (parsed.mode !== "login" && parsed.mode !== "signup") ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= now
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("access_type", "online");
  return url.toString();
}

export async function exchangeGoogleCodeForProfile(params: {
  code: string;
  codeVerifier: string;
  config: GoogleOAuthConfig;
  fetchImpl?: typeof fetch;
}): Promise<GoogleProfile> {
  const fetchFn = params.fetchImpl ?? fetch;

  const tokenBody = new URLSearchParams({
    code: params.code,
    client_id: params.config.clientId,
    client_secret: params.config.clientSecret,
    redirect_uri: params.config.redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenBody.toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`google_token_exchange_failed:${tokenRes.status}`);
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: unknown };
  const accessToken =
    typeof tokenJson.access_token === "string" ? tokenJson.access_token.trim() : "";
  if (!accessToken) {
    throw new Error("google_missing_access_token");
  }

  const userInfoRes = await fetchFn("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!userInfoRes.ok) {
    throw new Error(`google_userinfo_failed:${userInfoRes.status}`);
  }

  const info = (await userInfoRes.json()) as {
    sub?: unknown;
    email?: unknown;
    email_verified?: unknown;
    name?: unknown;
    given_name?: unknown;
  };

  const sub = typeof info.sub === "string" ? info.sub.trim() : "";
  const email = typeof info.email === "string" ? info.email.trim().toLowerCase() : "";
  if (!sub || !email) {
    throw new Error("google_invalid_profile");
  }
  if (info.email_verified !== true) {
    throw new Error("google_email_unverified");
  }

  const rawName =
    (typeof info.name === "string" && info.name.trim()) ||
    (typeof info.given_name === "string" && info.given_name.trim()) ||
    email.split("@")[0] ||
    "Usuário";
  const normalizedName = rawName.trim().slice(0, 120);
  const fullName = normalizedName.length >= 2 ? normalizedName : "Usuário";
  const firstName = fullName.split(/\s+/)[0] || "Minha";
  const defaultCompanyName = `Empresa de ${firstName}`.slice(0, 120);

  return {
    sub,
    email,
    fullName,
    defaultCompanyName,
  };
}

export function googleErrorMessage(code: string | null): string | null {
  switch (code) {
    case "google_indisponivel":
      return "O login com Google ainda não está habilitado neste ambiente.";
    case "google_cancelado":
      return "Login com Google cancelado. Você pode tentar novamente quando quiser.";
    case "google_estado_invalido":
      return "Sua tentativa de login com Google expirou. Tente novamente.";
    case "google_email_nao_verificado":
      return "Sua conta Google precisa estar com o e-mail verificado para entrar.";
    case "google_conflito":
      return "Este e-mail já está vinculado a outra conta Google. Entre com e-mail e senha ou fale com o suporte.";
    case "google_muitas_tentativas":
      return "Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.";
    case "google_falhou":
      return "Não foi possível validar sua conta Google agora. Tente novamente.";
    default:
      return null;
  }
}
