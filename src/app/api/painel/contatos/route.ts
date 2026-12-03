import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionFromRequest } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { getBrazilPhoneVariants, normalizeWhatsAppPhone } from "@/lib/whatsapp/adapter";
import { syncTenantWhatsAppData } from "@/lib/whatsapp/sync";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const forceSync = req.nextUrl.searchParams.get("sync") === "1";

  try {
    const pool = getPool();
    let syncSummary: { contactsSynced: number; conversationsSynced: number; connected: boolean } | null = null;

    if (forceSync) {
      syncSummary = await syncTenantWhatsAppData(session.tenantId);
    } else if (!q) {
      const checkRes = await pool.query<{ total: string; session_name: string | null }>(
        `SELECT (SELECT COUNT(*) FROM contacts WHERE tenant_id = $1)::text AS total,
                (SELECT session_name FROM whatsapp_sessions WHERE tenant_id = $1 LIMIT 1) AS session_name`,
        [session.tenantId],
      );
      if (Number(checkRes.rows[0]?.total ?? 0) === 0 && process.env.WAHA_GOWS_BASE_URL) {
        syncSummary = await syncTenantWhatsAppData(
          session.tenantId,
          checkRes.rows[0]?.session_name,
        ).catch(() => null);
      }
    }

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
       LIMIT 200`,
      [session.tenantId, q, `%${q}%`],
    );

    return NextResponse.json({ items: res.rows, sync: syncSummary });
  } catch (err) {
    console.error("[painel/contatos GET] erro:", err);
    return NextResponse.json({ error: "failed_to_load_contacts" }, { status: 500 });
  }
}

const startChatSchema = z.union([
  z.object({ contactId: z.string().uuid() }),
  z.object({
    phone: z.string().trim().min(8).max(20),
    name: z.string().trim().max(120).optional(),
  }),
]);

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

  const parsed = startChatSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_contact_request" }, { status: 400 });
  }

  try {
    const pool = getPool();
    let contactId: string | null = null;

    if ("contactId" in parsed.data) {
      const check = await pool.query<{ id: string }>(
        "SELECT id FROM contacts WHERE id = $1 AND tenant_id = $2 LIMIT 1",
        [parsed.data.contactId, session.tenantId],
      );
      contactId = check.rows[0]?.id ?? null;
      if (!contactId) {
        return NextResponse.json({ error: "contact_not_found" }, { status: 404 });
      }
    } else {
      const normalized = normalizeWhatsAppPhone(parsed.data.phone);
      if (!normalized) {
        return NextResponse.json(
          {
            error: "invalid_phone",
            message: "Informe DDD + número (ex: 11999998888 ou 5511999998888).",
          },
          { status: 400 },
        );
      }

      const variants = getBrazilPhoneVariants(normalized);
      const existing = await pool.query<{ id: string }>(
        `SELECT id FROM contacts
         WHERE tenant_id = $1 AND phone = ANY($2::text[])
         LIMIT 1`,
        [session.tenantId, variants.length > 0 ? variants : [normalized]],
      );

      if (existing.rows[0]?.id) {
        contactId = existing.rows[0].id;
        await pool.query(
          `UPDATE contacts
           SET name = CASE WHEN name = '' AND $3 <> '' THEN $3 ELSE name END,
               last_contact_at = now()
           WHERE id = $1 AND tenant_id = $2`,
          [contactId, session.tenantId, parsed.data.name ?? ""],
        );
      } else {
        const upsert = await pool.query<{ id: string }>(
          `INSERT INTO contacts (tenant_id, phone, name, attendance_status)
           VALUES ($1, $2, $3, 'manual')
           ON CONFLICT (tenant_id, phone) DO UPDATE SET
             name = CASE WHEN contacts.name = '' AND EXCLUDED.name <> '' THEN EXCLUDED.name ELSE contacts.name END,
             last_contact_at = now()
           RETURNING id`,
          [session.tenantId, normalized, parsed.data.name ?? ""],
        );
        contactId = upsert.rows[0].id;
      }
    }

    const existingConv = await pool.query<{ id: string }>(
      `SELECT id FROM conversations
       WHERE tenant_id = $1 AND contact_id = $2
       ORDER BY last_message_at DESC
       LIMIT 1`,
      [session.tenantId, contactId],
    );

    if (existingConv.rows[0]?.id) {
      return NextResponse.json({ ok: true, conversationId: existingConv.rows[0].id });
    }

    const created = await pool.query<{ id: string }>(
      `INSERT INTO conversations (tenant_id, contact_id, mode, status, unread_count)
       VALUES ($1, $2, 'human', 'open', 0)
       RETURNING id`,
      [session.tenantId, contactId],
    );

    return NextResponse.json({ ok: true, conversationId: created.rows[0].id }, { status: 201 });
  } catch (err) {
    console.error("[painel/contatos POST] erro:", err);
    return NextResponse.json({ error: "start_chat_failed" }, { status: 500 });
  }
}
