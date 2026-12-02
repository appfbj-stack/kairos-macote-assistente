import crypto from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  parseCaktoEvent,
  resolvePlanByProductOrOffer,
  verifyCaktoSignature,
  type PlanCatalogEntry,
} from "@/lib/billing/cakto";

function signCakto(rawBody: string, tsSec: number, secret: string): string {
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${tsSec}.${rawBody}`)
    .digest("hex");
  return `v1=${sig}`;
}

describe("Cakto webhook security & subscription parsing", () => {
  const secret = "cakto-test-secret-xyz";

  it("fails closed when secret, signature, or timestamp is missing or expired", () => {
    const body = JSON.stringify({ event: "subscription_renewed" });
    const nowMs = 1_796_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);
    const validSig = signCakto(body, nowSec, secret);

    expect(verifyCaktoSignature(body, validSig, String(nowSec), undefined, nowMs).valid).toBe(false);
    expect(verifyCaktoSignature(body, null, String(nowSec), secret, nowMs).valid).toBe(false);
    expect(verifyCaktoSignature(body, validSig, null, secret, nowMs).valid).toBe(false);
    expect(verifyCaktoSignature(body, "v1=deadbeef", String(nowSec), secret, nowMs).valid).toBe(false);

    const expiredTs = nowSec - 3600;
    const expiredSig = signCakto(body, expiredTs, secret);
    expect(verifyCaktoSignature(body, expiredSig, String(expiredTs), secret, nowMs).valid).toBe(false);

    expect(verifyCaktoSignature(body, validSig, String(nowSec), secret, nowMs).valid).toBe(true);
  });

  it("parses Pix Automático and Cartão de Crédito subscription lifecycle events", () => {
    const pixPayload = {
      id: "evt_pix_1",
      event: "subscription_created",
      data: {
        subscription_id: "sub_999",
        payment_method: "pix_automatico",
        product: { id: "prod_essencial" },
        offer: { id: "off_essencial_pix" },
        customer: { id: "cust_1", email: "Dono@Empresa.com", name: "Carlos" },
      },
    };
    const parsedPix = parseCaktoEvent(JSON.stringify(pixPayload), pixPayload);
    expect(parsedPix?.action).toBe("activate");
    expect(parsedPix?.paymentMethod).toBe("pix_automatico");
    expect(parsedPix?.customerEmail).toBe("dono@empresa.com");
    expect(parsedPix?.eventId).toBe("subscription_created:evt_pix_1");

    const cardLatePayload = {
      id: "evt_card_2",
      event: "subscription_renewal_refused",
      data: {
        subscription_id: "sub_999",
        payment_method: "credit_card",
      },
    };
    const parsedLate = parseCaktoEvent(JSON.stringify(cardLatePayload), cardLatePayload);
    expect(parsedLate?.action).toBe("mark_late");
    expect(parsedLate?.paymentMethod).toBe("cartao_credito");
  });

  it("maps plans strictly by productId or offerId, never by amount", () => {
    const catalog: PlanCatalogEntry[] = [
      { id: "p1", slug: "essencial", name: "Essencial", caktoProductId: "prod_1", caktoOfferId: "off_1" },
      { id: "p2", slug: "profissional", name: "Profissional", caktoProductId: "prod_2", caktoOfferId: "off_2" },
    ];

    expect(resolvePlanByProductOrOffer(catalog, "prod_2", null)?.slug).toBe("profissional");
    expect(resolvePlanByProductOrOffer(catalog, null, "off_1")?.slug).toBe("essencial");
    expect(resolvePlanByProductOrOffer(catalog, "prod_unknown", "off_unknown")).toBeNull();
  });
});
