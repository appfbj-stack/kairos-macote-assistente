import crypto from "node:crypto";
import type { Pool } from "pg";

export const GOOGLE_CALENDAR_OAUTH_COOKIE_NAME = "ka_gcal_oauth";
export const GOOGLE_CALENDAR_STATE_TTL_SECONDS = 600; // 10 minutos
export const GOOGLE_CALENDAR_SCOPES =
  "https://www.googleapis.com/auth/calendar.events openid email";
export const DEFAULT_CALENDAR_TIMEZONE = "America/Sao_Paulo";
export const DEFAULT_PHONE_REMINDER_MINUTES = [1440, 60] as const;

export interface GoogleCalendarOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface GoogleCalendarOAuthStatePayload {
  state: string;
  codeVerifier: string;
  tenantId: string;
  userId: string;
  returnTo: "/painel/operacao" | "/painel/assistente";
  exp: number;
}

export interface GoogleCalendarEventInput {
  title: string;
  description?: string;
  startsAt: Date;
  endsAt?: Date;
  isAnnualBirthday?: boolean;
  timeZone?: string;
}

export interface GoogleCalendarEventPayload {
  summary: string;
  description?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  reminders: {
    useDefault: false;
    overrides: Array<{ method: "popup"; minutes: number }>;
  };
  recurrence?: string[];
}

export interface TenantGoogleCalendarStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SyncCalendarItemInput {
  table?: "appointments" | "reminders" | "tasks";
  rowId?: string;
  existingGoogleEventId?: string | null;
  title: string;
  description?: string;
  startsAt: Date;
  endsAt?: Date;
  isAnnualBirthday?: boolean;
  fetchImpl?: typeof fetch;
}

function getSigningSecret(explicitSecret?: string): string {
  const secret = (explicitSecret ?? process.env.SESSION_SECRET ?? "").trim();
  if (!secret) {
    throw new Error("SESSION_SECRET não configurada.");
  }
  return secret;
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(`${secret}:gcal`, "utf8").digest();
}

export function getGoogleCalendarOAuthConfig(
  env: Record<string, string | undefined> = process.env,
): GoogleCalendarOAuthConfig | null {
  const clientId = (env.GOOGLE_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GOOGLE_CLIENT_SECRET ?? "").trim();
  if (!clientId || !clientSecret) {
    return null;
  }

  const explicitRedirect = (env.GOOGLE_CALENDAR_REDIRECT_URI ?? "").trim();
  const baseUrl = (env.APP_PUBLIC_URL ?? "https://assistente.kairostecnologia.cloud")
    .trim()
    .replace(/\/+$/, "");

  return {
    clientId,
    clientSecret,
    redirectUri: explicitRedirect || `${baseUrl}/api/auth/google/calendar/callback`,
  };
}

export function isGoogleCalendarConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(getGoogleCalendarOAuthConfig(env));
}

