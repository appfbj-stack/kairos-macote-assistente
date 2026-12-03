import crypto from "node:crypto";

export type WhatsAppProviderId = "waha_gows" | "meta_cloud";

export type WhatsAppSessionState =
  | "disconnected"
  | "starting"
  | "scan_qr"
  | "connected"
  | "error";

export interface WhatsAppQrResult {
  status: WhatsAppSessionState;
  qrBase64?: string | null;
}

export interface WhatsAppStatusResult {
  status: WhatsAppSessionState;
  phoneNumber?: string | null;
  engine?: string;
}

export interface WhatsAppSyncedContact {
  phone: string;
  name: string;
  chatId: string;
}

export interface WhatsAppSyncedChat {
  phone: string;
  name: string;
  chatId: string;
  lastMessageBody: string | null;
  lastMessageFromMe: boolean;
  lastMessageId: string | null;
  lastMessageTimestamp: number | null;
}

export interface WhatsAppSyncedMessage {
  externalId: string | null;
  fromMe: boolean;
  body: string;
  timestamp: number | null;
}

export interface WhatsAppAdapter {
  readonly provider: WhatsAppProviderId;
  createAndStartSession(sessionName: string): Promise<WhatsAppStatusResult>;
  getQrCode(sessionName: string): Promise<WhatsAppQrResult>;
  getStatus(sessionName: string): Promise<WhatsAppStatusResult>;
  sendText(sessionName: string, toPhone: string, text: string): Promise<{ externalId: string | null }>;
  disconnectSession(sessionName: string): Promise<void>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string | null | undefined): boolean;
  listContacts(sessionName: string): Promise<WhatsAppSyncedContact[]>;
  listChats(sessionName: string, limit?: number): Promise<WhatsAppSyncedChat[]>;
  listChatMessages(sessionName: string, chatId: string, limit?: number): Promise<WhatsAppSyncedMessage[]>;
}

/**
 * Gera um identificador determinístico e isolado para a sessão do tenant no WAHA GOWS.
 * Prefixo `ka_` impede colisão com sessões do CRM.
 */
export function buildTenantSessionName(tenantId: string): string {
  const digest = crypto.createHash("sha256").update(tenantId).digest("hex").slice(0, 16);
  return `ka_${digest}`;
}

/**
 * Extrai o telefone de um JID do WhatsApp apenas para conversas diretas 1:1.
 * Ignora grupos (@g.us), listas de transmissão (@broadcast), status e canais (@newsletter).
 */
export function extractPhoneFromWahaJid(
  jid: string | null | undefined,
  fallbackNumber?: string | null,
): string | null {
  const raw = String(jid ?? "").trim();
  const lower = raw.toLowerCase();

  if (
    lower.includes("@g.us") ||
    lower.includes("@broadcast") ||
    lower.includes("@newsletter") ||
    lower === "status@broadcast"
  ) {
    return null;
  }

  let candidate = "";
  if (raw.includes("@")) {
    const [userPart, domainPart] = raw.split("@");
    const dom = (domainPart ?? "").toLowerCase();
    if (dom === "lid") {
      candidate = String(fallbackNumber ?? "").replace(/\D+/g, "");
    } else if (dom === "c.us" || dom === "s.whatsapp.net") {
      // Remove device suffix like :12 if present
      candidate = (userPart ?? "").split(":")[0].replace(/\D+/g, "");
    } else {
      return null;
    }
  } else {
    candidate = (raw || String(fallbackNumber ?? "")).replace(/\D+/g, "");
  }

  if (candidate.length < 8 || candidate.length > 15) {
    return null;
  }
  return candidate;
}
