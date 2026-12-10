import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";

import {
  buildGoogleCalendarAuthorizeUrl,
  buildGoogleCalendarEventPayload,
  decryptCalendarToken,
  encryptCalendarToken,
  getGoogleCalendarOAuthConfig,
  isBirthdayText,
  normalizeCalendarReturnTo,
  signGoogleCalendarOAuthState,
  syncItemToTenantGoogleCalendar,
  verifyGoogleCalendarOAuthState,
} from "@/lib/calendar/google-calendar";
import {
  isAdminScheduleIntent,
  parseAdminScheduleCommand,
} from "@/lib/intelligence/admin-assistant";

describe("Google Calendar silent sync & phone reminders", () => {
  it("resolves calendar OAuth config reusing GOOGLE_CLIENT_ID/SECRET and default redirect URI", () => {
    expect(getGoogleCalendarOAuthConfig({})).toBeNull();

    const cfg = getGoogleCalendarOAuthConfig({
      GOOGLE_CLIENT_ID: "cid-123",
      GOOGLE_CLIENT_SECRET: "csec-456",
      APP_PUBLIC_URL: "https://assistente.kairostecnologia.cloud/",
    });
    expect(cfg).toEqual({
      clientId: "cid-123",
      clientSecret: "csec-456",
      redirectUri: "https://assistente.kairostecnologia.cloud/api/auth/google/calendar/callback",
    });
    expect(normalizeCalendarReturnTo("assistente")).toBe("/painel/assistente");
    expect(normalizeCalendarReturnTo("qualquer_coisa")).toBe("/painel/operacao");

    const authUrl = new URL(
      buildGoogleCalendarAuthorizeUrl({
        clientId: "cid-123",
        redirectUri: cfg!.redirectUri,
        state: "st-1",
        codeChallenge: "ch-1",
        loginHint: "dono@empresa.com",
      }),
    );
    expect(authUrl.searchParams.get("access_type")).toBe("offline");
    expect(authUrl.searchParams.get("prompt")).toBe("consent select_account");
    expect(authUrl.searchParams.get("include_granted_scopes")).toBe("true");
    expect(authUrl.searchParams.get("scope")).toContain(
      "https://www.googleapis.com/auth/calendar.events",
    );
  });

  it("encrypts/decrypts refresh tokens with AES-256-GCM and rejects tampering", () => {
    const secret = "super-session-secret-64-chars-long-enough";
    const encrypted = encryptCalendarToken("1//0gRefreshTokenXYZ", secret);
    expect(encrypted.startsWith("v1.")).toBe(true);
    expect(decryptCalendarToken(encrypted, secret)).toBe("1//0gRefreshTokenXYZ");

    const parts = encrypted.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3].slice(0, -1)}${parts[3].endsWith("a") ? "b" : "a"}`;
    expect(decryptCalendarToken(tampered, secret)).toBeNull();
    expect(decryptCalendarToken(encrypted, "wrong-secret")).toBeNull();
  });

  it("signs and verifies OAuth calendar state strictly bound to tenant and user", () => {
    const secret = "state-secret-123456";
    const token = signGoogleCalendarOAuthState(
      {
        state: "rnd-state",
        codeVerifier: "ver-123",
        tenantId: "tenant-1",
        userId: "user-1",
        returnTo: "/painel/assistente",
      },
      { secret, nowSeconds: 1000, ttlSeconds: 600 },
    );

    expect(verifyGoogleCalendarOAuthState(token, { secret, nowSeconds: 1200 })).toEqual({
      state: "rnd-state",
      codeVerifier: "ver-123",
      tenantId: "tenant-1",
      userId: "user-1",
      returnTo: "/painel/assistente",
      exp: 1600,
    });
    expect(verifyGoogleCalendarOAuthState(token, { secret, nowSeconds: 1601 })).toBeNull();
  });

  it("builds Google Calendar payload with 1-day (1440m) and 1-hour (60m) phone reminders and yearly recurrence for birthdays", () => {
    const start = new Date("2026-08-15T09:00:00-03:00");
    const regular = buildGoogleCalendarEventPayload({
      title: "Reunião com cliente",
      description: "Alinhar proposta",
      startsAt: start,
    });
    expect(regular.start.timeZone).toBe("America/Sao_Paulo");
    expect(regular.reminders).toEqual({
      useDefault: false,
      overrides: [
        { method: "popup", minutes: 1440 },
        { method: "popup", minutes: 60 },
      ],
    });
    expect(regular.recurrence).toBeUndefined();

    expect(isBirthdayText("Aniversário da Maria")).toBe(true);
    const birthday = buildGoogleCalendarEventPayload({
      title: "Aniversário da Maria",
      startsAt: start,
    });
    expect(birthday.recurrence).toEqual(["RRULE:FREQ=YEARLY"]);
  });

  it("parses birthday commands in admin-assistant as annual appointments", () => {
    expect(isAdminScheduleIntent("Guardar aniversário da Maria dia 15/08 às 09:00")).toBe(true);
    const parsed = parseAdminScheduleCommand(
      "Guardar aniversário da Maria dia 15/08 às 09:00",
      new Date("2026-06-01T12:00:00-03:00"),
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.kind).toBe("appointment");
    expect(parsed?.isAnnualBirthday).toBe(true);
  });

  it("syncs best-effort without throwing even if Google API returns HTTP 500", async () => {
    const prevSecret = process.env.SESSION_SECRET;
    const prevCid = process.env.GOOGLE_CLIENT_ID;
    const prevCsec = process.env.GOOGLE_CLIENT_SECRET;
    process.env.SESSION_SECRET = "unit-test-secret-for-gcal-sync";
    process.env.GOOGLE_CLIENT_ID = "cid-test";
    process.env.GOOGLE_CLIENT_SECRET = "csec-test";

    try {
      const encrypted = encryptCalendarToken("1//refresh-token-abc");
      const queryMock = vi.fn(async (sql: string) => {
        if (sql.includes("FROM google_calendar_connections")) {
          return {
            rows: [{ encrypted_refresh_token: encrypted, calendar_id: "primary", enabled: true }],
          };
        }
        return { rows: [] };
      });
      const fakePool = { query: queryMock } as unknown as Pool;

      const failFetch = vi.fn(async (url: RequestInfo | URL) => {
        if (String(url).includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "ya29.ok" }), { status: 200 });
        }
        return new Response("upstream error", { status: 500 });
      }) as unknown as typeof fetch;

      const res = await syncItemToTenantGoogleCalendar(fakePool, "tenant-1", {
        table: "appointments",
        rowId: "appt-1",
        title: "Consulta",
        startsAt: new Date("2026-10-01T08:00:00-03:00"),
        fetchImpl: failFetch,
      });

      expect(res.synced).toBe(false);
      expect(
        queryMock.mock.calls.some((c) => String(c[0]).includes("SET last_error")),
      ).toBe(true);
    } finally {
      process.env.SESSION_SECRET = prevSecret;
      process.env.GOOGLE_CLIENT_ID = prevCid;
      process.env.GOOGLE_CLIENT_SECRET = prevCsec;
    }
  });
});
