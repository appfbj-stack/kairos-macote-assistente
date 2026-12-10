import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionFromRequest } from "@/lib/auth/session";
import {
  deleteItemFromTenantGoogleCalendar,
  isBirthdayText,
  syncItemToTenantGoogleCalendar,
} from "@/lib/calendar/google-calendar";
import { getPool } from "@/lib/db";
import {
  computeReminderSendTimes,
  describeReminderTiming,
  hasAppointmentConflict,
} from "@/lib/intelligence/tools";
import { parseReminderOffsetsText } from "@/lib/reminders/offsets-parser";
import { dispatchDueReminders } from "@/lib/reminders/runner";
import { getBrazilPhoneVariants, normalizeWhatsAppPhone } from "@/lib/whatsapp/adapter";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const pool = getPool();
    const [apptRes, remRes, taskRes, reportRes] = await Promise.all([
      pool.query(
        `SELECT a.id, a.title, a.service_name, a.starts_at, a.ends_at, a.status, a.notes,
                a.reminder_sent_at, a.conversation_id,
                ct.name AS contact_name, ct.phone AS contact_phone
         FROM appointments a
         LEFT JOIN contacts ct ON ct.id = a.contact_id AND ct.tenant_id = a.tenant_id
         WHERE a.tenant_id = $1
         ORDER BY a.starts_at ASC
         LIMIT 100`,
        [session.tenantId],
      ),
      pool.query(
        `SELECT r.id, r.target_phone, r.message, r.send_at, r.status, r.attempts, r.last_error, r.sent_at,
                ct.name AS contact_name
         FROM reminders r
         LEFT JOIN contacts ct ON ct.id = r.contact_id AND ct.tenant_id = r.tenant_id
         WHERE r.tenant_id = $1
         ORDER BY r.send_at DESC
         LIMIT 100`,
        [session.tenantId],
      ),
      pool.query(
        `SELECT t.id, t.title, t.description, t.priority, t.status, t.due_at, t.created_by,
                t.completed_at, t.conversation_id, ct.name AS contact_name, ct.phone AS contact_phone
         FROM tasks t
         LEFT JOIN contacts ct ON ct.id = t.contact_id AND ct.tenant_id = t.tenant_id
         WHERE t.tenant_id = $1
         ORDER BY
           CASE t.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'done' THEN 2 ELSE 3 END,
           CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
           t.due_at ASC NULLS LAST,
           t.created_at DESC
         LIMIT 100`,
        [session.tenantId],
      ),
      pool.query(
        `SELECT cr.id, cr.conversation_id, cr.summary, cr.customer_intent, cr.sentiment,
                cr.outcome, cr.next_action, cr.message_count, cr.updated_at,
                ct.name AS contact_name, ct.phone AS contact_phone
         FROM conversation_reports cr
         LEFT JOIN contacts ct ON ct.id = cr.contact_id AND ct.tenant_id = cr.tenant_id
         WHERE cr.tenant_id = $1
         ORDER BY cr.updated_at DESC
         LIMIT 80`,
        [session.tenantId],
      ),
    ]);

    return NextResponse.json({
      appointments: apptRes.rows,
      reminders: remRes.rows,
      tasks: taskRes.rows,
      reports: reportRes.rows,
    });
  } catch (err) {
    console.error("[painel/operacao GET] erro:", err);
    return NextResponse.json({ error: "failed_to_load_operations" }, { status: 500 });
  }
}

const operationActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_appointment"),
    title: z.string().trim().min(2).max(160),
    serviceName: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(24).optional(),
    contactName: z.string().trim().max(120).optional(),
    startsAt: z.string().trim().min(10).max(64),
    durationMinutes: z.number().int().min(15).max(480).optional().default(60),
    notes: z.string().trim().max(500).optional(),
    autoReminder: z.boolean().optional().default(true),
    reminderOffsetsText: z.string().trim().max(200).optional(),
  }),
  z.object({
    action: z.literal("update_appointment_status"),
    appointmentId: z.string().uuid(),
    status: z.enum(["scheduled", "confirmed", "completed", "canceled", "no_show"]),
  }),
  z.object({
    action: z.literal("create_reminder"),
    phone: z.string().trim().min(8).max(24),
    message: z.string().trim().min(2).max(800),
    sendAt: z.string().trim().min(10).max(64),
  }),
  z.object({
    action: z.literal("cancel_reminder"),
    reminderId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("dispatch_my_reminders"),
  }),
  z.object({
    action: z.literal("create_task"),
    title: z.string().trim().min(2).max(180),
    description: z.string().trim().max(600).optional(),
    priority: z.enum(["low", "medium", "high"]).optional().default("medium"),
    dueAt: z.string().trim().max(64).optional(),
  }),
  z.object({
    action: z.literal("update_task_status"),
    taskId: z.string().uuid(),
    status: z.enum(["open", "in_progress", "done", "canceled"]),
  }),
]);

