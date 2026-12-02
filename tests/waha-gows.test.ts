import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { buildTenantSessionName } from "@/lib/whatsapp/adapter";
import { WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";

describe("WAHA GOWS adapter & session isolation", () => {
  it("generates isolated deterministic ka_ session names per tenant", () => {
    const s1 = buildTenantSessionName("11111111-1111-1111-1111-111111111111");
    const s2 = buildTenantSessionName("22222222-2222-2222-2222-222222222222");

    expect(s1).toMatch(/^ka_[0-9a-f]{16}$/);
    expect(s2).toMatch(/^ka_[0-9a-f]{16}$/);
    expect(s1).not.toBe(s2);
    expect(s1).toBe(buildTenantSessionName("11111111-1111-1111-1111-111111111111"));
  });

  it("verifies WAHA HMAC-SHA512 webhook signatures strictly", () => {
    const secret = "waha-gows-secret";
    const adapter = new WahaGowsAdapter({
      baseUrl: "http://waha-gows:3000",
      apiKey: "api-key",
      webhookSecret: secret,
    });
    const rawBody = JSON.stringify({ event: "message.any", session: "ka_123" });
    const sig = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");

    expect(adapter.verifyWebhookSignature(rawBody, sig)).toBe(true);
    expect(adapter.verifyWebhookSignature(rawBody, "deadbeef")).toBe(false);
    expect(adapter.verifyWebhookSignature(rawBody, null)).toBe(false);
  });

  it("creates GOWS session, reads status, and sends text via adapter contract", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/sessions")) {
        return new Response(JSON.stringify({ name: "ka_abc", status: "SCAN_QR_CODE" }), { status: 201 });
      }
      if (url.endsWith("/api/sessions/ka_abc")) {
        return new Response(
          JSON.stringify({ name: "ka_abc", status: "WORKING", me: { id: "5515999998888@c.us" }, engine: { engine: "GOWS" } }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/sendText")) {
        return new Response(JSON.stringify({ id: "msg_gows_1" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;

    const adapter = new WahaGowsAdapter({
      baseUrl: "http://waha-gows:3000",
      apiKey: "api-key",
      webhookSecret: "sec",
      fetchImpl: fetchMock,
    });

    const status = await adapter.createAndStartSession("ka_abc");
    expect(status).toEqual({ status: "connected", phoneNumber: "5515999998888", engine: "GOWS" });

    const sent = await adapter.sendText("ka_abc", "5515988887777", "Olá! Sou o KAIROS.");
    expect(sent.externalId).toBe("msg_gows_1");
  });
});
