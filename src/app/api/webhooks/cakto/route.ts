import { NextRequest, NextResponse } from "next/server";

import {
  parseCaktoEvent,
  resolvePlanByProductOrOffer,
  verifyCaktoSignature,
  type PlanCatalogEntry,
} from "@/lib/billing/cakto";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let rawBody = "";
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ error: "unreadable_body" }, { status: 400 });
  }

  // Fail-closed: recusa sem secret, assinatura ou timestamp válido.
  const sigCheck = verifyCaktoSignature(
    rawBody,
    req.headers.get("x-cakto-signature"),
    req.headers.get("x-cakto-timestamp"),
    process.env.CAKTO_WEBHOOK_SECRET,
  );
  if (!sigCheck.valid) {
    return NextResponse.json({ error: "invalid_signature", reason: sigCheck.reason }, { status: 401 });
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const event = parseCaktoEvent(rawBody, jsonBody);
  if (!event) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Idempotência estrita por event_id
    const insertedEvent = await client.query<{ id: string }>(
      `INSERT INTO cakto_webhook_events (event_id, event_type, signature_valid, payload)
       VALUES ($1, $2, true, $3::jsonb)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING id`,
      [event.eventId, event.eventType, JSON.stringify(jsonBody)],
    );
    if (insertedEvent.rows.length === 0) {
      await client.query("COMMIT");
      return NextResponse.json({ ok: true, duplicate: true });
    }

    // Localiza tenant por assinatura ou e-mail do usuário proprietário
    let tenantId: string | null = null;
    if (event.subscriptionId) {
      const subRes = await client.query<{ tenant_id: string }>(
        "SELECT tenant_id FROM subscriptions WHERE cakto_subscription_id = $1 LIMIT 1",
        [event.subscriptionId],
      );
      tenantId = subRes.rows[0]?.tenant_id ?? null;
    }
    if (!tenantId && event.customerEmail) {
      const userRes = await client.query<{ tenant_id: string }>(
        `SELECT tm.tenant_id
         FROM users u
         JOIN tenant_members tm ON tm.user_id = u.id
         WHERE u.email = $1
         ORDER BY tm.created_at ASC
         LIMIT 1`,
        [event.customerEmail],
      );
      tenantId = userRes.rows[0]?.tenant_id ?? null;
    }

    if (!tenantId) {
      await client.query("COMMIT");
      return NextResponse.json({ ok: true, ignored: "tenant_not_found" });
    }

    if (event.action === "activate") {
      const planRows = await client.query<{
        id: string;
        slug: string;
        name: string;
        cakto_product_id: string | null;
        cakto_offer_id: string | null;
      }>("SELECT id, slug, name, cakto_product_id, cakto_offer_id FROM plans WHERE is_active = true");

      const catalog: PlanCatalogEntry[] = planRows.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        caktoProductId: r.cakto_product_id,
        caktoOfferId: r.cakto_offer_id,
      }));
      const matchedPlan = resolvePlanByProductOrOffer(catalog, event.productId, event.offerId);

      if (matchedPlan) {
        await client.query(
          `INSERT INTO subscriptions (
             tenant_id, plan_id, cakto_customer_id, cakto_subscription_id,
             cakto_product_id, cakto_offer_id, payment_method, status, started_at, current_period_end, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', now(), $8, now())
           ON CONFLICT (tenant_id) DO UPDATE SET
             plan_id = EXCLUDED.plan_id,
             cakto_customer_id = COALESCE(EXCLUDED.cakto_customer_id, subscriptions.cakto_customer_id),
             cakto_subscription_id = COALESCE(EXCLUDED.cakto_subscription_id, subscriptions.cakto_subscription_id),
             cakto_product_id = COALESCE(EXCLUDED.cakto_product_id, subscriptions.cakto_product_id),
             cakto_offer_id = COALESCE(EXCLUDED.cakto_offer_id, subscriptions.cakto_offer_id),
             payment_method = COALESCE(EXCLUDED.payment_method, subscriptions.payment_method),
             status = 'active',
             current_period_end = COALESCE(EXCLUDED.current_period_end, subscriptions.current_period_end),
             updated_at = now()`,
          [
            tenantId,
            matchedPlan.id,
            event.customerId,
            event.subscriptionId,
            event.productId,
            event.offerId,
            event.paymentMethod,
            event.currentPeriodEnd,
          ],
        );

        await client.query(
          `UPDATE tenants
           SET status = 'ativo', plan_id = $2, blocked_reason = NULL, updated_at = now()
           WHERE id = $1`,
          [tenantId, matchedPlan.id],
        );
      }
    } else if (event.action === "mark_late" || event.action === "pause") {
      const subStatus = event.action === "pause" ? "paused" : "late";
      await client.query(
        "UPDATE subscriptions SET status = $2, updated_at = now() WHERE tenant_id = $1",
        [tenantId, subStatus],
      );
      await client.query(
        "UPDATE tenants SET status = 'inadimplente', blocked_reason = $2, updated_at = now() WHERE id = $1",
        [tenantId, event.action === "pause" ? "cakto_paused" : "cakto_renewal_refused"],
      );
    } else if (event.action === "cancel" || event.action === "refund") {
      const subStatus = event.action === "refund" ? "refunded" : "canceled";
      await client.query(
        `UPDATE subscriptions
         SET status = $2, canceled_at = now(), refunded_at = CASE WHEN $2 = 'refunded' THEN now() ELSE refunded_at END, updated_at = now()
         WHERE tenant_id = $1`,
        [tenantId, subStatus],
      );
      await client.query(
        "UPDATE tenants SET status = 'cancelado', blocked_reason = $2, updated_at = now() WHERE id = $1",
        [tenantId, `cakto_${subStatus}`],
      );
    }

    await client.query("COMMIT");
    return NextResponse.json({ ok: true, eventId: event.eventId, action: event.action });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[webhooks/cakto] erro:", err);
    return NextResponse.json({ error: "webhook_processing_failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
