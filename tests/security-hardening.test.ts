import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { signSessionToken, verifySessionToken } from "@/lib/auth/session";
import {
  checkRateLimit,
  clearRateLimitBucketsForTests,
} from "@/lib/security/rate-limit";
import { safeSecretEqual } from "@/lib/security/timing";
import {
  checkTenantAiQuota,
  getTrialQuotaLimits,
  resolveEffectiveQuotaLimits,
} from "@/lib/usage/guard";

function walkRoutes(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkRoutes(full));
    } else if (entry.name === "route.ts") {
      results.push(full);
    }
  }
  return results;
}

describe("KAIROS Security Hardening & 10-Day Trial Token Cap", () => {
  it("caps 10-day trial and pending subscriptions to trial token/message limits and unlocks only when active", () => {
    const escalaPlan = {
      maxMessagesMonth: 15000,
      maxTokensMonth: 8000000,
      maxAgentRunsMonth: 15000,
      maxToolCallsMonth: 30000,
    };
    const trialDefaults = getTrialQuotaLimits({});
    expect(trialDefaults).toEqual({
      maxMessagesMonth: 200,
      maxTokensMonth: 150000,
      maxAgentRunsMonth: 150,
      maxToolCallsMonth: 300,
    });

    // Trial sem assinatura paga e assinatura pending continuam presos ao teto do trial
    expect(resolveEffectiveQuotaLimits(escalaPlan, null, trialDefaults)).toEqual(trialDefaults);
    expect(resolveEffectiveQuotaLimits(escalaPlan, "pending", trialDefaults)).toEqual(trialDefaults);
    expect(resolveEffectiveQuotaLimits(escalaPlan, "late", trialDefaults)).toEqual(trialDefaults);

    // Somente assinatura ativa libera o teto completo do plano contratado
    expect(resolveEffectiveQuotaLimits(escalaPlan, "active", trialDefaults)).toEqual(escalaPlan);
  });

  it("blocks AI execution at 100% of tokens, messages, runs, or toolCalls", () => {
    const limits = getTrialQuotaLimits({});
    expect(
      checkTenantAiQuota(limits, {
        messages: 199,
        tokens: 149999,
        agentRuns: 149,
        toolCalls: 299,
      }),
    ).toEqual({ allowed: true, exceededMetric: null });

    expect(
      checkTenantAiQuota(limits, { messages: 200, tokens: 1000, agentRuns: 10, toolCalls: 0 }),
    ).toEqual({ allowed: false, exceededMetric: "messages" });

    expect(
      checkTenantAiQuota(limits, { messages: 10, tokens: 150000, agentRuns: 10, toolCalls: 0 }),
    ).toEqual({ allowed: false, exceededMetric: "tokens" });

    expect(
      checkTenantAiQuota(limits, { messages: 10, tokens: 1000, agentRuns: 150, toolCalls: 0 }),
    ).toEqual({ allowed: false, exceededMetric: "agentRuns" });

    expect(
      checkTenantAiQuota(limits, { messages: 10, tokens: 1000, agentRuns: 10, toolCalls: 300 }),
    ).toEqual({ allowed: false, exceededMetric: "toolCalls" });
  });

  it("rejects tampered, expired, wrong-secret, and malformed session tokens", () => {
    const secret = "super-test-session-secret-0123456789";
    const token = signSessionToken(
      {
        userId: "user-1",
        tenantId: "tenant-1",
        role: "owner",
        isPlatformAdmin: false,
      },
      { secret, nowSeconds: 1000, ttlSeconds: 60 },
    );

    const valid = verifySessionToken(token, { secret, nowSeconds: 1030 });
    expect(valid?.tenantId).toBe("tenant-1");
    expect(valid?.isPlatformAdmin).toBe(false);

    // Adulteração do payload mantendo assinatura original -> rejeitado
    const [, sig] = token.split(".");
    const tamperedBody = Buffer.from(
      JSON.stringify({
        userId: "user-1",
        tenantId: "tenant-victim",
        role: "owner",
        isPlatformAdmin: true,
        exp: 2000,
      }),
      "utf8",
    ).toString("base64url");
    expect(verifySessionToken(`${tamperedBody}.${sig}`, { secret, nowSeconds: 1030 })).toBeNull();

    // Expirado, segredo errado e malformado -> rejeitados
    expect(verifySessionToken(token, { secret, nowSeconds: 1060 })).toBeNull();
    expect(verifySessionToken(token, { secret: "wrong-secret", nowSeconds: 1030 })).toBeNull();
    expect(verifySessionToken("not-a-valid-token", { secret, nowSeconds: 1030 })).toBeNull();
  });

  it("hashes passwords with unique salts and rejects wrong password or malformed hashes", () => {
    const h1 = hashPassword("SenhaForte123!");
    const h2 = hashPassword("SenhaForte123!");
    expect(h1).not.toBe(h2);
    expect(verifyPassword("SenhaForte123!", h1)).toBe(true);
    expect(verifyPassword("SenhaErrada!", h1)).toBe(false);
    expect(verifyPassword("SenhaForte123!", "malformed-hash")).toBe(false);
  });

  it("compares internal secrets in constant time and rejects empty or mismatched values", () => {
    expect(safeSecretEqual("secret-abc-123", "secret-abc-123")).toBe(true);
    expect(safeSecretEqual("secret-abc-123", "secret-abc-124")).toBe(false);
    expect(safeSecretEqual("secret-abc-123", "short")).toBe(false);
    expect(safeSecretEqual("", "")).toBe(false);
    expect(safeSecretEqual("secret", "")).toBe(false);
  });

  it("enforces in-memory rate limits and resets after the window expires", () => {
    clearRateLimitBucketsForTests();
    const key = "login:ip:1.2.3.4";
    expect(checkRateLimit(key, 3, 60_000, 1000).allowed).toBe(true);
    expect(checkRateLimit(key, 3, 60_000, 2000).allowed).toBe(true);
    expect(checkRateLimit(key, 3, 60_000, 3000)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 58,
    });

    const blocked = checkRateLimit(key, 3, 60_000, 4000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // Após janela expirar (1000 + 60000 = 61000), libera novamente
    expect(checkRateLimit(key, 3, 60_000, 62_000)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterSeconds: 60,
    });
  });

  it("ensures every /api/painel and /api/admin route checks readSessionFromRequest", () => {
    const apiRoot = path.resolve(process.cwd(), "src/app/api");
    const routes = [
      ...walkRoutes(path.join(apiRoot, "painel")),
      ...walkRoutes(path.join(apiRoot, "admin")),
    ];
    expect(routes.length).toBeGreaterThanOrEqual(8);

    for (const file of routes) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `${file} must call readSessionFromRequest`).toContain(
        "readSessionFromRequest",
      );
    }
  });
});
