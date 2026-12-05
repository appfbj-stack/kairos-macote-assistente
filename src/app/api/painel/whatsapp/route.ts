import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { loadTenantRuntimeContext } from "@/lib/tenant-context";
import { getVisionCapabilities } from "@/lib/vision/image-provider";
import { getVoiceCapabilities } from "@/lib/voice/audio-provider";
import { buildTenantSessionName } from "@/lib/whatsapp/adapter";
import { WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";
import { syncTenantWhatsAppData } from "@/lib/whatsapp/sync";

export const dynamic = "force-dynamic";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect") }),
  z.object({ action: z.literal("refresh_qr") }),
  z.object({ action: z.literal("sync") }),
  z.object({ action: z.literal("disconnect") }),
  z.object({ action: z.literal("toggle_auto_reply"), enabled: z.boolean() }),
  z.object({ action: z.literal("toggle_voice_reply"), enabled: z.boolean() }),
]);

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const ctx = await loadTenantRuntimeContext(session.tenantId, session.userId);
    if (!ctx) {
      return NextResponse.json({ error: "tenant_not_found" }, { status: 404 });
    }

    const sessionName = ctx.whatsappSessionName || buildTenantSessionName(session.tenantId);
    const pool = getPool();
    let liveStatus = ctx.whatsappStatus;
    let phoneNumber = ctx.whatsappPhone;
    let qrBase64: string | null = null;

    if (process.env.WAHA_GOWS_BASE_URL) {
      try {
        const waha = new WahaGowsAdapter();
        const remote = await waha.getStatus(sessionName);
        liveStatus = remote.status;
        phoneNumber = remote.phoneNumber ?? phoneNumber;

        await pool.query(
          `UPDATE whatsapp_sessions
           SET status = $2,
               phone_number = COALESCE($3, phone_number),
               connected_at = CASE WHEN $2 = 'connected' AND connected_at IS NULL THEN now() ELSE connected_at END,
               updated_at = now()
           WHERE tenant_id = $1`,
          [session.tenantId, liveStatus, phoneNumber],
        );

        if (liveStatus === "scan_qr") {
          const qr = await waha.getQrCode(sessionName);
          qrBase64 = qr.qrBase64 ?? null;
        } else if (liveStatus === "connected") {
          const countRes = await pool.query<{ total: string }>(
            "SELECT COUNT(*)::text AS total FROM contacts WHERE tenant_id = $1",
            [session.tenantId],
          );
          if (Number(countRes.rows[0]?.total ?? 0) === 0) {
            await syncTenantWhatsAppData(session.tenantId, sessionName).catch(() => {});
          }
        }
      } catch (err) {
        console.warn("[painel/whatsapp GET] WAHA status indisponível:", err);
      }
    }

    return NextResponse.json({
      provider: "waha_gows",
      sessionName,
      status: liveStatus,
      phoneNumber,
      qrBase64,
      autoReplyEnabled: ctx.autoReplyEnabled,
      voiceReplyEnabled: ctx.voiceReplyEnabled,
      voiceCapabilities: getVoiceCapabilities(),
      visionCapabilities: getVisionCapabilities(),
      whatsappAllowed: ctx.access.whatsappAllowed,
      billingOnly: ctx.access.billingOnly,
    });
  } catch (err) {
    console.error("[painel/whatsapp GET] erro:", err);
    return NextResponse.json({ error: "failed_to_load_whatsapp" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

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
    const sessionName = ctx.whatsappSessionName || buildTenantSessionName(session.tenantId);
    const waha = new WahaGowsAdapter();
    const payload = parsed.data;

    if (payload.action === "toggle_auto_reply") {
      await pool.query(
        "UPDATE whatsapp_sessions SET auto_reply_enabled = $2, updated_at = now() WHERE tenant_id = $1",
        [session.tenantId, payload.enabled],
      );
      return NextResponse.json({ ok: true, autoReplyEnabled: payload.enabled });
    }

    if (payload.action === "toggle_voice_reply") {
      await pool.query(
        "UPDATE whatsapp_sessions SET voice_reply_enabled = $2, updated_at = now() WHERE tenant_id = $1",
        [session.tenantId, payload.enabled],
      );
      return NextResponse.json({ ok: true, voiceReplyEnabled: payload.enabled });
    }

    if (payload.action === "disconnect") {
      if (process.env.WAHA_GOWS_BASE_URL) {
        await waha.disconnectSession(sessionName);
      }
      await pool.query(
        `UPDATE whatsapp_sessions
         SET status = 'disconnected', phone_number = NULL, updated_at = now()
         WHERE tenant_id = $1`,
        [session.tenantId],
      );
      await pool.query(
        `INSERT INTO integration_logs (tenant_id, provider, level, message)
         VALUES ($1, 'waha_gows', 'info', 'Sessão WhatsApp desconectada pelo usuário.')`,
        [session.tenantId],
      );
      return NextResponse.json({ ok: true, status: "disconnected" });
    }

    if (payload.action === "sync") {
      const summary = await syncTenantWhatsAppData(session.tenantId, sessionName);
      return NextResponse.json({ ok: true, ...summary });
    }

    // connect / refresh_qr
    if (!ctx.access.whatsappAllowed) {
      return NextResponse.json(
        {
          error: "billing_required",
          message: "Seu teste grátis de 10 dias terminou. Ative um plano para conectar o WhatsApp.",
        },
        { status: 402 },
      );
    }

    if (payload.action === "connect") {
      const started = await waha.createAndStartSession(sessionName);
      const qr =
        started.status === "connected"
          ? { status: "connected" as const, qrBase64: null }
          : await waha.getQrCode(sessionName);

      await pool.query(
        `UPDATE whatsapp_sessions
         SET status = $2, phone_number = COALESCE($3, phone_number), last_error = NULL, updated_at = now()
         WHERE tenant_id = $1`,
        [session.tenantId, qr.status, started.phoneNumber ?? null],
      );

      if (qr.status === "connected") {
        await syncTenantWhatsAppData(session.tenantId, sessionName).catch(() => {});
      }

      await pool.query(
        `INSERT INTO integration_logs (tenant_id, provider, level, message)
         VALUES ($1, 'waha_gows', 'info', 'Solicitada conexão WhatsApp / QR Code.')`,
        [session.tenantId],
      );

      return NextResponse.json({
        ok: true,
        status: qr.status,
        qrBase64: qr.qrBase64 ?? null,
        phoneNumber: started.phoneNumber ?? null,
      });
    }

    // refresh_qr
    const qr = await waha.getQrCode(sessionName);
    await pool.query(
      "UPDATE whatsapp_sessions SET status = $2, updated_at = now() WHERE tenant_id = $1",
      [session.tenantId, qr.status],
    );
    if (qr.status === "connected") {
      await syncTenantWhatsAppData(session.tenantId, sessionName).catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      status: qr.status,
      qrBase64: qr.qrBase64 ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao comunicar com WAHA GOWS";
    console.error("[painel/whatsapp POST] erro:", err);
    try {
      await getPool().query(
        `INSERT INTO integration_logs (tenant_id, provider, level, message)
         VALUES ($1, 'waha_gows', 'error', $2)`,
        [session.tenantId, message],
      );
    } catch {
      // ignore secondary log error
    }
    return NextResponse.json({ error: "waha_error", message }, { status: 502 });
  }
}
