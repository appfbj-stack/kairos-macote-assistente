import { NextRequest, NextResponse } from "next/server";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const pool = getPool();
    const convRes = await pool.query<{
      id: string;
      mode: "ai" | "human";
      status: "open" | "pending_human" | "closed";
      unread_count: number;
      last_message_at: Date;
      contact_id: string;
      contact_name: string;
      contact_phone: string;
      contact_interest: string;
    }>(
      `SELECT c.id, c.mode, c.status, c.unread_count, c.last_message_at,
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
