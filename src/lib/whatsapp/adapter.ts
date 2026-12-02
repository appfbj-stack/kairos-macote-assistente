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

export interface WhatsAppAdapter {
  readonly provider: WhatsAppProviderId;
  createAndStartSession(sessionName: string): Promise<WhatsAppStatusResult>;
  getQrCode(sessionName: string): Promise<WhatsAppQrResult>;
  getStatus(sessionName: string): Promise<WhatsAppStatusResult>;
  sendText(sessionName: string, toPhone: string, text: string): Promise<{ externalId: string | null }>;
  disconnectSession(sessionName: string): Promise<void>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string | null | undefined): boolean;
}

/**
 * Gera um identificador determinístico e isolado para a sessão do tenant no WAHA GOWS.
 * Prefixo `ka_` impede colisão com sessões do CRM.
 */
export function buildTenantSessionName(tenantId: string): string {
  const digest = crypto.createHash("sha256").update(tenantId).digest("hex").slice(0, 16);
  return `ka_${digest}`;
}
