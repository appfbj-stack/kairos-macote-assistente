import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { signSessionToken, verifySessionToken } from "@/lib/auth/session";
import { RolePermissionError, assertAgentRoleCanPerform } from "@/lib/intelligence/client";
import {
  TenantIsolationError,
  assertPlatformAdmin,
  assertSameTenant,
} from "@/lib/security/tenant-scope";
import { checkSimulatorQuota, checkTenantAiQuota } from "@/lib/usage/guard";

describe("Tenant isolation, role boundaries, auth & AI quota guards", () => {
  it("blocks cross-tenant access and non-admin access to admin panel", () => {
    expect(() => assertSameTenant("tenant-a", "tenant-a")).not.toThrow();
    expect(() => assertSameTenant("tenant-a", "tenant-b")).toThrow(TenantIsolationError);
    expect(() => assertSameTenant("tenant-a", null)).toThrow(TenantIsolationError);

    expect(() => assertPlatformAdmin(true)).not.toThrow();
    expect(() => assertPlatformAdmin(false)).toThrow(TenantIsolationError);
  });

  it("prevents final customer attendant agent from performing administrative mutations", () => {
    expect(() => assertAgentRoleCanPerform("customer_attendant", "reply_customer")).not.toThrow();
    expect(() => assertAgentRoleCanPerform("customer_attendant", "handoff_human")).not.toThrow();

    expect(() => assertAgentRoleCanPerform("customer_attendant", "update_config")).toThrow(RolePermissionError);
    expect(() => assertAgentRoleCanPerform("customer_attendant", "change_billing")).toThrow(RolePermissionError);
    expect(() => assertAgentRoleCanPerform("customer_attendant", "disconnect_whatsapp")).toThrow(RolePermissionError);

    expect(() => assertAgentRoleCanPerform("kairos_admin", "update_config")).not.toThrow();
  });

  it("enforces monthly AI usage quotas per plan and landing simulator caps", () => {
    const limits = {
      maxMessagesMonth: 1500,
      maxTokensMonth: 1_500_000,
      maxAgentRunsMonth: 2000,
      maxToolCallsMonth: 3000,
    };

    expect(
      checkTenantAiQuota(limits, { messages: 100, tokens: 50_000, agentRuns: 100, toolCalls: 20 }).allowed,
    ).toBe(true);

    expect(
      checkTenantAiQuota(limits, { messages: 1500, tokens: 50_000, agentRuns: 100, toolCalls: 20 }),
    ).toEqual({ allowed: false, exceededMetric: "messages" });

    expect(
      checkTenantAiQuota(limits, { messages: 100, tokens: 1_500_000, agentRuns: 100, toolCalls: 20 }),
    ).toEqual({ allowed: false, exceededMetric: "tokens" });

    expect(checkSimulatorQuota(9, 10)).toEqual({ allowed: true, remaining: 1 });
    expect(checkSimulatorQuota(10, 10)).toEqual({ allowed: false, remaining: 0 });
  });

  it("hashes passwords securely and signs/verifies session tokens", () => {
    const hash = hashPassword("MinhaSenhaForte123!");
    expect(verifyPassword("MinhaSenhaForte123!", hash)).toBe(true);
    expect(verifyPassword("SenhaErrada", hash)).toBe(false);

    const secret = "session-secret-test";
    const token = signSessionToken(
      { userId: "u1", tenantId: "t1", role: "owner", isPlatformAdmin: false },
      { secret, nowSeconds: 1_000, ttlSeconds: 3600 },
    );
    expect(verifySessionToken(token, { secret, nowSeconds: 2_000 })?.tenantId).toBe("t1");
    expect(verifySessionToken(token, { secret, nowSeconds: 5_000 })).toBeNull();
    expect(verifySessionToken(`${token}tampered`, { secret, nowSeconds: 2_000 })).toBeNull();
  });
});
