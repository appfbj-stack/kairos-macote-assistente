import { getPool } from "@/lib/db";
import { evaluateTenantAccess, type TenantLifecycleStatus } from "@/lib/lifecycle";
import { buildTenantSessionName } from "@/lib/whatsapp/adapter";
import { WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";

export interface DispatchRemindersOptions {
  limit?: number;
  tenantId?: string;
}

export interface DispatchRemindersSummary {
  processed: number;
  sent: number;
  skipped: number;
  failed: number;
  skippedByLock?: boolean;
}

const REMINDER_ADVISORY_LOCK_ID = 918273645;

/**
 * Processa lembretes pendentes vencidos com isolamento estrito por tenant,
 * lock consultivo no PostgreSQL para evitar disparos duplicados, e respeito ao ciclo de vida.
 */
export async function dispatchDueReminders(
  options?: DispatchRemindersOptions,
): Promise<DispatchRemindersSummary> {
  const pool = getPool();
  const lockClient = await pool.connect();

  let lockAcquired = false;
  try {
    const lockRes = await lockClient.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [REMINDER_ADVISORY_LOCK_ID],
    );
    lockAcquired = Boolean(lockRes.rows[0]?.locked);
    if (!lockAcquired) {
      return { processed: 0, sent: 0, skipped: 0, failed: 0, skippedByLock: true };
    }

    const limit = Math.min(Math.max(options?.limit ?? 25, 1), 100);
    const waha = new WahaGowsAdapter();

    const params: unknown[] = [limit];
    const tenantFilter = options?.tenantId ? "AND r.tenant_id = $2" : "";
    if (options?.tenantId) {
      params.push(options.tenantId);
    }

    const dueRes = await pool.query<{
      id: string;
      tenant_id: string;
      conversation_id: string | null;
      appointment_id: string | null;
      target_phone: string;
      message: string;
      attempts: number;
      session_name: string | null;
      whatsapp_status: string | null;
      tenant_status: TenantLifecycleStatus;
      trial_starts_at: Date;
      trial_ends_at: Date;
      trial_day8_notified_at: Date | null;
      subscription_status: "pending" | "active" | "late" | "paused" | "canceled" | "refunded" | null;
    }>(
      `SELECT r.id, r.tenant_id, r.conversation_id, r.appointment_id, r.target_phone, r.message, r.attempts,
              ws.session_name, ws.status AS whatsapp_status,
              t.status AS tenant_status, t.trial_starts_at, t.trial_ends_at, t.trial_day8_notified_at,
              s.status AS subscription_status
       FROM reminders r
       JOIN tenants t ON t.id = r.tenant_id
       LEFT JOIN subscriptions s ON s.tenant_id = t.id
       LEFT JOIN whatsapp_sessions ws ON ws.tenant_id = t.id
       WHERE r.status = 'pending'
         AND r.send_at <= now()
         AND r.attempts < 3
         ${tenantFilter}
       ORDER BY r.send_at ASC
       LIMIT $1`,
      params,
    );

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const row of dueRes.rows) {
      const access = evaluateTenantAccess({
        status: row.tenant_status,
        trialStartsAt: new Date(row.trial_starts_at),
        trialEndsAt: new Date(row.trial_ends_at),
        trialDay8NotifiedAt: row.trial_day8_notified_at ? new Date(row.trial_day8_notified_at) : null,
        subscriptionStatus: row.subscription_status,
      });

      if (!access.whatsappAllowed || row.whatsapp_status !== "connected") {
        skipped += 1;
        continue;
      }

      const sessionName = row.session_name || buildTenantSessionName(row.tenant_id);
      try {
        const dispatched = await waha.sendText(sessionName, row.target_phone, row.message);

        await pool.query(
          `UPDATE reminders
           SET status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = NULL, updated_at = now()
           WHERE id = $1 AND tenant_id = $2`,
          [row.id, row.tenant_id],
        );

        if (row.appointment_id) {
          await pool.query(
            `UPDATE appointments
             SET reminder_sent_at = now(), updated_at = now()
             WHERE id = $1 AND tenant_id = $2`,
            [row.appointment_id, row.tenant_id],
          );
        }

        if (row.conversation_id) {
          await pool.query(
            `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
             VALUES ($1, $2, 'ai', $3, $4)`,
            [row.tenant_id, row.conversation_id, row.message, dispatched.externalId],
          );
          await pool.query(
            `UPDATE conversations
             SET last_message_at = now()
             WHERE id = $1 AND tenant_id = $2`,
            [row.conversation_id, row.tenant_id],
          );
        }

        sent += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const nextAttempts = row.attempts + 1;
        const nextStatus = nextAttempts >= 3 ? "failed" : "pending";
        await pool.query(
          `UPDATE reminders
           SET attempts = $3, status = $4, last_error = $5, updated_at = now()
           WHERE id = $1 AND tenant_id = $2`,
          [row.id, row.tenant_id, nextAttempts, nextStatus, msg.slice(0, 400)],
        );
        failed += 1;
      }
    }

    return {
      processed: dueRes.rows.length,
      sent,
      skipped,
      failed,
    };
  } finally {
    if (lockAcquired) {
      await lockClient.query("SELECT pg_advisory_unlock($1)", [REMINDER_ADVISORY_LOCK_ID]).catch(() => {});
    }
    lockClient.release();
  }
}

declare global {
  var __kairosReminderSchedulerStarted: boolean | undefined;
}

/**
 * Inicia o agendador recorrente de lembretes no processo Node.js (idempotente).
 */
export function startReminderScheduler(): void {
  if (globalThis.__kairosReminderSchedulerStarted) return;
  if (!process.env.DATABASE_URL?.trim()) return;
  if (process.env.NODE_ENV === "test") return;
  if ((process.env.REMINDER_CRON_ENABLED ?? "true").trim().toLowerCase() === "false") return;

  globalThis.__kairosReminderSchedulerStarted = true;
  const rawInterval = Number(process.env.REMINDER_CRON_INTERVAL_MS ?? 60_000);
  const intervalMs = Number.isFinite(rawInterval) ? Math.max(15_000, rawInterval) : 60_000;

  const timer = setInterval(() => {
    void dispatchDueReminders({ limit: 30 })
      .then((res) => {
        if (res.processed > 0) {
          console.info("[reminders/cron] ciclo executado:", res);
        }
      })
      .catch((err) => {
        console.warn("[reminders/cron] falha no ciclo:", err);
      });
  }, intervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
