import crypto from "node:crypto";
import {
  extractPhoneFromWahaJid,
  type WhatsAppAdapter,
  type WhatsAppQrResult,
  type WhatsAppSessionState,
  type WhatsAppStatusResult,
  type WhatsAppSyncedChat,
  type WhatsAppSyncedContact,
  type WhatsAppSyncedMessage,
} from "./adapter";

function mapWahaStatus(rawStatus: string | undefined): WhatsAppSessionState {
  switch (String(rawStatus ?? "").toUpperCase()) {
    case "WORKING":
      return "connected";
    case "SCAN_QR_CODE":
      return "scan_qr";
    case "STARTING":
      return "starting";
    case "FAILED":
      return "error";
    default:
      return "disconnected";
  }
}

export interface WahaGowsConfig {
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  webhookUrl: string;
  fetchImpl?: typeof fetch;
}

function unwrapArray(json: unknown): Record<string, unknown>[] {
  if (Array.isArray(json)) return json as Record<string, unknown>[];
  if (json && typeof json === "object") {
    const obj = json as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data as Record<string, unknown>[];
    if (Array.isArray(obj.items)) return obj.items as Record<string, unknown>[];
    if (Array.isArray(obj.contacts)) return obj.contacts as Record<string, unknown>[];
    if (Array.isArray(obj.chats)) return obj.chats as Record<string, unknown>[];
  }
  return [];
}

/**
 * Adaptador dedicado para WAHA com motor GOWS (`devlikeapro/waha:gows`).
 * Totalmente independente da instância WAHA NOWEB do CRM.
 */
export class WahaGowsAdapter implements WhatsAppAdapter {
  readonly provider = "waha_gows" as const;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly webhookSecret: string;
  private readonly webhookUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(config?: Partial<WahaGowsConfig>) {
    this.baseUrl = (config?.baseUrl ?? process.env.WAHA_GOWS_BASE_URL ?? "").trim().replace(/\/+$/, "");
    this.apiKey = (config?.apiKey ?? process.env.WAHA_GOWS_API_KEY ?? "").trim();
    this.webhookSecret = (config?.webhookSecret ?? process.env.WAHA_GOWS_WEBHOOK_SECRET ?? "").trim();
    this.webhookUrl = (
      config?.webhookUrl ??
      process.env.WAHA_INTERNAL_WEBHOOK_URL ??
      "http://app:3000/api/webhooks/waha"
    ).trim();
    this.fetchFn = config?.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    return {
      "X-Api-Key": this.apiKey,
      "Content-Type": "application/json",
    };
  }

