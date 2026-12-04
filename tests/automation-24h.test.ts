import { describe, expect, it } from "vitest";
import {
  collectConsecutiveCustomerMessages,
  computeAiPauseUntil,
  getDebounceMs,
  isAiTemporarilyPaused,
  shouldYieldToNewerCustomerMessage,
} from "@/lib/whatsapp/automation";

describe("KAIROS Automation 24h (Phone Pause, 4s Debounce & Cron Helpers)", () => {
  it("evaluates temporary AI pause correctly for future, past and null timestamps", () => {
    const now = new Date("2026-12-04T19:00:00Z");
    expect(isAiTemporarilyPaused(null, now)).toBe(false);
    expect(isAiTemporarilyPaused(undefined, now)).toBe(false);
    expect(isAiTemporarilyPaused(new Date("2026-12-04T18:59:59Z"), now)).toBe(false);
    expect(isAiTemporarilyPaused(new Date("2026-12-04T19:30:00Z"), now)).toBe(true);
    expect(isAiTemporarilyPaused("2026-12-04T20:00:00Z", now)).toBe(true);
  });

  it("clamps pause duration between 5 and 1440 minutes and computes exact timestamp", () => {
    const now = new Date("2026-12-04T19:00:00Z");
    expect(computeAiPauseUntil(60, now).toISOString()).toBe("2026-12-04T20:00:00.000Z");
    expect(computeAiPauseUntil(1, now).toISOString()).toBe("2026-12-04T19:05:00.000Z");
    expect(computeAiPauseUntil(9999, now).toISOString()).toBe("2026-12-05T19:00:00.000Z");
  });

  it("yields only when a newer customer message arrived during debounce", () => {
    expect(shouldYieldToNewerCustomerMessage("m1", "m1")).toBe(false);
    expect(shouldYieldToNewerCustomerMessage("m1", null)).toBe(false);
    expect(shouldYieldToNewerCustomerMessage("m1", "m2")).toBe(true);
  });

  it("groups sequential customer burst messages chronologically and stops at AI/human replies or stale messages", () => {
    const base = new Date("2026-12-04T19:00:00Z").getTime();
    const msgs = [
      { id: "0", sender_type: "customer", body: "Mensagem muito antiga", created_at: new Date(base - 300_000) },
      { id: "1", sender_type: "ai", body: "Resposta anterior", created_at: new Date(base - 60_000) },
      { id: "2", sender_type: "customer", body: "Oi", created_at: new Date(base - 4_000) },
      { id: "3", sender_type: "customer", body: "Tudo bem?", created_at: new Date(base - 3_000) },
      { id: "4", sender_type: "customer", body: "Quanto custa a revisão?", created_at: new Date(base - 2_000) },
      { id: "5", sender_type: "customer", body: "Tem vaga amanhã?", created_at: new Date(base) },
    ];

    expect(collectConsecutiveCustomerMessages(msgs)).toBe(
      "Oi\nTudo bem?\nQuanto custa a revisão?\nTem vaga amanhã?",
    );

    const withStaleCustomer = [
      { id: "a", sender_type: "customer", body: "Ontem", created_at: new Date(base - 300_000) },
      { id: "b", sender_type: "customer", body: "Agora", created_at: new Date(base) },
    ];
    expect(collectConsecutiveCustomerMessages(withStaleCustomer, 120_000)).toBe("Agora");
  });

  it("parses and clamps debounce delay safely", () => {
    expect(getDebounceMs("")).toBe(4000);
    expect(getDebounceMs("0")).toBe(0);
    expect(getDebounceMs("3500")).toBe(3500);
    expect(getDebounceMs("999999")).toBe(15000);
  });
});
