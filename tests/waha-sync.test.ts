import { describe, expect, it, vi } from "vitest";
import { extractPhoneFromWahaJid } from "@/lib/whatsapp/adapter";
import { WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";

describe("WAHA GOWS contact & chat synchronization", () => {
  it("extracts direct WhatsApp phone numbers and rejects groups/broadcasts/channels", () => {
    expect(extractPhoneFromWahaJid("5515999998888@c.us")).toBe("5515999998888");
    expect(extractPhoneFromWahaJid("5515999998888:12@s.whatsapp.net")).toBe("5515999998888");
    expect(extractPhoneFromWahaJid("1203630421@g.us")).toBeNull();
    expect(extractPhoneFromWahaJid("status@broadcast")).toBeNull();
    expect(extractPhoneFromWahaJid("99999@newsletter")).toBeNull();
    expect(extractPhoneFromWahaJid("abc@lid", "+55 (11) 98888-7777")).toBe("5511988887777");
  });

  it("parses contacts and chats from WAHA GOWS endpoints while ignoring groups", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/contacts/all")) {
        return new Response(
          JSON.stringify([
            { id: "5511999991111@c.us", pushname: "Maria Silva" },
            { id: "12036302222@g.us", name: "Grupo da Firma" },
            { id: "status@broadcast", name: "Status" },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/chats/overview")) {
        return new Response(
          JSON.stringify([
            {
              id: "5511999992222@s.whatsapp.net",
              name: "João Oficina",
              lastMessage: {
                id: "msg_101",
                body: "Quanto custa a revisão?",
                fromMe: false,
                timestamp: 1733180000,
              },
            },
            {
              id: "12036303333@g.us",
              name: "Grupo Vendas",
              lastMessage: { id: "msg_g", body: "Oi", fromMe: false, timestamp: 1733180001 },
            },
          ]),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;

    const adapter = new WahaGowsAdapter({
      baseUrl: "http://waha-gows:3000",
      apiKey: "key",
      webhookSecret: "sec",
      fetchImpl: fetchMock,
    });

    const contacts = await adapter.listContacts("ka_tenant1");
    expect(contacts).toEqual([
      { phone: "5511999991111", name: "Maria Silva", chatId: "5511999991111@c.us" },
    ]);

    const chats = await adapter.listChats("ka_tenant1", 20);
    expect(chats).toEqual([
      {
        phone: "5511999992222",
        name: "João Oficina",
        chatId: "5511999992222@s.whatsapp.net",
        lastMessageBody: "Quanto custa a revisão?",
        lastMessageFromMe: false,
        lastMessageId: "msg_101",
        lastMessageTimestamp: 1733180000,
      },
    ]);
  });

  it("registers per-session webhook config when creating a session", async () => {
    let capturedBody: { config?: { webhooks?: Array<{ url: string }> } } = {};
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/sessions")) {
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as {
          config?: { webhooks?: Array<{ url: string }> };
        };
        return new Response(JSON.stringify({ name: "ka_abc" }), { status: 201 });
      }
      return new Response(JSON.stringify({ status: "SCAN_QR_CODE" }), { status: 200 });
    }) as unknown as typeof fetch;

    const adapter = new WahaGowsAdapter({
      baseUrl: "http://waha-gows:3000",
      apiKey: "key",
      webhookSecret: "sec",
      webhookUrl: "http://app:3000/api/webhooks/waha",
      fetchImpl: fetchMock,
    });

    await adapter.createAndStartSession("ka_abc");
    expect(capturedBody.config?.webhooks?.[0]?.url).toBe("http://app:3000/api/webhooks/waha");
  });
});