  async createAndStartSession(sessionName: string): Promise<WhatsAppStatusResult> {
    if (!this.baseUrl || !this.apiKey) {
      throw new Error("WAHA_GOWS_BASE_URL ou WAHA_GOWS_API_KEY não configurada.");
    }

    const sessionConfig: Record<string, unknown> = {
      ignore: { status: true, groups: true, channels: true },
    };

    if (this.webhookSecret && this.webhookUrl) {
      sessionConfig.webhooks = [
        {
          url: this.webhookUrl,
          events: ["message.any", "message.ack", "session.status"],
          hmac: { key: this.webhookSecret },
        },
      ];
    }

    const createRes = await this.fetchFn(`${this.baseUrl}/api/sessions`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        name: sessionName,
        start: true,
        config: sessionConfig,
      }),
    });

    if (!createRes.ok && createRes.status !== 409 && createRes.status !== 422) {
      throw new Error(`WAHA GOWS createSession falhou (${createRes.status})`);
    }

    if (createRes.status === 409 || createRes.status === 422) {
      await this.fetchFn(`${this.baseUrl}/api/sessions/${encodeURIComponent(sessionName)}/start`, {
        method: "POST",
        headers: this.headers(),
      });
    }

    return this.getStatus(sessionName);
  }

  async getQrCode(sessionName: string): Promise<WhatsAppQrResult> {
    const status = await this.getStatus(sessionName);
    if (status.status !== "scan_qr") {
      return { status: status.status, qrBase64: null };
    }

    const res = await this.fetchFn(
      `${this.baseUrl}/api/${encodeURIComponent(sessionName)}/auth/qr?format=image`,
      { headers: { "X-Api-Key": this.apiKey, Accept: "application/json" } },
    );
    if (!res.ok) {
      return { status: status.status, qrBase64: null };
    }
    const json = (await res.json()) as { data?: string; mimetype?: string };
    return {
      status: status.status,
      qrBase64: json.data ? `data:${json.mimetype ?? "image/png"};base64,${json.data}` : null,
    };
  }

  async getStatus(sessionName: string): Promise<WhatsAppStatusResult> {
    const res = await this.fetchFn(
      `${this.baseUrl}/api/sessions/${encodeURIComponent(sessionName)}`,
      { headers: { "X-Api-Key": this.apiKey } },
    );
    if (res.status === 404) {
      return { status: "disconnected" };
    }
    if (!res.ok) {
      return { status: "error" };
    }
    const json = (await res.json()) as {
      status?: string;
      me?: { id?: string };
      engine?: { engine?: string } | string;
    };
    const phone = json.me?.id ? json.me.id.split("@")[0]?.replace(/\D+/g, "") ?? null : null;
    const engine = typeof json.engine === "string" ? json.engine : json.engine?.engine;
    return {
      status: mapWahaStatus(json.status),
      phoneNumber: phone,
      engine,
    };
  }

  async listContacts(sessionName: string): Promise<WhatsAppSyncedContact[]> {
    if (!this.baseUrl || !this.apiKey) return [];

    const endpoints = [
      `${this.baseUrl}/api/contacts/all?session=${encodeURIComponent(sessionName)}`,
      `${this.baseUrl}/api/contacts?session=${encodeURIComponent(sessionName)}&limit=200`,
    ];

    for (const url of endpoints) {
      try {
        const res = await this.fetchFn(url, {
          headers: { "X-Api-Key": this.apiKey, Accept: "application/json" },
        });
        if (!res.ok) continue;
        const rows = unwrapArray(await res.json());
        if (rows.length === 0) continue;

        const seen = new Map<string, WhatsAppSyncedContact>();
        for (const row of rows) {
          const id = String(row.id ?? row.jid ?? "");
          const fallbackNumber = typeof row.number === "string" ? row.number : null;
          const phone = extractPhoneFromWahaJid(id, fallbackNumber);
          if (!phone) continue;

          const name = String(row.name ?? row.pushname ?? row.shortName ?? "").trim();
          const prev = seen.get(phone);
          if (!prev || (!prev.name && name)) {
            seen.set(phone, {
              phone,
              name: name || prev?.name || "",
              chatId: id.includes("@") ? id : `${phone}@c.us`,
            });
          }
        }
        return Array.from(seen.values());
      } catch {
        // try next endpoint
      }
    }

    return [];
  }

  async listChats(sessionName: string, limit: number = 50): Promise<WhatsAppSyncedChat[]> {
    if (!this.baseUrl || !this.apiKey) return [];

    const endpoints = [
      `${this.baseUrl}/api/${encodeURIComponent(sessionName)}/chats/overview?limit=${limit}`,
      `${this.baseUrl}/api/${encodeURIComponent(sessionName)}/chats?limit=${limit}`,
      `${this.baseUrl}/api/chats/overview?session=${encodeURIComponent(sessionName)}&limit=${limit}`,
    ];

    for (const url of endpoints) {
      try {
        const res = await this.fetchFn(url, {
          headers: { "X-Api-Key": this.apiKey, Accept: "application/json" },
        });
        if (!res.ok) continue;
        const rows = unwrapArray(await res.json());
        if (rows.length === 0) continue;

        const chats: WhatsAppSyncedChat[] = [];
        for (const row of rows) {
          const rawId =
            typeof row.id === "object" && row.id !== null
              ? String((row.id as { _serialized?: unknown })._serialized ?? "")
              : String(row.id ?? "");
          const phone = extractPhoneFromWahaJid(rawId);
          if (!phone) continue;

          const lm =
            row.lastMessage && typeof row.lastMessage === "object"
              ? (row.lastMessage as Record<string, unknown>)
              : null;

          const lastBody = lm?.body ? String(lm.body).trim() : null;
          const lastTs =
            typeof lm?.timestamp === "number"
              ? lm.timestamp
              : typeof row.timestamp === "number"
                ? row.timestamp
                : null;

          chats.push({
            phone,
            name: String(row.name ?? "").trim(),
            chatId: rawId || `${phone}@c.us`,
            lastMessageBody: lastBody || null,
            lastMessageFromMe: Boolean(lm?.fromMe),
            lastMessageId: lm?.id ? String(lm.id) : null,
            lastMessageTimestamp: lastTs,
          });
        }
        return chats;
      } catch {
        // try next endpoint
      }
    }

    return [];
  }

  async listChatMessages(
    sessionName: string,
    chatId: string,
    limit: number = 15,
  ): Promise<WhatsAppSyncedMessage[]> {
    if (!this.baseUrl || !this.apiKey || !chatId) return [];

    try {
      const res = await this.fetchFn(
        `${this.baseUrl}/api/${encodeURIComponent(sessionName)}/chats/${encodeURIComponent(chatId)}/messages?limit=${limit}`,
        { headers: { "X-Api-Key": this.apiKey, Accept: "application/json" } },
      );
      if (!res.ok) return [];

      const rows = unwrapArray(await res.json());
      const result: WhatsAppSyncedMessage[] = [];
      for (const row of rows) {
        const body = String(row.body ?? "").trim();
        if (!body) continue;
        result.push({
          externalId: row.id ? String(row.id) : null,
          fromMe: Boolean(row.fromMe),
          body,
          timestamp: typeof row.timestamp === "number" ? row.timestamp : null,
        });
      }
      return result;
    } catch {
      return [];
    }
  }

  async sendText(
    sessionName: string,
    toPhone: string,
    text: string,
  ): Promise<{ externalId: string | null }> {
    const digits = toPhone.replace(/\D+/g, "");
    const chatId = toPhone.includes("@") ? toPhone : `${digits}@c.us`;
    const res = await this.fetchFn(`${this.baseUrl}/api/sendText`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ session: sessionName, chatId, text }),
    });
    if (!res.ok) {
      throw new Error(`WAHA GOWS sendText falhou (${res.status})`);
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { externalId: json.id ?? null };
  }

  async disconnectSession(sessionName: string): Promise<void> {
    await this.fetchFn(
      `${this.baseUrl}/api/sessions/${encodeURIComponent(sessionName)}/logout`,
      { method: "POST", headers: this.headers() },
    );
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string | null | undefined): boolean {
    if (!this.webhookSecret || !signatureHeader) return false;
    const expected = crypto
      .createHmac("sha512", this.webhookSecret)
      .update(rawBody)
      .digest("hex");
    const received = signatureHeader.trim().toLowerCase();
    const expectedBuf = Buffer.from(expected, "utf8");
    const receivedBuf = Buffer.from(received, "utf8");
    if (expectedBuf.length !== receivedBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }
}
