import crypto from "node:crypto";
import type {
  WhatsAppAdapter,
  WhatsAppQrResult,
  WhatsAppSessionState,
  WhatsAppStatusResult,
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
  fetchImpl?: typeof fetch;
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
  private readonly fetchFn: typeof fetch;

  constructor(config?: Partial<WahaGowsConfig>) {
    this.baseUrl = (config?.baseUrl ?? process.env.WAHA_GOWS_BASE_URL ?? "").trim().replace(/\/+$/, "");
    this.apiKey = (config?.apiKey ?? process.env.WAHA_GOWS_API_KEY ?? "").trim();
    this.webhookSecret = (config?.webhookSecret ?? process.env.WAHA_GOWS_WEBHOOK_SECRET ?? "").trim();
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

    const createRes = await this.fetchFn(`${this.baseUrl}/api/sessions`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        name: sessionName,
        start: true,
        config: {
          ignore: { status: true, groups: true, channels: true },
        },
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

  async sendText(
    sessionName: string,
    toPhone: string,
    text: string,
  ): Promise<{ externalId: string | null }> {
    const digits = toPhone.replace(/\D+/g, "");
    const chatId = `${digits}@c.us`;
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