async function resolveOrCreateContact(
  tenantId: string,
  rawPhone?: string,
  contactName?: string,
): Promise<{ contactId: string | null; phone: string | null }> {
  if (!rawPhone?.trim()) return { contactId: null, phone: null };
  const normalized = normalizeWhatsAppPhone(rawPhone);
  if (!normalized) return { contactId: null, phone: null };

  const pool = getPool();
  const variants = getBrazilPhoneVariants(normalized);
  const existing = await pool.query<{ id: string; phone: string }>(
    `SELECT id, phone FROM contacts WHERE tenant_id = $1 AND phone = ANY($2::text[]) LIMIT 1`,
    [tenantId, variants.length > 0 ? variants : [normalized]],
  );
  if (existing.rows[0]) {
    return { contactId: existing.rows[0].id, phone: existing.rows[0].phone };
  }

  const inserted = await pool.query<{ id: string; phone: string }>(
    `INSERT INTO contacts (tenant_id, phone, name, attendance_status)
     VALUES ($1, $2, $3, 'manual')
     ON CONFLICT (tenant_id, phone) DO UPDATE SET last_contact_at = now()
     RETURNING id, phone`,
    [tenantId, normalized, contactName ?? ""],
  );
  return { contactId: inserted.rows[0].id, phone: inserted.rows[0].phone };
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

  const parsed = operationActionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_operation_payload", message: "Dados inválidos para a operação." },
      { status: 400 },
    );
  }

  const pool = getPool();
  const payload = parsed.data;

  try {
    if (payload.action === "create_appointment") {
      const startsAt = new Date(payload.startsAt);
      if (Number.isNaN(startsAt.getTime())) {
        return NextResponse.json(
          { error: "invalid_date", message: "Data/hora inicial inválida." },
          { status: 400 },
        );
      }
      const endsAt = new Date(startsAt.getTime() + payload.durationMinutes * 60_000);

      const existingRes = await pool.query<{ starts_at: Date; ends_at: Date; status: string }>(
        `SELECT starts_at, ends_at, status
         FROM appointments
         WHERE tenant_id = $1
           AND status IN ('scheduled', 'confirmed')
           AND starts_at < $3
           AND ends_at > $2`,
        [session.tenantId, startsAt, endsAt],
      );
      if (
        hasAppointmentConflict(
          existingRes.rows.map((r) => ({
            startsAt: new Date(r.starts_at),
            endsAt: new Date(r.ends_at),
            status: r.status,
          })),
          startsAt,
          endsAt,
        )
      ) {
        return NextResponse.json(
          {
            error: "appointment_conflict",
            message: "Já existe outro compromisso agendado neste intervalo.",
          },
          { status: 409 },
        );
      }

      const contact = await resolveOrCreateContact(
        session.tenantId,
        payload.phone,
        payload.contactName,
      );

      const apptRes = await pool.query<{ id: string }>(
        `INSERT INTO appointments (tenant_id, contact_id, title, service_name, starts_at, ends_at, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'scheduled', $7)
         RETURNING id`,
        [
          session.tenantId,
          contact.contactId,
          payload.title,
          payload.serviceName || payload.title,
          startsAt,
          endsAt,
          payload.notes ?? "",
        ],
      );

      if (payload.autoReminder && contact.phone) {
        const offsets = parseReminderOffsetsText(payload.reminderOffsetsText);
        const sendTimes = computeReminderSendTimes(startsAt, offsets.length > 0 ? offsets : [120]);

        for (const sendAt of sendTimes) {
          const timeText = startsAt.toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "America/Sao_Paulo",
          });
          await pool.query(
            `INSERT INTO reminders (tenant_id, contact_id, appointment_id, target_phone, message, send_at, status)
             VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
            [
              session.tenantId,
              contact.contactId,
              apptRes.rows[0].id,
              contact.phone,
              `Olá! Lembrete do seu agendamento "${payload.title}" ${describeReminderTiming(startsAt, sendAt)} às ${timeText}.`,
              sendAt,
            ],
          );
        }
      }

      await syncItemToTenantGoogleCalendar(pool, session.tenantId, {
        table: "appointments",
        rowId: apptRes.rows[0].id,
        title: payload.title,
        description: [payload.contactName ? `Cliente: ${payload.contactName}` : "", payload.notes ?? ""]
          .filter(Boolean)
          .join("\n"),
        startsAt,
        endsAt,
        isAnnualBirthday: isBirthdayText(payload.title, payload.notes),
      });

      return NextResponse.json({ ok: true, id: apptRes.rows[0].id }, { status: 201 });
    }

    if (payload.action === "update_appointment_status") {
      const updatedAppt = await pool.query<{ google_event_id: string | null }>(
        `UPDATE appointments SET status = $3, updated_at = now()
         WHERE id = $1 AND tenant_id = $2
         RETURNING google_event_id`,
        [payload.appointmentId, session.tenantId, payload.status],
      );
      if (payload.status === "canceled") {
        await pool.query(
          `UPDATE reminders SET status = 'canceled', updated_at = now()
           WHERE tenant_id = $1 AND appointment_id = $2 AND status = 'pending'`,
          [session.tenantId, payload.appointmentId],
        );
        await deleteItemFromTenantGoogleCalendar(
          pool,
          session.tenantId,
          updatedAppt.rows[0]?.google_event_id,
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (payload.action === "create_reminder") {
      const normalized = normalizeWhatsAppPhone(payload.phone);
      if (!normalized) {
        return NextResponse.json(
          { error: "invalid_phone", message: "Informe DDD + número válido." },
          { status: 400 },
        );
      }
      const sendAt = new Date(payload.sendAt);
      if (Number.isNaN(sendAt.getTime())) {
        return NextResponse.json(
          { error: "invalid_date", message: "Data/hora do lembrete inválida." },
          { status: 400 },
        );
      }
      const contact = await resolveOrCreateContact(session.tenantId, normalized);
      const res = await pool.query<{ id: string }>(
        `INSERT INTO reminders (tenant_id, contact_id, target_phone, message, send_at, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')
         RETURNING id`,
        [session.tenantId, contact.contactId, contact.phone ?? normalized, payload.message, sendAt],
      );
      await syncItemToTenantGoogleCalendar(pool, session.tenantId, {
        table: "reminders",
        rowId: res.rows[0].id,
        title: `Lembrete: ${payload.message.slice(0, 140)}`,
        description: payload.message,
        startsAt: sendAt,
        isAnnualBirthday: isBirthdayText(payload.message),
      });
      return NextResponse.json({ ok: true, id: res.rows[0].id }, { status: 201 });
    }

    if (payload.action === "cancel_reminder") {
      const canceledRem = await pool.query<{ google_event_id: string | null }>(
        `UPDATE reminders SET status = 'canceled', updated_at = now()
         WHERE id = $1 AND tenant_id = $2
         RETURNING google_event_id`,
        [payload.reminderId, session.tenantId],
      );
      await deleteItemFromTenantGoogleCalendar(
        pool,
        session.tenantId,
        canceledRem.rows[0]?.google_event_id,
      );
      return NextResponse.json({ ok: true });
    }

    if (payload.action === "dispatch_my_reminders") {
      const summary = await dispatchDueReminders({ limit: 20, tenantId: session.tenantId });
      return NextResponse.json({ ok: true, ...summary });
    }

    if (payload.action === "create_task") {
      const dueAt = payload.dueAt ? new Date(payload.dueAt) : null;
      const validDue = dueAt && !Number.isNaN(dueAt.getTime()) ? dueAt : null;
      const res = await pool.query<{ id: string }>(
        `INSERT INTO tasks (tenant_id, title, description, priority, status, due_at, created_by)
         VALUES ($1, $2, $3, $4, 'open', $5, 'human')
         RETURNING id`,
        [
          session.tenantId,
          payload.title,
          payload.description ?? "",
          payload.priority,
          validDue,
        ],
      );
      if (validDue) {
        await syncItemToTenantGoogleCalendar(pool, session.tenantId, {
          table: "tasks",
          rowId: res.rows[0].id,
          title: payload.title,
          description: payload.description ?? "",
          startsAt: validDue,
          isAnnualBirthday: isBirthdayText(payload.title, payload.description),
        });
      }
      return NextResponse.json({ ok: true, id: res.rows[0].id }, { status: 201 });
    }

    // update_task_status
    const updatedTask = await pool.query<{ google_event_id: string | null }>(
      `UPDATE tasks
       SET status = $3,
           completed_at = CASE WHEN $3 = 'done' THEN now() ELSE NULL END,
           updated_at = now()
       WHERE id = $1 AND tenant_id = $2
       RETURNING google_event_id`,
      [payload.taskId, session.tenantId, payload.status],
    );
    if (payload.status === "canceled") {
      await deleteItemFromTenantGoogleCalendar(
        pool,
        session.tenantId,
        updatedTask.rows[0]?.google_event_id,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[painel/operacao POST] erro:", err);
    return NextResponse.json({ error: "operation_failed" }, { status: 500 });
  }
}
