import { describe, expect, it } from "vitest";

import {
  FREE_TRIAL_DAYS,
  createTrialWindow,
  evaluateTenantAccess,
} from "@/lib/lifecycle";

describe("10-day free trial & lifecycle control", () => {
  it("creates a 10-day trial window without billing", () => {
    const start = new Date("2026-12-01T12:00:00Z");
    const { trialStartsAt, trialEndsAt } = createTrialWindow(start);
    expect(trialStartsAt.toISOString()).toBe("2026-12-01T12:00:00.000Z");
    const diffDays = (trialEndsAt.getTime() - trialStartsAt.getTime()) / (24 * 60 * 60 * 1000);
    expect(diffDays).toBe(FREE_TRIAL_DAYS);
  });

  it("triggers day-8 warning while keeping AI and WhatsApp active", () => {
    const start = new Date("2026-12-01T12:00:00Z");
    const { trialStartsAt, trialEndsAt } = createTrialWindow(start);
    const day8 = new Date("2026-12-09T12:00:00Z");

    const access = evaluateTenantAccess(
      {
        status: "trial_ativo",
        trialStartsAt,
        trialEndsAt,
        trialDay8NotifiedAt: null,
      },
      day8,
    );

    expect(access.aiAllowed).toBe(true);
    expect(access.whatsappAllowed).toBe(true);
    expect(access.billingOnly).toBe(false);
    expect(access.shouldSendDay8Warning).toBe(true);
    expect(access.daysRemaining).toBe(2);
  });

  it("blocks AI and WhatsApp automatically after 10 days while keeping billing accessible", () => {
    const start = new Date("2026-12-01T12:00:00Z");
    const { trialStartsAt, trialEndsAt } = createTrialWindow(start);
    const after10Days = new Date("2026-12-11T12:00:01Z");

    const access = evaluateTenantAccess(
      {
        status: "trial_ativo",
        trialStartsAt,
        trialEndsAt,
      },
      after10Days,
    );

    expect(access.aiAllowed).toBe(false);
    expect(access.whatsappAllowed).toBe(false);
    expect(access.billingOnly).toBe(true);
    expect(access.effectiveStatus).toBe("trial_expirado");
  });

  it("reactivates immediately when subscription becomes active", () => {
    const start = new Date("2026-12-01T12:00:00Z");
    const { trialStartsAt, trialEndsAt } = createTrialWindow(start);
    const after10Days = new Date("2026-12-15T12:00:00Z");

    const access = evaluateTenantAccess(
      {
        status: "trial_expirado",
        trialStartsAt,
        trialEndsAt,
        subscriptionStatus: "active",
      },
      after10Days,
    );

    expect(access.aiAllowed).toBe(true);
    expect(access.whatsappAllowed).toBe(true);
    expect(access.billingOnly).toBe(false);
    expect(access.effectiveStatus).toBe("ativo");
  });
});
