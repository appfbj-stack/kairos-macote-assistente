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
 * Normaliza um telefone para dígitos E.164 (sem `+`).
 * Se for número brasileiro com 10 ou 11 dígitos (DDD + número sem DDI), prefixa `55`.
 */
export function normalizeWhatsAppPhone(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/\D+/g, "");
  if (digits.length === 10 || digits.length === 11) {
    const ddd = Number(digits.slice(0, 2));
    if (!digits.startsWith("55") && ddd >= 11 && ddd <= 99) {
      return `55${digits}`;
    }
  }
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}

/**
 * Gera variantes brasileiras com e sem o 9º dígito para conciliação de contatos e check-exists.
 */
export function getBrazilPhoneVariants(digits: string): string[] {
  const normalized = normalizeWhatsAppPhone(digits) ?? digits.replace(/\D+/g, "");
  if (!normalized) return [];

  const variants = new Set<string>([normalized]);
  if (normalized.startsWith("55")) {
    if (normalized.length === 13 && normalized[4] === "9") {
      variants.add(`${normalized.slice(0, 4)}${normalized.slice(5)}`);
    } else if (normalized.length === 12) {
      const firstSubDigit = Number(normalized[4]);
      if (firstSubDigit >= 6 && firstSubDigit <= 9) {
        variants.add(`${normalized.slice(0, 4)}9${normalized.slice(4)}`);
      }
    }
  }
  return Array.from(variants);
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

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function extractTextFromWahaPayload(payload: Record<string, unknown>, data: Record<string, unknown> | null): string {
  const directBody = asString(payload.body);
  if (directBody) return directBody;

  const msgLower = asRecord(data?.message);
  const msgUpper = asRecord(data?.Message);
  for (const msg of [msgLower, msgUpper]) {
    if (!msg) continue;
    const conv = asString(msg.conversation);
    if (conv) return conv;
    const extLower = asRecord(msg.extendedTextMessage);
    if (extLower) {
      const extText = asString(extLower.text);
      if (extText) return extText;
    }
    const extUpper = asRecord(msg.ExtendedTextMessage);
    if (extUpper) {
      const extText = asString(extUpper.text);
      if (extText) return extText;
    }
    const imageCap = asString(asRecord(msg.imageMessage)?.caption ?? asRecord(msg.ImageMessage)?.caption);
    if (imageCap) return imageCap;
  }

  return "";
}

/**
 * Extrai telefone real (inclusive de payloads `@lid` do GOWS/Baileys via campos alternativos em `_data`),
 * nome de exibição e texto da mensagem de um payload WAHA.
 */
export function extractWahaPayloadPhone(
  payload: Record<string, unknown> | null | undefined,
  useRecipient: boolean = false,
): { phone: string | null; lid: string | null; displayName: string; text: string } {
  if (!payload || typeof payload !== "object") {
    return { phone: null, lid: null, displayName: "", text: "" };
  }

  const primaryJid = asString(useRecipient ? payload.to : payload.from);
  const lowerPrimary = primaryJid.toLowerCase();
  if (
    lowerPrimary.includes("@g.us") ||
    lowerPrimary.includes("@broadcast") ||
    lowerPrimary.includes("@newsletter") ||
    lowerPrimary === "status@broadcast"
  ) {
    return { phone: null, lid: null, displayName: "", text: "" };
  }

  const data = asRecord(payload._data);
  const key = asRecord(data?.key);
  const info = asRecord(data?.Info);

  const candidates = [
    primaryJid,
    asString(key?.remoteJidAlt),
    asString(key?.participantAlt),
    asString(info?.SenderAlt),
    asString(info?.Chat),
    asString(info?.Sender),
    asString(data?.senderPn),
    asString(data?.chatPn),
    asString(data?.remoteJidAlt),
  ];

  // Se qualquer JID alternativo for de grupo/broadcast/canal, rejeita.
  for (const cand of candidates) {
    const lc = cand.toLowerCase();
    if (lc.includes("@g.us") || lc.includes("@broadcast") || lc.includes("@newsletter")) {
      return { phone: null, lid: null, displayName: "", text: "" };
    }
  }

  let phone: string | null = null;
  for (const cand of candidates) {
    if (!cand) continue;
    const rawExtracted = extractPhoneFromWahaJid(cand);
    const normalized = rawExtracted ? normalizeWhatsAppPhone(rawExtracted) : null;
    if (normalized) {
      phone = normalized;
      break;
    }
  }

  const lid = !phone && lowerPrimary.endsWith("@lid") ? primaryJid : null;
  const displayName =
    asString(data?.notifyName) ||
    asString(data?.pushName) ||
    asString(info?.PushName) ||
    "";
  const text = extractTextFromWahaPayload(payload, data);

  return { phone, lid, displayName, text };
}
