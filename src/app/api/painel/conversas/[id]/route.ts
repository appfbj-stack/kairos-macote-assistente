import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { loadTenantRuntimeContext } from "@/lib/tenant-context";
import { assertSameTenant, TenantIsolationError } from "@/lib/security/tenant-scope";
import { WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";
import { buildTenantSessionName } from "@/lib/whatsapp/adapter";

export const dynamic = "force-dynamic";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assume_human") }),
  z.object({ action: z.literal("return_ai") }),
  z.object({ action: z.literal("close") }),
  z.object({
    action: z.literal("send_manual"),
    text: z.string().trim().min(1).max(2000),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id: conversationId } = await context.params;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  }

  try {
    const ctx = await loadTenantRuntimeContext(session.tenantId, session.userId);
    if (!ctx) {
      return NextResponse.json({ error: "tenant_not_found" }, { status: 404 });
    }

    const pool = getPool();
    const convRes = await pool.query<{
      id: string;
      tenant_id: string;
      contact_id: string;
      contact_phone: string;
    }>(
      `SELECT c.id, c.tenant_id, c.contact_id, ct.phone AS contact_phone
       FROM conversations c
       JOIN contacts ct ON ct.id = c.contact_id AND ct.tenant_id = c.tenant_id
       WHERE c.id = $1 AND c.tenant_id = $2
       LIMIT 1`,
      [conversationId, session.tenantId],
    );

    const conv = convRes.rows[0];
    if (!conv) {
      return NextResponse.json({ error: "conversation_not_found" }, { status: 404 });
    }

    assertSameTenant(session.tenantId, conv.tenant_id);

    const payload = parsed.data;
    if (payload.action === "assume_human") {
      await pool.query(
        `UPDATE conversations
         SET mode = 'human', status = 'pending_human', unread_count = 0, ai_paused_until = NULL
         WHERE id = $1 AND tenant_id = $2`,
        [conversationId, session.tenantId],
      );
      return NextResponse.json({ ok: true, mode: "human", status: "pending_human" });
    }

    if (payload.action === "return_ai") {
      await pool.query(
        `UPDATE conversations
         SET mode = 'ai', status = 'open', ai_paused_until = NULL
         WHERE id = $1 AND tenant_id = $2`,
        [conversationId, session.tenantId],
      );
      return NextResponse.json({ ok: true, mode: "ai", status: "open" });
    }

    if (payload.action === "close") {
      await pool.query(
        `UPDATE conversations
         SET status = 'closed'
         WHERE id = $1 AND tenant_id = $2`,
        [conversationId, session.tenantId],
      );
      return NextResponse.json({ ok: true, status: "closed" });
    }

    // send_manual
    if (!ctx.access.whatsappAllowed) {
      return NextResponse.json(
        {
          error: "billing_required",
          message: "Seu período gratuito terminou ou a conta está suspensa. Regularize na aba Plano.",
        },
        { status: 402 },
      );
    }

    const sessionName = ctx.whatsappSessionName || buildTenantSessionName(session.tenantId);
    const waha = new WahaGowsAdapter();

    const waStatus = await waha.getStatus(sessionName);
    if (waStatus.status !== "connected") {
      await pool.query(
        "UPDATE whatsapp_sessions SET status = $2, updated_at = now() WHERE tenant_id = $1",
        [session.tenantId, waStatus.status],
      );
      return NextResponse.json(
        {
          error: "whatsapp_disconnected",
          message:
            "Seu WhatsApp não está conectado no momento. Abra Conta e Plano e reconecte pelo QR Code.",
        },
        { status: 409 },
      );
    }

    let sent: { externalId: string | null };
    try {
      sent = await waha.sendText(sessionName, conv.contact_phone, payload.text);
    } catch (sendErr) {
      const rawMsg = sendErr instanceof Error ? sendErr.message : String(sendErr);
      console.error("[painel/conversas/id] falha sendText:", sendErr);
      try {
        await pool.query(
          `INSERT INTO integration_logs (tenant_id, provider, level, message)
           VALUES ($1, 'waha_gows', 'error', $2)`,
          [session.tenantId, rawMsg.slice(0, 500)],
        );
      } catch {
        // ignore secondary logging failure
      }

      const lowerMsg = rawMsg.toLowerCase();
      const friendlyMessage =
        lowerMsg.includes("not registered") ||
        lowerMsg.includes("not on whatsapp") ||
        lowerMsg.includes("no lid") ||
        lowerMsg.includes("404") ||
        lowerMsg.includes("invalid")
          ? "Este número não foi encontrado no WhatsApp. Confira DDI + DDD + número (ex: 5511999998888)."
          : `Não foi possível enviar pelo WhatsApp agora. Detalhe: ${rawMsg.slice(0, 140)}`;

      return NextResponse.json(
        { error: "whatsapp_send_failed", message: friendlyMessage },
        { status: 502 },
      );
    }

    await pool.query(
      `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
       VALUES ($1, $2, 'human', $3, $4)`,
      [session.tenantId, conversationId, payload.text, sent.externalId],
    );

    await pool.query(
      `UPDATE conversations
       SET mode = 'human', status = 'open', last_message_at = now()
       WHERE id = $1 AND tenant_id = $2`,
      [conversationId, session.tenantId],
    );

    return NextResponse.json({ ok: true, externalId: sent.externalId });
  } catch (err) {
    if (err instanceof TenantIsolationError) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    console.error("[painel/conversas/id] erro:", err);
    return NextResponse.json({ error: "conversation_action_failed" }, { status: 500 });
  }
}
