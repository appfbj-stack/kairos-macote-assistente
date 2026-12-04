import { NextRequest, NextResponse } from "next/server";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { syncTenantWhatsAppData } from "@/lib/whatsapp/sync";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const forceSync = req.nextUrl.searchParams.get("sync") === "1";

  try {
    const pool = getPool();

    if (forceSync) {
      await syncTenantWhatsAppData(session.tenantId).catch(() => {});
    } else {
      const checkRes = await pool.query<{ total: string; session_name: string | null }>(
        `SELECT (SELECT COUNT(*) FROM conversations WHERE tenant_id = $1)::text AS total,
                (SELECT session_name FROM whatsapp_sessions WHERE tenant_id = $1 LIMIT 1) AS session_name`,
        [session.tenantId],
      );
      if (Number(checkRes.rows[0]?.total ?? 0) === 0 && process.env.WAHA_GOWS_BASE_URL) {
        await syncTenantWhatsAppData(
          session.tenantId,
          checkRes.rows[0]?.session_name,
        ).catch(() => {});
      }
    }

    const convRes = await pool.query<{
      id: string;
      mode: "ai" | "human";
      status: "open" | "pending_human" | "closed";
      unread_count: number;
      ai_paused_until: Date | null;
      last_message_at: Date;
      contact_id: string;
      contact_name: string;
      contact_phone: string;
      contact_interest: string;
    }>(
      `SELECT c.id, c.mode, c.status, c.unread_count, c.ai_paused_until, c.last_message_at,
              ct.id AS contact_id, ct.name AS contact_name, ct.phone AS contact_phone,
              ct.interest AS contact_interest
       FROM conversations c
       JOIN contacts ct ON ct.id = c.contact_id AND ct.tenant_id = c.tenant_id
       WHERE c.tenant_id = $1
       ORDER BY c.last_message_at DESC
       LIMIT 60`,
      [session.tenantId],
    );

    const selectedId = req.nextUrl.searchParams.get("conversationId") ?? convRes.rows[0]?.id ?? null;

    let messages: Array<{
      id: string;
      sender_type: "customer" | "ai" | "human";
      body: string;
      created_at: Date;
    }> = [];

    if (selectedId) {
      const msgRes = await pool.query<{
        id: string;
        sender_type: "customer" | "ai" | "human";
        body: string;
        created_at: Date;
      }>(
        `SELECT m.id, m.sender_type, m.body, m.created_at
         FROM messages m
         WHERE m.conversation_id = $1 AND m.tenant_id = $2
         ORDER BY m.created_at ASC
         LIMIT 200`,
        [selectedId, session.tenantId],
      );
      messages = msgRes.rows;

      await pool.query(
        `UPDATE conversations
         SET unread_count = 0
         WHERE id = $1 AND tenant_id = $2 AND unread_count > 0`,
        [selectedId, session.tenantId],
      );
    }

    return NextResponse.json({
      conversations: convRes.rows,
      selectedConversationId: selectedId,
      messages,
    });
  } catch (err) {
    console.error("[painel/conversas] erro:", err);
    return NextResponse.json({ error: "failed_to_load_conversations" }, { status: 500 });
  }
}