export function encryptCalendarToken(plainToken: string, explicitSecret?: string): string {
  const clean = plainToken.trim();
  if (!clean) {
    throw new Error("Token do Google Calendar vazio.");
  }
  const key = deriveAesKey(getSigningSecret(explicitSecret));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptCalendarToken(
  storedToken: string | undefined | null,
  explicitSecret?: string,
): string | null {
  if (!storedToken) return null;
  const parts = storedToken.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  const [, ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) return null;

  try {
    const key = deriveAesKey(getSigningSecret(explicitSecret));
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const data = Buffer.from(dataB64, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    return decrypted.trim() || null;
  } catch {
    return null;
  }
}

export function createCalendarPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function signGoogleCalendarOAuthState(
  payload: Omit<GoogleCalendarOAuthStatePayload, "exp">,
  options?: { secret?: string; nowSeconds?: number; ttlSeconds?: number },
): string {
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const full: GoogleCalendarOAuthStatePayload = {
    ...payload,
    exp: now + (options?.ttlSeconds ?? GOOGLE_CALENDAR_STATE_TTL_SECONDS),
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret(options?.secret))
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifyGoogleCalendarOAuthState(
  token: string | undefined | null,
  options?: { secret?: string; nowSeconds?: number },
): GoogleCalendarOAuthStatePayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  let secret: string;
  try {
    secret = getSigningSecret(options?.secret);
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
    ) as GoogleCalendarOAuthStatePayload;
    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (
      typeof parsed.state !== "string" ||
      !parsed.state ||
      typeof parsed.codeVerifier !== "string" ||
      !parsed.codeVerifier ||
      typeof parsed.tenantId !== "string" ||
      !parsed.tenantId ||
      typeof parsed.userId !== "string" ||
      !parsed.userId ||
      (parsed.returnTo !== "/painel/operacao" && parsed.returnTo !== "/painel/assistente") ||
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

export function normalizeCalendarReturnTo(
  fromParam: string | null | undefined,
): "/painel/operacao" | "/painel/assistente" {
  return fromParam === "assistente" ? "/painel/assistente" : "/painel/operacao";
}

export function buildGoogleCalendarAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  loginHint?: string | null;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_CALENDAR_SCOPES);
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent select_account");
  url.searchParams.set("include_granted_scopes", "true");
  if (params.loginHint?.trim()) {
    url.searchParams.set("login_hint", params.loginHint.trim());
  }
  return url.toString();
}

function decodeEmailFromIdToken(idToken: unknown): string {
  if (typeof idToken !== "string") return "";
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts[1]) return "";
  try {
    const json = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      email?: unknown;
    };
    return typeof json.email === "string" ? json.email.trim().toLowerCase() : "";
  } catch {
    return "";
  }
}

