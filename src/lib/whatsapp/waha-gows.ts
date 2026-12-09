import crypto from "node:crypto";
import {
  extractPhoneFromWahaJid,
  extractWahaPayloadPhone,
  getBrazilPhoneVariants,
  normalizeWhatsAppPhone,
  type WhatsAppAdapter,
  type WhatsAppQrResult,
  type WhatsAppSessionState,
  type WhatsAppStatusResult,
  type WhatsAppSyncedChat,
  type WhatsAppSyncedContact,
  type WhatsAppSyncedMessage,
} from "./adapter";

export function extractMessageExternalId(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const obj = json as Record<string, unknown>;
  if (typeof obj.id === "string" && obj.id.trim()) {
    return obj.id.trim();
  }
  if (obj.id && typeof obj.id === "object") {
    const serialized = (obj.id as { _serialized?: unknown; id?: unknown })._serialized ?? (obj.id as { id?: unknown }).id;
    if (typeof serialized === "string" && serialized.trim()) {
      return serialized.trim();
    }
  }
  if (obj.key && typeof obj.key === "object") {
    const keyId = (obj.key as { id?: unknown }).id;
    if (typeof keyId === "string" && keyId.trim()) {
      return keyId.trim();
    }
  }
  return null;
}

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

  private parseSessionPayload(json: {
    status?: string;
    me?: { id?: string };
    engine?: { engine?: string } | string;
  }): WhatsAppStatusResult {
    const phone = json.me?.id ? json.me.id.split("@")[0]?.replace(/\D+/g, "") ?? null : null;
    const engine = typeof json.engine === "string" ? json.engine : json.engine?.engine;
    return {
      status: mapWahaStatus(json.status),
      phoneNumber: phone,
      engine,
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
          events: ["message.any", "message", "message.ack", "session.status"],
          hmac: { key: this.webhookSecret },
        },
      ];
    }

    // Verifica antes se a sessão já existe para evitar 422 desnecessário no WAHA e preservar sessões WORKING.
    const existingRes = await this.fetchFn(
      `${this.baseUrl}/api/sessions/${encodeURIComponent(sessionName)}`,
      { headers: { "X-Api-Key": this.apiKey } },
    );

    if (existingRes.ok) {
      const existingJson = (await existingRes.json()) as {
        status?: string;
        me?: { id?: string };
        engine?: { engine?: string } | string;
      };
      const rawStatus = String(existingJson.status ?? "").toUpperCase();
      if (rawStatus === "WORKING") {
        return this.parseSessionPayload(existingJson);
      }

      await this.fetchFn(
        `${this.baseUrl}/api/sessions/${encodeURIComponent(sessionName)}`,
        {
          method: "PUT",
          headers: this.headers(),
          body: JSON.stringify({ config: sessionConfig }),
        },
      ).catch(() => {});

      if (rawStatus !== "SCAN_QR_CODE" && rawStatus !== "STARTING") {
        await this.fetchFn(
          `${this.baseUrl}/api/sessions/${encodeURIComponent(sessionName)}/start`,
          {
            method: "POST",
            headers: this.headers(),
          },
        );
      }

      return this.getStatus(sessionName);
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
      const errBody = await createRes.text().catch(() => "");
      throw new Error(`WAHA GOWS createSession falhou (${createRes.status}): ${errBody.slice(0, 200)}`);
    }

    if (createRes.status === 409 || createRes.status === 422) {
      const conflictBody = await createRes.text().catch(() => "");
      if (conflictBody.toLowerCase().includes("default")) {
        throw new Error(`WAHA GOWS createSession rejeitou a sessão (${createRes.status}): ${conflictBody.slice(0, 200)}`);
      }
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
    return this.parseSessionPayload(json);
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
        let lidLookups = 0;
        for (const row of rows) {
          const rawId =
            typeof row.id === "object" && row.id !== null
              ? String((row.id as { _serialized?: unknown })._serialized ?? "")
              : String(row.id ?? "");

          const lm =
            row.lastMessage && typeof row.lastMessage === "object"
              ? (row.lastMessage as Record<string, unknown>)
              : null;

          let phone = extractPhoneFromWahaJid(rawId);
          if (!phone && lm) {
            const extracted = extractWahaPayloadPhone(lm, Boolean(lm.fromMe));
            phone = extracted.phone;
          }
          if (!phone && rawId.toLowerCase().endsWith("@lid") && lidLookups < 15) {
            lidLookups += 1;
            phone = await this.resolveLidToPhone(sessionName, rawId);
          }
          if (!phone) continue;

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
            lastMessageId: extractMessageExternalId(lm),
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

  async resolveLidToPhone(sessionName: string, lidJid: string): Promise<string | null> {
    if (!this.baseUrl || !this.apiKey || !lidJid) return null;
    try {
      const res = await this.fetchFn(
        `${this.baseUrl}/api/${encodeURIComponent(sessionName)}/lids/${encodeURIComponent(lidJid)}`,
        {
          headers: { "X-Api-Key": this.apiKey, Accept: "application/json" },
          signal: AbortSignal.timeout(4000),
        },
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { pn?: unknown; phone?: unknown; jid?: unknown };
      const rawCandidate =
        (typeof json.pn === "string" && json.pn) ||
        (typeof json.phone === "string" && json.phone) ||
        (typeof json.jid === "string" && json.jid) ||
        "";
      const extracted = extractPhoneFromWahaJid(rawCandidate);
      return extracted ? normalizeWhatsAppPhone(extracted) ?? extracted : null;
    } catch {
      return null;
    }
  }

  async resolveOutgoingChatId(sessionName: string, toPhone: string): Promise<string> {
    const trimmed = toPhone.trim();
    if (trimmed.includes("@")) {
      return trimmed;
    }

    const normalized = normalizeWhatsAppPhone(trimmed) ?? trimmed.replace(/\D+/g, "");
    const variants = getBrazilPhoneVariants(normalized);

    if (this.baseUrl && this.apiKey) {
      for (const candidate of variants) {
        try {
          const url = `${this.baseUrl}/api/contacts/check-exists?phone=${encodeURIComponent(candidate)}&session=${encodeURIComponent(sessionName)}`;
          const res = await this.fetchFn(url, {
            headers: { "X-Api-Key": this.apiKey, Accept: "application/json" },
            signal: AbortSignal.timeout(4000),
          });
          if (!res.ok) continue;
          const json = (await res.json()) as {
            numberExists?: boolean;
            chatId?: string | null;
            pn?: string | null;
          };
          if (json.numberExists) {
            if (typeof json.chatId === "string" && json.chatId.trim()) {
              return json.chatId.trim();
            }
            if (typeof json.pn === "string" && json.pn.trim()) {
              return json.pn.trim();
            }
            return `${candidate}@s.whatsapp.net`;
          }
        } catch {
          // fall through to next variant or default format
        }
      }
    }

    return `${variants[0] ?? normalized}@c.us`;
  }

  async sendText(
    sessionName: string,
    toPhone: string,
    text: string,
  ): Promise<{ externalId: string | null }> {
    const chatId = await this.resolveOutgoingChatId(sessionName, toPhone);
    const res = await this.fetchFn(`${this.baseUrl}/api/sendText`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ session: sessionName, chatId, text }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      if (
        chatId.endsWith("@c.us") &&
        (res.status === 400 || res.status === 404 || res.status === 422 || res.status === 500)
      ) {
        const altChatId = chatId.replace(/@c\.us$/, "@s.whatsapp.net");
        const retryRes = await this.fetchFn(`${this.baseUrl}/api/sendText`, {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify({ session: sessionName, chatId: altChatId, text }),
        });
        if (retryRes.ok) {
          const retryJson = await retryRes.json().catch(() => ({}));
          return { externalId: extractMessageExternalId(retryJson) };
        }
        const retryErr = await retryRes.text().catch(() => "");
        throw new Error(
          `WAHA GOWS sendText falhou (${retryRes.status}): ${(retryErr || errBody).slice(0, 300)}`,
        );
      }

      throw new Error(`WAHA GOWS sendText falhou (${res.status}): ${errBody.slice(0, 300)}`);
    }

    const json = await res.json().catch(() => ({}));
    return { externalId: extractMessageExternalId(json) };
  }

  /**
   * Baixa mídia exclusivamente do host WAHA configurado (protegido contra SSRF).
   */
  async downloadMedia(
    mediaUrl: string,
  ): Promise<{ buffer: Buffer; mimetype: string } | null> {
    if (!this.baseUrl || !this.apiKey || !mediaUrl) return null;

    let resolvedUrl: string;
    try {
      if (mediaUrl.startsWith("/")) {
        resolvedUrl = `${this.baseUrl}${mediaUrl}`;
      } else {
        const parsed = new URL(mediaUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          return null;
        }
        const baseParsed = new URL(this.baseUrl);
        const allowedHosts = new Set([
          baseParsed.hostname.toLowerCase(),
          "localhost",
          "127.0.0.1",
          "kairos-assistente-waha",
        ]);
        if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
          return null;
        }
        resolvedUrl = `${this.baseUrl}${parsed.pathname}${parsed.search}`;
      }
    } catch {
      return null;
    }

    try {
      const res = await this.fetchFn(resolvedUrl, {
        headers: { "X-Api-Key": this.apiKey },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) return null;

      const arr = await res.arrayBuffer();
      if (arr.byteLength === 0 || arr.byteLength > 10 * 1024 * 1024) {
        return null;
      }

      const mimetype = res.headers.get("content-type") ?? "audio/ogg";
      return {
        buffer: Buffer.from(arr),
        mimetype,
      };
    } catch {
      return null;
    }
  }

  async sendVoice(
    sessionName: string,
    toPhone: string,
    audioBuffer: Buffer,
    mimetype: string,
  ): Promise<{ externalId: string | null }> {
    const chatId = await this.resolveOutgoingChatId(sessionName, toPhone);
    const filename = mimetype.includes("ogg") ? "kairos.ogg" : "kairos.mp3";
    const filePayload = {
      mimetype,
      filename,
      data: audioBuffer.toString("base64"),
    };

    const res = await this.fetchFn(`${this.baseUrl}/api/sendVoice`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ session: sessionName, chatId, file: filePayload }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      if (
        chatId.endsWith("@c.us") &&
        (res.status === 400 || res.status === 404 || res.status === 422 || res.status === 500)
      ) {
        const altChatId = chatId.replace(/@c\.us$/, "@s.whatsapp.net");
        const retryRes = await this.fetchFn(`${this.baseUrl}/api/sendVoice`, {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify({ session: sessionName, chatId: altChatId, file: filePayload }),
        });
        if (retryRes.ok) {
          const retryJson = await retryRes.json().catch(() => ({}));
          return { externalId: extractMessageExternalId(retryJson) };
        }
      }
      throw new Error(`WAHA GOWS sendVoice falhou (${res.status}): ${errBody.slice(0, 300)}`);
    }

    const json = await res.json().catch(() => ({}));
    return { externalId: extractMessageExternalId(json) };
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
    const received = signatureHeader.trim().toLowerCase().replace(/^sha512=/, "");
    const expectedBuf = Buffer.from(expected, "utf8");
    const receivedBuf = Buffer.from(received, "utf8");
    if (expectedBuf.length !== receivedBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }
}
