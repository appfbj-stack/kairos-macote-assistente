import { getPool } from "@/lib/db";
import { buildTenantSessionName } from "./adapter";
import { WahaGowsAdapter } from "./waha-gows";

export interface WhatsAppSyncSummary {
  connected: boolean;
  status: string;
  phoneNumber: string | null;
  contactsSynced: number;
  conversationsSynced: number;
  messagesSynced: number;
}

function toValidDate(unixSeconds: number | null): Date {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return new Date();
  }
  const ms = unixSeconds > 10_000_000_000 ? unixSeconds : unixSeconds * 1000;
  return new Date(ms);
}

/**
 * Sincroniza contatos, conversas recentes e últimas mensagens de uma sessão WAHA GOWS
 * exclusivamente para o `tenantId` informado.
 */
export async function syncTenantWhatsAppData(
  tenantId: string,
  explicitSessionName?: string | null,
): Promise<WhatsAppSyncSummary> {
  const sessionName = explicitSessionName || buildTenantSessionName(tenantId);
  if (!process.env.WAHA_GOWS_BASE_URL) {
    return {
      connected: false,
      status: "disconnected",
      phoneNumber: null,
      contactsSynced: 0,
      conversationsSynced: 0,
      messagesSynced: 0,
    };
  }

  const waha = new WahaGowsAdapter();
  const statusRes = await waha.getStatus(sessionName);
  const pool = getPool();

  await pool.query(
    `UPDATE whatsapp_sessions
     SET status = $2,
         phone_number = COALESCE($3, phone_number),
         connected_at = CASE WHEN $2 = 'connected' AND connected_at IS NULL THEN now() ELSE connected_at END,
         updated_at = now()
     WHERE tenant_id = $1`,
    [tenantId, statusRes.status, statusRes.phoneNumber ?? null],
  );

  if (statusRes.status !== "connected") {
    return {
      connected: false,
      status: statusRes.status,
      phoneNumber: statusRes.phoneNumber ?? null,
      contactsSynced: 0,
      conversationsSynced: 0,
      messagesSynced: 0,
    };
  }

  const [chats, contacts] = await Promise.all([
    waha.listChats(sessionName, 50).catch(() => []),
    waha.listContacts(sessionName).catch(() => []),
  ]);

  const mergedContacts = new Map<
    string,
    { phone: string; name: string; chatId: string; lastTs: number | null }
  >();

  for (const c of contacts) {
    if (!c.phone) continue;
    mergedContacts.set(c.phone, {
      phone: c.phone,
      name: c.name,
      chatId: c.chatId,
      lastTs: null,
    });
  }

  for (const ch of chats) {
    if (!ch.phone) continue;
    const prev = mergedContacts.get(ch.phone);
    mergedContacts.set(ch.phone, {
      phone: ch.phone,
      name: ch.name || prev?.name || "",
      chatId: ch.chatId || prev?.chatId || `${ch.phone}@c.us`,
      lastTs: ch.lastMessageTimestamp ?? prev?.lastTs ?? null,
    });
  }

  const contactIdByPhone = new Map<string, string>();
  let contactsSynced = 0;

  for (const entry of Array.from(mergedContacts.values()).slice(0, 200)) {
    const lastContactAt = toValidDate(entry.lastTs);
    const res = await pool.query<{ id: string }>(
      `INSERT INTO contacts (tenant_id, phone, name, attendance_status, first_contact_at, last_contact_at)
       VALUES ($1, $2, $3, 'whatsapp_sincronizado', $4, $4)
       ON CONFLICT (tenant_id, phone) DO UPDATE SET
         name = CASE WHEN contacts.name = '' AND EXCLUDED.name <> '' THEN EXCLUDED.name ELSE contacts.name END,
         last_contact_at = GREATEST(contacts.last_contact_at, EXCLUDED.last_contact_at)
       RETURNING id`,
      [tenantId, entry.phone, entry.name, lastContactAt],
    );
    contactIdByPhone.set(entry.phone, res.rows[0].id);
    contactsSynced += 1;
  }

  let conversationsSynced = 0;
  let messagesSynced = 0;

  for (let i = 0; i < chats.length; i += 1) {
    const ch = chats[i];
    const contactId = contactIdByPhone.get(ch.phone);
    if (!contactId) continue;

    const existingConv = await pool.query<{ id: string }>(
      `SELECT id FROM conversations
       WHERE tenant_id = $1 AND contact_id = $2
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, contactId],
    );

    const lastMsgAt = toValidDate(ch.lastMessageTimestamp);
    let conversationId = existingConv.rows[0]?.id;

    if (!conversationId) {
      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO conversations (tenant_id, contact_id, mode, status, unread_count, last_message_at)
         VALUES ($1, $2, 'ai', 'open', 0, $3)
         RETURNING id`,
        [tenantId, contactId, lastMsgAt],
      );
      conversationId = inserted.rows[0].id;
      conversationsSynced += 1;
    } else {
      await pool.query(
        `UPDATE conversations
         SET last_message_at = GREATEST(last_message_at, $3)
         WHERE id = $1 AND tenant_id = $2`,
        [conversationId, tenantId, lastMsgAt],
      );
    }

    if (i < 12) {
      const history = await waha.listChatMessages(sessionName, ch.chatId, 10).catch(() => []);
      if (history.length > 0) {
        for (const msg of history) {
          const senderType = msg.fromMe ? "human" : "customer";
          const ins = await pool.query<{ id: string }>(
            `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id, created_at)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [
              tenantId,
              conversationId,
              senderType,
              msg.body,
              msg.externalId,
              toValidDate(msg.timestamp),
            ],
          );
          if (ins.rows.length > 0) messagesSynced += 1;
        }
        continue;
      }
    }

    if (ch.lastMessageBody) {
      const senderType = ch.lastMessageFromMe ? "human" : "customer";
      const ins = await pool.query<{ id: string }>(
        `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [
          tenantId,
          conversationId,
          senderType,
          ch.lastMessageBody,
          ch.lastMessageId,
          lastMsgAt,
        ],
      );
      if (ins.rows.length > 0) messagesSynced += 1;
    }
  }

  await pool.query(
    `INSERT INTO integration_logs (tenant_id, provider, level, message, details)
     VALUES ($1, 'waha_gows', 'info', 'Sincronização WhatsApp concluída.', $2::jsonb)`,
    [
      tenantId,
      JSON.stringify({ contactsSynced, conversationsSynced, messagesSynced }),
    ],
  );

  return {
    connected: true,
    status: statusRes.status,
    phoneNumber: statusRes.phoneNumber ?? null,
    contactsSynced,
    conversationsSynced,
    messagesSynced,
  };
}
