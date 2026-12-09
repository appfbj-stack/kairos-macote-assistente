import { describe, expect, it, vi } from "vitest";
import {
  extractPhoneFromWahaJid,
  extractWahaPayloadPhone,
  getBrazilPhoneVariants,
  normalizeWhatsAppPhone,
} from "@/lib/whatsapp/adapter";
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
    let created = false;
    let capturedBody: { config?: { webhooks?: Array<{ url: string }> } } = {};
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/sessions")) {
        created = true;
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as {
          config?: { webhooks?: Array<{ url: string }> };
        };
        return new Response(JSON.stringify({ name: "ka_abc" }), { status: 201 });
      }
      if (!created && url.endsWith("/api/sessions/ka_abc")) {
        return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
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

  it("normalizes Brazilian numbers and generates 9th-digit variants", () => {
    expect(normalizeWhatsAppPhone("15991710080")).toBe("5515991710080");
    expect(normalizeWhatsAppPhone("(11) 98888-7777")).toBe("5511988887777");
    expect(normalizeWhatsAppPhone("5515991710080")).toBe("5515991710080");
    expect(normalizeWhatsAppPhone("12345")).toBeNull();

    expect(getBrazilPhoneVariants("15991710080")).toEqual(["5515991710080", "551591710080"]);
    expect(getBrazilPhoneVariants("551591710080")).toEqual(["551591710080", "5515991710080"]);
  });

  it("extracts real phone, displayName and text from GOWS and Baileys @lid payloads", () => {
    const gowsLid = extractWahaPayloadPhone({
      from: "18486126501991@lid",
      body: "",
      _data: {
        Info: {
          SenderAlt: "5515991710080:2@s.whatsapp.net",
          PushName: "Carlos Sorocaba",
        },
        Message: {
          extendedTextMessage: {
            text: "Olá, gostaria de agendar",
          },
        },
      },
    });
    expect(gowsLid).toEqual({
      phone: "5515991710080",
      lid: null,
      displayName: "Carlos Sorocaba",
      text: "Olá, gostaria de agendar",
    });

    const baileysLid = extractWahaPayloadPhone({
      from: "9988776655@lid",
      body: "Oi tudo bem?",
      _data: {
        notifyName: "Ana Paula",
        key: {
          remoteJidAlt: "5511987654321@s.whatsapp.net",
        },
      },
    });
    expect(baileysLid).toEqual({
      phone: "5511987654321",
      lid: null,
      displayName: "Ana Paula",
      text: "Oi tudo bem?",
    });

    const opaqueLid = extractWahaPayloadPhone({
      from: "7766554433@lid",
      body: "Oi",
    });
    expect(opaqueLid).toEqual({
      phone: null,
      lid: "7766554433@lid",
      displayName: "",
      text: "Oi",
    });
  });

  it("resolves outgoing chatId via check-exists, falls back to @s.whatsapp.net on error, and resolves LIDs", async () => {
    const fetchCheckExists = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/contacts/check-exists")) {
        if (url.includes("phone=5515991710080")) {
          return new Response(
            JSON.stringify({ numberExists: true, chatId: "5515991710080@s.whatsapp.net" }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ numberExists: false }), { status: 200 });
      }
      if (url.endsWith("/api/sendText")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { chatId?: string };
        expect(body.chatId).toBe("5515991710080@s.whatsapp.net");
        return new Response(JSON.stringify({ id: { _serialized: "msg_serialized_1" } }), { status: 201 });
      }
      if (url.includes("/lids/")) {
        return new Response(JSON.stringify({ pn: "5515991710080@s.whatsapp.net" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;

    const adapter = new WahaGowsAdapter({
      baseUrl: "http://waha-gows:3000",
      apiKey: "key",
      webhookSecret: "sec",
      fetchImpl: fetchCheckExists,
    });

    const sent = await adapter.sendText("ka_abc", "15991710080", "Olá!");
    expect(sent.externalId).toBe("msg_serialized_1");

    const lidPhone = await adapter.resolveLidToPhone("ka_abc", "18486126501991@lid");
    expect(lidPhone).toBe("5515991710080");

    // Fallback from @c.us to @s.whatsapp.net when check-exists fails and sendText returns 500
    const sentChats: string[] = [];
    const fetchFallback = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/contacts/check-exists")) {
        return new Response("err", { status: 500 });
      }
      if (url.endsWith("/api/sendText")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { chatId?: string };
        sentChats.push(body.chatId ?? "");
        if (body.chatId?.endsWith("@c.us")) {
          return new Response("no LID found", { status: 500 });
        }
        return new Response(JSON.stringify({ id: "msg_retry_ok" }), { status: 201 });
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;

    const fallbackAdapter = new WahaGowsAdapter({
      baseUrl: "http://waha-gows:3000",
      apiKey: "key",
      webhookSecret: "sec",
      fetchImpl: fetchFallback,
    });

    const retried = await fallbackAdapter.sendText("ka_abc", "5511999991111", "Oi");
    expect(sentChats).toEqual(["5511999991111@c.us", "5511999991111@s.whatsapp.net"]);
    expect(retried.externalId).toBe("msg_retry_ok");
  });
});
