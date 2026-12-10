import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import {
  buildGoogleAuthorizeUrl,
  createPkcePair,
  exchangeGoogleCodeForProfile,
  getGoogleOAuthConfig,
  googleErrorMessage,
  isGoogleAuthEnabled,
  signGoogleOAuthState,
  verifyGoogleOAuthState,
} from "@/lib/auth/google";

describe("Google OAuth (Gmail) authentication helpers", () => {
  it("reports disabled when client credentials are missing and computes redirect URI when configured", () => {
    expect(isGoogleAuthEnabled({})).toBe(false);
    expect(getGoogleOAuthConfig({ GOOGLE_CLIENT_ID: "cid-only" })).toBeNull();

    const cfg = getGoogleOAuthConfig({
      GOOGLE_CLIENT_ID: "cid-123",
      GOOGLE_CLIENT_SECRET: "csec-456",
      APP_PUBLIC_URL: "https://assistente.kairostecnologia.cloud/",
    });
    expect(cfg).toEqual({
      clientId: "cid-123",
      clientSecret: "csec-456",
      redirectUri: "https://assistente.kairostecnologia.cloud/api/auth/google/callback",
    });
    expect(isGoogleAuthEnabled({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" })).toBe(true);

    const customCfg = getGoogleOAuthConfig({
      GOOGLE_CLIENT_ID: "cid-123",
      GOOGLE_CLIENT_SECRET: "csec-456",
      GOOGLE_REDIRECT_URI: "https://custom.example.com/callback",
    });
    expect(customCfg?.redirectUri).toBe("https://custom.example.com/callback");
  });

  it("generates valid PKCE S256 pairs and Google authorize URL", () => {
    const { codeVerifier, codeChallenge } = createPkcePair();
    const expectedChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
    expect(codeChallenge).toBe(expectedChallenge);

    const url = new URL(
      buildGoogleAuthorizeUrl({
        clientId: "cid-123",
        redirectUri: "https://assistente.kairostecnologia.cloud/api/auth/google/callback",
        state: "state-xyz",
        codeChallenge,
      }),
    );

    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("client_id")).toBe("cid-123");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("state")).toBe("state-xyz");
    expect(url.searchParams.get("code_challenge")).toBe(codeChallenge);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("signs and strictly verifies OAuth state tokens, rejecting tampering and expiration", () => {
    const secret = "test-session-secret-32-chars-minimum";
    const token = signGoogleOAuthState(
      { state: "abc", codeVerifier: "ver-123", mode: "signup" },
      { secret, nowSeconds: 1000, ttlSeconds: 600 },
    );

    expect(verifyGoogleOAuthState(token, { secret, nowSeconds: 1200 })).toEqual({
      state: "abc",
      codeVerifier: "ver-123",
      mode: "signup",
      exp: 1600,
    });

    const [body, sig] = token.split(".");
    const tampered = `${body}.${sig.slice(0, -1)}${sig.endsWith("a") ? "b" : "a"}`;
    expect(verifyGoogleOAuthState(tampered, { secret, nowSeconds: 1200 })).toBeNull();
    expect(verifyGoogleOAuthState(token, { secret, nowSeconds: 1601 })).toBeNull();
  });

  it("exchanges OAuth code for verified Google profile and rejects unverified emails or failed exchanges", async () => {
    const config = {
      clientId: "cid",
      clientSecret: "csec",
      redirectUri: "https://assistente.kairostecnologia.cloud/api/auth/google/callback",
    };

    const okFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "ya29.token" }), { status: 200 });
      }
      if (url.includes("openidconnect.googleapis.com/v1/userinfo")) {
        return new Response(
          JSON.stringify({
            sub: "google-sub-99",
            email: "Pastor@Gmail.COM ",
            email_verified: true,
            name: "Fernando Borges",
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;

    const profile = await exchangeGoogleCodeForProfile({
      code: "auth-code",
      codeVerifier: "verifier",
      config,
      fetchImpl: okFetch,
    });
    expect(profile).toEqual({
      sub: "google-sub-99",
      email: "pastor@gmail.com",
      fullName: "Fernando Borges",
      defaultCompanyName: "Empresa de Fernando",
    });

    const unverifiedFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "ya29.token" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ sub: "google-sub-99", email: "user@gmail.com", email_verified: false }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    await expect(
      exchangeGoogleCodeForProfile({
        code: "auth-code",
        codeVerifier: "verifier",
        config,
        fetchImpl: unverifiedFetch,
      }),
    ).rejects.toThrow("google_email_unverified");

    const failTokenFetch = vi.fn(async () => new Response("bad", { status: 400 })) as unknown as typeof fetch;
    await expect(
      exchangeGoogleCodeForProfile({
        code: "bad-code",
        codeVerifier: "verifier",
        config,
        fetchImpl: failTokenFetch,
      }),
    ).rejects.toThrow("google_token_exchange_failed:400");

    expect(googleErrorMessage("google_email_nao_verificado")).toContain("verificado");
    expect(googleErrorMessage(null)).toBeNull();
  });
});
