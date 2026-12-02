import { NextRequest, NextResponse } from "next/server";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();

  try {
    const pool = getPool();
    const res = await pool.query<{
      id: string;
      name: string;
      phone: string;
      interest: string;
      attendance_status: string;
      first_contact_at: Date;
      last_contact_at: Date;
      last_conversation_id: string | null;
      last_message_body: string | null;
    }>(
      `SELECT ct.id, ct.name, ct.phone, ct.interest, ct.attendance_status,
              ct.first_contact_at, ct.last_contact_at,
              lc.id AS last_conversation_id,
              lm.body AS last_message_body
       FROM contacts ct
       LEFT JOIN LATERAL (
         SELECT c.id
         FROM conversations c
         WHERE c.contact_id = ct.id AND c.tenant_id = ct.tenant_id
         ORDER BY c.last_message_at DESC
         LIMIT 1
       ) lc ON true
       LEFT JOIN LATERAL (
         SELECT m.body
         FROM messages m
         WHERE m.conversation_id = lc.id AND m.tenant_id = ct.tenant_id
         ORDER BY m.created_at DESC
         LIMIT 1
       ) lm ON true
       WHERE ct.tenant_id = $1
         AND ($2 = '' OR ct.name ILIKE $3 OR ct.phone ILIKE $3 OR ct.interest ILIKE $3)
       ORDER BY ct.last_contact_at DESC
       LIMIT 100`,
      [session.tenantId, q, `%${q}%`],
    );

    return NextResponse.json({ items: res.rows });
  } catch (err) {
    console.error("[painel/contatos] erro:", err);
    return NextResponse.json({ error: "failed_to_load_contacts" }, { status: 500 });
  }
}
