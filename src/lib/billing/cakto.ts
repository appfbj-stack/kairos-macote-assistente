import crypto from "node:crypto";

export const CAKTO_TIMESTAMP_TOLERANCE_SECONDS = 15 * 60;

export type CaktoPaymentMethod = "pix_automatico" | "cartao_credito";

export type CaktoNormalizedAction =
  | "activate"
  | "mark_late"
  | "pause"
  | "cancel"
  | "refund"
  | "ignore";

export interface ParsedCaktoEvent {
  eventId: string;
  eventType: string;
  action: CaktoNormalizedAction;
  customerId: string | null;
  customerEmail: string | null;
  customerName: string | null;
  subscriptionId: string | null;
  productId: string | null;
  offerId: string | null;
  paymentMethod: CaktoPaymentMethod | null;
  currentPeriodEnd: Date | null;
}

export interface PlanCatalogEntry {
  id: string;
  slug: string;
  name: string;
  caktoProductId: string | null;
  caktoOfferId: string | null;
}

/**
 * Validação fail-closed da assinatura HMAC-SHA256 da Cakto.
 * Recusa qualquer requisição sem secret, assinatura ou timestamp válido.
 */
export function verifyCaktoSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  timestampHeader: string | null | undefined,
  secret: string | undefined,
  nowMs: number = Date.now(),
): { valid: boolean; reason?: string } {
  const cleanSecret = (secret ?? "").trim();
  if (!cleanSecret) return { valid: false, reason: "missing_webhook_secret" };
  if (!signatureHeader) return { valid: false, reason: "missing_signature_header" };
  if (!timestampHeader) return { valid: false, reason: "missing_timestamp_header" };

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || ts <= 0) {
    return { valid: false, reason: "invalid_timestamp" };
  }

  const nowSec = nowMs / 1000;
  if (Math.abs(nowSec - ts) > CAKTO_TIMESTAMP_TOLERANCE_SECONDS) {
    return { valid: false, reason: "timestamp_out_of_tolerance" };
  }

  const v1Part = signatureHeader
    .split(",")
    .map((part) => part.trim())
    .find((part) => part.startsWith("v1="));
  if (!v1Part) return { valid: false, reason: "missing_v1_signature" };

  const receivedHex = v1Part.slice(3).trim();
  const expectedHex = crypto
    .createHmac("sha256", cleanSecret)
    .update(`${timestampHeader}.${rawBody}`)
    .digest("hex");

  const receivedBuf = Buffer.from(receivedHex, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  if (receivedBuf.length !== expectedBuf.length) {
    return { valid: false, reason: "signature_length_mismatch" };
  }

  return crypto.timingSafeEqual(receivedBuf, expectedBuf)
    ? { valid: true }
    : { valid: false, reason: "signature_mismatch" };
}

function normalizePaymentMethod(raw: unknown): CaktoPaymentMethod | null {
  const val = String(raw ?? "").trim().toLowerCase();
  if (!val) return null;
  if (val.includes("pix")) return "pix_automatico";
  if (val.includes("card") || val.includes("cartao") || val.includes("cartão") || val.includes("credit")) {
    return "cartao_credito";
  }
  return null;
}

function mapAction(eventType: string, status: string): CaktoNormalizedAction {
  if (
    eventType === "subscription_created" ||
    eventType === "subscription_renewed" ||
    eventType === "subscription_resumed" ||
    eventType === "subscription_late_recovered" ||
    eventType === "purchase_approved" ||
    status === "paid" ||
    status === "approved"
  ) {
    return "activate";
  }
  if (eventType === "subscription_renewal_refused" || eventType === "subscription_late") {
    return "mark_late";
  }
  if (eventType === "subscription_paused") {
    return "pause";
  }
  if (eventType === "subscription_canceled" || status === "canceled") {
    return "cancel";
  }
  if (eventType === "refund" || eventType === "chargeback" || status === "refunded") {
    return "refund";
  }
  return "ignore";
}

export function parseCaktoEvent(rawBody: string, body: unknown): ParsedCaktoEvent | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const root = body as Record<string, unknown>;
  const dataRaw = Array.isArray(root.data) ? root.data[0] : (root.data ?? root);
  if (!dataRaw || typeof dataRaw !== "object") return null;
  const data = dataRaw as Record<string, unknown>;

  const eventType = String(root.event ?? root.type ?? data.event ?? "unknown").trim().toLowerCase();
  const status = String(data.status ?? root.status ?? "").trim().toLowerCase();

  const customer =
    data.customer && typeof data.customer === "object"
      ? (data.customer as Record<string, unknown>)
      : {};
  const product =
    data.product && typeof data.product === "object"
      ? (data.product as Record<string, unknown>)
      : {};
  const offer =
    data.offer && typeof data.offer === "object"
      ? (data.offer as Record<string, unknown>)
      : {};

  const fallbackHash = crypto.createHash("sha256").update(rawBody).digest("hex").slice(0, 24);
  const rawEventId = root.event_id ?? root.id ?? data.id;
  const eventId = rawEventId ? `${eventType}:${String(rawEventId)}` : `${eventType}:${fallbackHash}`;

  const periodEndRaw = data.current_period_end ?? data.next_billing_at ?? data.expires_at;
  const periodEnd =
    typeof periodEndRaw === "string" || typeof periodEndRaw === "number"
      ? new Date(periodEndRaw)
      : null;

  return {
    eventId,
    eventType,
    action: mapAction(eventType, status),
    customerId: customer.id ? String(customer.id) : data.customer_id ? String(data.customer_id) : null,
    customerEmail: customer.email ? String(customer.email).trim().toLowerCase() : null,
    customerName: customer.name ? String(customer.name).trim() : null,
    subscriptionId: data.subscription_id
      ? String(data.subscription_id)
      : data.subscription && typeof data.subscription === "object" && (data.subscription as Record<string, unknown>).id
        ? String((data.subscription as Record<string, unknown>).id)
        : null,
    productId: product.id ? String(product.id) : data.product_id ? String(data.product_id) : null,
    offerId: offer.id ? String(offer.id) : data.offer_id ? String(data.offer_id) : null,
    paymentMethod: normalizePaymentMethod(data.paymentMethod ?? data.payment_method ?? root.payment_method),
    currentPeriodEnd: periodEnd && !Number.isNaN(periodEnd.getTime()) ? periodEnd : null,
  };
}

/**
 * Resolve o plano estritamente por `cakto_product_id` ou `cakto_offer_id`
 * (nunca adivinha o plano pelo valor pago).
 */
export function resolvePlanByProductOrOffer(
  plans: readonly PlanCatalogEntry[],
  productId: string | null,
  offerId: string | null,
): PlanCatalogEntry | null {
  if (offerId) {
    const byOffer = plans.find((p) => p.caktoOfferId && p.caktoOfferId === offerId);
    if (byOffer) return byOffer;
  }
  if (productId) {
    const byProduct = plans.find((p) => p.caktoProductId && p.caktoProductId === productId);
    if (byProduct) return byProduct;
  }
  return null;
}