export async function exchangeGoogleCalendarCode(params: {
  code: string;
  codeVerifier: string;
  config: GoogleCalendarOAuthConfig;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string; refreshToken: string; email: string }> {
  const fetchFn = params.fetchImpl ?? fetch;

  const body = new URLSearchParams({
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
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`google_calendar_token_failed:${tokenRes.status}`);
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    id_token?: unknown;
  };
  const accessToken =
    typeof tokenJson.access_token === "string" ? tokenJson.access_token.trim() : "";
  const refreshToken =
    typeof tokenJson.refresh_token === "string" ? tokenJson.refresh_token.trim() : "";

  if (!accessToken) {
    throw new Error("google_calendar_missing_access_token");
  }
  if (!refreshToken) {
    throw new Error("google_calendar_missing_refresh_token");
  }

  let email = decodeEmailFromIdToken(tokenJson.id_token);
  if (!email) {
    try {
      const infoRes = await fetchFn("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (infoRes.ok) {
        const info = (await infoRes.json()) as { email?: unknown };
        if (typeof info.email === "string") {
          email = info.email.trim().toLowerCase();
        }
      }
    } catch {
      // e-mail é informativo; o refresh_token é o que importa
    }
  }

  return { accessToken, refreshToken, email };
}

export async function refreshGoogleCalendarAccessToken(params: {
  refreshToken: string;
  config: GoogleCalendarOAuthConfig;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchFn = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    client_id: params.config.clientId,
    client_secret: params.config.clientSecret,
    refresh_token: params.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(`google_calendar_refresh_failed:${res.status}`);
  }

  const json = (await res.json()) as { access_token?: unknown };
  const accessToken = typeof json.access_token === "string" ? json.access_token.trim() : "";
  if (!accessToken) {
    throw new Error("google_calendar_refresh_missing_access_token");
  }
  return accessToken;
}

export function isBirthdayText(title: string, description?: string): boolean {
  return /(?:\banivers[áa]rio\b|\bniver\b|\bbirthday\b)/i.test(`${title} ${description ?? ""}`);
}

export function buildGoogleCalendarEventPayload(
  input: GoogleCalendarEventInput,
): GoogleCalendarEventPayload {
  const timeZone = input.timeZone?.trim() || DEFAULT_CALENDAR_TIMEZONE;
  const startMs = input.startsAt.getTime();
  const endsAt =
    input.endsAt && input.endsAt.getTime() > startMs
      ? input.endsAt
      : new Date(startMs + 60 * 60_000);
  const summary = input.title.trim().slice(0, 180) || "Compromisso KAIROS";
  const description = input.description?.trim() || undefined;
  const isBirthday = input.isAnnualBirthday ?? isBirthdayText(summary, description);

  const payload: GoogleCalendarEventPayload = {
    summary,
    start: { dateTime: input.startsAt.toISOString(), timeZone },
    end: { dateTime: endsAt.toISOString(), timeZone },
    reminders: {
      useDefault: false,
      overrides: DEFAULT_PHONE_REMINDER_MINUTES.map((minutes) => ({
        method: "popup" as const,
        minutes,
      })),
    },
  };

  if (description) {
    payload.description = description.slice(0, 1500);
  }
  if (isBirthday) {
    payload.recurrence = ["RRULE:FREQ=YEARLY"];
  }
  return payload;
}

export async function getTenantGoogleCalendarStatus(
  pool: Pool,
  tenantId: string,
): Promise<TenantGoogleCalendarStatus> {
  const configured = isGoogleCalendarConfigured();
  if (!configured) {
    return {
      configured: false,
      connected: false,
      email: null,
      enabled: false,
      lastSyncedAt: null,
      lastError: null,
    };
  }

  try {
    const res = await pool.query<{
      google_email: string;
      enabled: boolean;
      last_synced_at: Date | null;
      last_error: string | null;
    }>(
      `SELECT google_email, enabled, last_synced_at, last_error
       FROM google_calendar_connections
       WHERE tenant_id = $1
       LIMIT 1`,
      [tenantId],
    );
    const row = res.rows[0];
    if (!row) {
      return {
        configured: true,
        connected: false,
        email: null,
        enabled: false,
        lastSyncedAt: null,
        lastError: null,
      };
    }

    return {
      configured: true,
      connected: row.enabled,
      email: row.google_email || null,
      enabled: row.enabled,
      lastSyncedAt: row.last_synced_at ? new Date(row.last_synced_at).toISOString() : null,
      lastError: row.last_error ?? null,
    };
  } catch (err) {
    console.warn("[google-calendar] falha ao consultar status:", err);
    return {
      configured,
      connected: false,
      email: null,
      enabled: false,
      lastSyncedAt: null,
      lastError: null,
    };
  }
}

async function persistGoogleEventIdForRow(
  pool: Pool,
  tenantId: string,
  table: SyncCalendarItemInput["table"],
  rowId: string,
  googleEventId: string,
): Promise<void> {
  if (table === "appointments") {
    await pool.query(
      "UPDATE appointments SET google_event_id = $3, updated_at = now() WHERE id = $1 AND tenant_id = $2",
      [rowId, tenantId, googleEventId],
    );
  } else if (table === "reminders") {
    await pool.query(
      "UPDATE reminders SET google_event_id = $3, updated_at = now() WHERE id = $1 AND tenant_id = $2",
      [rowId, tenantId, googleEventId],
    );
  } else if (table === "tasks") {
    await pool.query(
      "UPDATE tasks SET google_event_id = $3, updated_at = now() WHERE id = $1 AND tenant_id = $2",
      [rowId, tenantId, googleEventId],
    );
  }
}

export async function syncItemToTenantGoogleCalendar(
  pool: Pool,
  tenantId: string,
  item: SyncCalendarItemInput,
): Promise<{ synced: boolean; googleEventId?: string }> {
  const config = getGoogleCalendarOAuthConfig();
  if (!config || Number.isNaN(item.startsAt.getTime())) {
    return { synced: false };
  }

  let connRow: { encrypted_refresh_token: string; calendar_id: string; enabled: boolean } | undefined;
  try {
    const connRes = await pool.query<{
      encrypted_refresh_token: string;
      calendar_id: string;
      enabled: boolean;
    }>(
      `SELECT encrypted_refresh_token, calendar_id, enabled
       FROM google_calendar_connections
       WHERE tenant_id = $1 AND enabled = true
       LIMIT 1`,
      [tenantId],
    );
    connRow = connRes.rows[0];
  } catch (err) {
    console.warn("[google-calendar] falha ao buscar conexão do tenant:", err);
    return { synced: false };
  }

  if (!connRow) {
    return { synced: false };
  }

  const refreshToken = decryptCalendarToken(connRow.encrypted_refresh_token);
  if (!refreshToken) {
    return { synced: false };
  }

  const fetchFn = item.fetchImpl ?? fetch;
  const calendarId = encodeURIComponent(connRow.calendar_id || "primary");

  try {
    const accessToken = await refreshGoogleCalendarAccessToken({
      refreshToken,
      config,
      fetchImpl: fetchFn,
    });
    const payload = buildGoogleCalendarEventPayload({
      title: item.title,
      description: item.description,
      startsAt: item.startsAt,
      endsAt: item.endsAt,
      isAnnualBirthday: item.isAnnualBirthday,
    });

    const isUpdate = Boolean(item.existingGoogleEventId?.trim());
    const endpoint = isUpdate
      ? `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(item.existingGoogleEventId!.trim())}`
      : `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`;

    const res = await fetchFn(endpoint, {
      method: isUpdate ? "PATCH" : "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`google_calendar_event_write_failed:${res.status}`);
    }

    const created = (await res.json()) as { id?: unknown };
    const googleEventId =
      typeof created.id === "string" && created.id.trim()
        ? created.id.trim()
        : item.existingGoogleEventId?.trim() || "";

    if (item.table && item.rowId && googleEventId) {
      await persistGoogleEventIdForRow(pool, tenantId, item.table, item.rowId, googleEventId);
    }

    await pool.query(
      `UPDATE google_calendar_connections
       SET last_synced_at = now(), last_error = NULL, updated_at = now()
       WHERE tenant_id = $1`,
      [tenantId],
    );

    return { synced: true, googleEventId: googleEventId || undefined };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn("[google-calendar] erro ao espelhar evento (falha segura ignorada):", errMsg);
    try {
      await pool.query(
        `UPDATE google_calendar_connections
         SET last_error = $2, updated_at = now()
         WHERE tenant_id = $1`,
        [tenantId, errMsg.slice(0, 300)],
      );
    } catch {
      // ignora erro secundário ao registrar diagnóstico
    }
    return { synced: false };
  }
}

export async function deleteItemFromTenantGoogleCalendar(
  pool: Pool,
  tenantId: string,
  googleEventId: string | null | undefined,
  options?: { fetchImpl?: typeof fetch },
): Promise<boolean> {
  const cleanEventId = googleEventId?.trim();
  const config = getGoogleCalendarOAuthConfig();
  if (!config || !cleanEventId) return false;

  try {
    const connRes = await pool.query<{ encrypted_refresh_token: string; calendar_id: string }>(
      `SELECT encrypted_refresh_token, calendar_id
       FROM google_calendar_connections
       WHERE tenant_id = $1 AND enabled = true
       LIMIT 1`,
      [tenantId],
    );
    const connRow = connRes.rows[0];
    if (!connRow) return false;

    const refreshToken = decryptCalendarToken(connRow.encrypted_refresh_token);
    if (!refreshToken) return false;

    const fetchFn = options?.fetchImpl ?? fetch;
    const accessToken = await refreshGoogleCalendarAccessToken({
      refreshToken,
      config,
      fetchImpl: fetchFn,
    });
    const calendarId = encodeURIComponent(connRow.calendar_id || "primary");

    const res = await fetchFn(
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(cleanEventId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    if (res.ok || res.status === 404 || res.status === 410) {
      return true;
    }
    console.warn(`[google-calendar] falha ao remover evento ${cleanEventId}: HTTP ${res.status}`);
    return false;
  } catch (err) {
    console.warn("[google-calendar] erro ao remover evento (ignorado):", err);
    return false;
  }
}
