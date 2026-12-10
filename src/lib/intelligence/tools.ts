import type { Pool } from "pg";
import { z } from "zod";
import {
  deleteItemFromTenantGoogleCalendar,
  isBirthdayText,
  syncItemToTenantGoogleCalendar,
} from "@/lib/calendar/google-calendar";

export const saveContactMemorySchema = z.object({
  type: z.literal("save_contact_memory"),
  category: z.string().trim().max(40).optional().default("preferencia"),
  fact_key: z.string().trim().min(1).max(80),
  fact_value: z.string().trim().min(1).max(400),
});

export const createAppointmentSchema = z.object({
  type: z.literal("create_appointment"),
  title: z.string().trim().min(1).max(160),
  service_name: z.string().trim().max(120).optional().default(""),
  starts_at_iso: z.string().trim().min(10).max(64),
  duration_minutes: z.number().int().min(15).max(480).optional().default(60),
  notes: z.string().trim().max(500).optional().default(""),
  auto_reminder_minutes_before: z.number().int().min(10).max(10080).optional().default(120),
  /** Antecedências em minutos: 1440 = 1 dia antes, 180 = 3 horas antes. */
  reminder_offsets_minutes: z.array(z.number().int().min(10).max(10080)).max(6).optional(),
});

export const cancelAppointmentSchema = z.object({
  type: z.literal("cancel_appointment"),
  reason: z.string().trim().max(300).optional().default(""),
});

export const createTaskSchema = z.object({
  type: z.literal("create_task"),
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().max(600).optional().default(""),
  priority: z.enum(["low", "medium", "high"]).optional().default("medium"),
  due_at_iso: z.string().trim().max(64).optional(),
});

export const createReminderSchema = z.object({
  type: z.literal("create_reminder"),
  message: z.string().trim().min(1).max(800),
  send_at_iso: z.string().trim().min(10).max(64),
});

export const handoffHumanSchema = z.object({
  type: z.literal("handoff_human"),
  reason: z.string().trim().min(1).max(300),
});

export const REPORT_SENTIMENTS = ["positivo", "neutro", "negativo"] as const;
export const REPORT_OUTCOMES = [
  "em_andamento",
  "qualificado",
  "agendado",
  "venda",
  "suporte",
  "encaminhado_humano",
  "perdido",
] as const;

export const updateConversationReportSchema = z.object({
  type: z.literal("update_conversation_report"),
  summary: z.string().trim().min(1).max(600),
  customer_intent: z.string().trim().min(1).max(200),
  sentiment: z.enum(REPORT_SENTIMENTS).optional().default("neutro"),
  outcome: z.enum(REPORT_OUTCOMES).optional().default("em_andamento"),
  next_action: z.string().trim().max(300).optional().default(""),
});

export const agentActionSchema = z.discriminatedUnion("type", [
  saveContactMemorySchema,
  createAppointmentSchema,
  cancelAppointmentSchema,
  createTaskSchema,
  createReminderSchema,
  handoffHumanSchema,
  updateConversationReportSchema,
]);

export type AgentAction = z.infer<typeof agentActionSchema>;

/**
 * Remove tags `<think>` e extrai ações estruturadas em `<kairos_actions>...</kairos_actions>`,
 * garantindo que nenhum bloco técnico vaze para o usuário final mesmo em JSON malformado.
 */
export function parseStructuredAgentOutput(rawText: string): {
  reply: string;
  actions: AgentAction[];
} {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const actions: AgentAction[] = [];

  const match = withoutThink.match(/<kairos_actions>([\s\S]*?)<\/kairos_actions>/i);
  if (match && match[1]) {
    const inner = match[1].trim();
    try {
      const parsedJson = JSON.parse(inner) as unknown;
      const rawList = Array.isArray(parsedJson)
        ? parsedJson
        : parsedJson &&
            typeof parsedJson === "object" &&
            Array.isArray((parsedJson as { actions?: unknown }).actions)
          ? (parsedJson as { actions: unknown[] }).actions
          : [];

      for (const item of rawList) {
        if (actions.length >= 5) break;
        const checked = agentActionSchema.safeParse(item);
        if (checked.success) {
          actions.push(checked.data);
        }
      }
    } catch {
      // JSON inválido não deve quebrar a resposta ao cliente; bloco segue removido.
    }
  }

  const reply = withoutThink
    .replace(/<kairos_actions>[\s\S]*?<\/kairos_actions>/gi, "")
    .replace(/<kairos_actions>[\s\S]*$/gi, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .trim();

  return { reply, actions };
}

/**
 * Verifica sobreposição de horário ignorando compromissos cancelados ou ausências.
 */
export function hasAppointmentConflict(
  existing: Array<{ startsAt: Date; endsAt: Date; status: string }>,
  startsAt: Date,
  endsAt: Date,
): boolean {
  const startMs = startsAt.getTime();
  const endMs = endsAt.getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return false;
  }

  for (const item of existing) {
    if (item.status === "canceled" || item.status === "no_show") continue;
    const exStart = item.startsAt.getTime();
    const exEnd = item.endsAt.getTime();
    if (exStart < endMs && exEnd > startMs) {
      return true;
    }
  }
  return false;
}

/**
 * Calcula o momento ideal para disparo automático do lembrete antes do compromisso.
 */
export function computeReminderSendAt(
  startsAt: Date,
  minutesBefore: number = 120,
  now: Date = new Date(),
): Date | null {
  const startMs = startsAt.getTime();
  const nowMs = now.getTime();
  if (!Number.isFinite(startMs) || startMs <= nowMs + 5 * 60_000) {
    return null;
  }

  const preferredMs = startMs - minutesBefore * 60_000;
  if (preferredMs > nowMs) {
    return new Date(preferredMs);
  }

  const fallbackMs = startMs - 30 * 60_000;
  if (fallbackMs > nowMs + 5 * 60_000) {
    return new Date(fallbackMs);
  }

  return null;
}

/**
 * Normaliza as antecedências pedidas em minutos, removendo duplicados e
 * ordenando da mais distante para a mais próxima.
 */
export function resolveReminderOffsets(
  offsets: number[] | undefined,
  fallbackMinutes: number = 120,
): number[] {
  const source =
    Array.isArray(offsets) && offsets.length > 0 ? offsets : [fallbackMinutes];
  const valid = source.filter(
    (value) => Number.isFinite(value) && value >= 10 && value <= 10080,
  );
  const unique = Array.from(new Set(valid));
  if (unique.length === 0) {
    return [fallbackMinutes];
  }
  return unique.sort((a, b) => b - a);
}

/**
 * Calcula TODOS os momentos de lembrete para um compromisso.
 *
 * Cada antecedência pedida gera um lembrete. Antecedências cujo momento já
 * passou são descartadas — mas, se nenhuma sobrar, aplica-se o fallback de
 * 30 minutos antes para garantir ao menos um aviso.
 */
export function computeReminderSendTimes(
  startsAt: Date,
  offsetsMinutes: number[],
  now: Date = new Date(),
): Date[] {
  const startMs = startsAt.getTime();
  const nowMs = now.getTime();
  if (!Number.isFinite(startMs) || startMs <= nowMs + 5 * 60_000) {
    return [];
  }

  const sorted = resolveReminderOffsets(offsetsMinutes);
  const valid: Date[] = [];

  for (const offset of sorted) {
    const sendAt = new Date(startMs - offset * 60_000);
    if (sendAt.getTime() > nowMs + 5 * 60_000) {
      valid.push(sendAt);
    }
  }

  if (valid.length === 0) {
    const fallback = new Date(startMs - 30 * 60_000);
    if (fallback.getTime() > nowMs + 5 * 60_000) {
      valid.push(fallback);
    }
  }

  return valid;
}

const SAO_PAULO_TZ = "America/Sao_Paulo";

function dayKeyInSaoPaulo(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Descreve o dia do compromisso em relação ao dia do lembrete.
 * Ex.: "hoje", "amanhã", "depois de amanhã", "dia 12/12".
 */
export function describeReminderTiming(startsAt: Date, sendAt: Date): string {
  const startDay = Date.parse(dayKeyInSaoPaulo(startsAt));
  const sendDay = Date.parse(dayKeyInSaoPaulo(sendAt));
  if (!Number.isFinite(startDay) || !Number.isFinite(sendDay)) {
    return "no dia do compromisso";
  }

  const diffDays = Math.round((startDay - sendDay) / 86_400_000);
  if (diffDays <= 0) return "hoje";
  if (diffDays === 1) return "amanhã";
  if (diffDays === 2) return "depois de amanhã";

  const label = new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TZ,
    day: "2-digit",
    month: "2-digit",
  }).format(startsAt);
  return `dia ${label}`;
}

/**
 * Monta o texto do lembrete com a referência de data correta
 * (evita dizer "hoje" num lembrete enviado um dia antes).
 */
export function buildAppointmentReminderMessage(
  contactName: string | undefined | null,
  title: string,
  startsAt: Date,
  sendAt: Date,
): string {
  const timeText = startsAt.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: SAO_PAULO_TZ,
  });
  const when = describeReminderTiming(startsAt, sendAt);
  const greeting = contactName?.trim() ? `Olá, ${contactName.trim()}!` : "Olá!";
  return `${greeting} Passando para lembrar do seu compromisso "${title}" ${when} às ${timeText}. Qualquer imprevisto, me avise por aqui.`;
}

export interface HeuristicConversationReport {
  summary: string;
  customer_intent: string;
  sentiment: (typeof REPORT_SENTIMENTS)[number];
  outcome: (typeof REPORT_OUTCOMES)[number];
  next_action: string;
}

/**
 * Gera resumo determinístico em português a partir das mensagens da conversa,
 * garantindo relatório útil mesmo sem uma chamada extra de LLM.
 */
export function generateConversationReportHeuristic(
  messages: Array<{ sender_type: string; body: string }>,
  contactName?: string,
): HeuristicConversationReport {
  const customerMessages = messages
    .filter((m) => m.sender_type === "customer")
    .map((m) => m.body.trim())
    .filter(Boolean);
  const allText = messages.map((m) => m.body.toLowerCase()).join(" ");
  const customerText = customerMessages.join(" ").toLowerCase();

  let customer_intent = "Dúvida geral / primeiro contato";
  if (/(agend|horár|horar|marcar|vaga|dispon)/.test(customerText)) {
    customer_intent = "Agendamento de horário";
  } else if (/(preç|prec|valor|quanto|orçament|orcament|custa|pix)/.test(customerText)) {
    customer_intent = "Consulta de preço ou orçamento";
  } else if (/(endereç|enderec|onde|local|abre|funciona)/.test(customerText)) {
    customer_intent = "Horário de funcionamento e localização";
  } else if (/(reclam|problema|erro|atras|demor|não funcion|nao funcion|cancel)/.test(customerText)) {
    customer_intent = "Suporte ou reclamação";
  } else if (/(humano|atendente|pessoa|gerente|dono|falar com)/.test(customerText)) {
    customer_intent = "Solicitação de atendimento humano";
  }

  let sentiment: (typeof REPORT_SENTIMENTS)[number] = "neutro";
  if (/(obrigad|perfeit|ótim|otim|excelent|maravilh|fechado|combinado)/.test(customerText)) {
    sentiment = "positivo";
  } else if (/(ruim|péssim|pessim|absurd|reclam|demor|cancel|raiva|nunca mais)/.test(customerText)) {
    sentiment = "negativo";
  }

  let outcome: (typeof REPORT_OUTCOMES)[number] = "em_andamento";
  if (/(humano|atendente|encaminh)/.test(allText) && /(humano|pendente)/.test(allText)) {
    outcome = "encaminhado_humano";
  } else if (/(agendad|confirmad|marcad)/.test(allText)) {
    outcome = "agendado";
  } else if (/(fechad|pix enviad|compra|pagamento confirm)/.test(allText)) {
    outcome = "venda";
  } else if (/(cancel|desist|não quero|nao quero)/.test(customerText)) {
    outcome = "perdido";
  } else if (/(problema|erro|reclam|suporte)/.test(customerText)) {
    outcome = "suporte";
  } else if (customerMessages.length >= 2) {
    outcome = "qualificado";
  }

  const nomeLabel = contactName?.trim() || "Cliente";
  const lastCustomerMsg = customerMessages[customerMessages.length - 1] ?? "";
  const preview = lastCustomerMsg.length > 110 ? `${lastCustomerMsg.slice(0, 107)}...` : lastCustomerMsg;

  const summary =
    messages.length === 0
      ? `Conversa iniciada com ${nomeLabel}, ainda sem mensagens registradas.`
      : `${nomeLabel} enviou ${customerMessages.length} mensagem(ns) sobre ${customer_intent.toLowerCase()}. Última fala: "${preview || "sem texto"}".`;

  const next_action =
    outcome === "encaminhado_humano"
      ? "Assumir atendimento humano e responder ao cliente."
      : outcome === "agendado"
        ? "Acompanhar comparecimento e lembrete automático."
        : outcome === "suporte"
          ? "Verificar situação relatada e retornar com solução."
          : outcome === "perdido"
            ? "Registrar motivo da perda ou fazer follow-up futuro."
            : "Confirmar interesse e conduzir para agendamento ou fechamento.";

  return {
    summary,
    customer_intent,
    sentiment,
    outcome,
    next_action,
  };
}

export interface AgentActionExecutionContext {
  tenantId: string;
  contactId: string;
  conversationId: string;
  contactPhone: string;
  contactName: string;
}

export interface AgentActionExecutionResult {
  executedCount: number;
  appointmentConflict: boolean;
  handoffTriggered: boolean;
  reportUpdated: boolean;
}

export async function executeAgentActions(
  pool: Pool,
  ctx: AgentActionExecutionContext,
  actions: AgentAction[],
): Promise<AgentActionExecutionResult> {
  let executedCount = 0;
  let appointmentConflict = false;
  let handoffTriggered = false;
  let reportUpdated = false;

  for (const action of actions) {
    try {
      if (action.type === "save_contact_memory") {
        await pool.query(
          `INSERT INTO contact_memories (tenant_id, contact_id, category, fact_key, fact_value, source_conversation_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (tenant_id, contact_id, fact_key) DO UPDATE SET
             category = EXCLUDED.category,
             fact_value = EXCLUDED.fact_value,
             source_conversation_id = EXCLUDED.source_conversation_id,
             updated_at = now()`,
          [
            ctx.tenantId,
            ctx.contactId,
            action.category || "preferencia",
            action.fact_key.toLowerCase(),
            action.fact_value,
            ctx.conversationId,
          ],
        );
        executedCount += 1;
        continue;
      }

      if (action.type === "create_appointment") {
        const startsAt = new Date(action.starts_at_iso);
        if (Number.isNaN(startsAt.getTime())) continue;
        const endsAt = new Date(startsAt.getTime() + (action.duration_minutes ?? 60) * 60_000);

        const existingRes = await pool.query<{
          starts_at: Date;
          ends_at: Date;
          status: string;
        }>(
          `SELECT starts_at, ends_at, status
           FROM appointments
           WHERE tenant_id = $1
             AND status IN ('scheduled', 'confirmed')
             AND starts_at < $3
             AND ends_at > $2`,
          [ctx.tenantId, startsAt, endsAt],
        );

        const existing = existingRes.rows.map((r) => ({
          startsAt: new Date(r.starts_at),
          endsAt: new Date(r.ends_at),
          status: r.status,
        }));

        if (hasAppointmentConflict(existing, startsAt, endsAt)) {
          appointmentConflict = true;
          await pool.query(
            `INSERT INTO tasks (tenant_id, contact_id, conversation_id, title, description, priority, status, due_at, created_by)
             VALUES ($1, $2, $3, $4, $5, 'high', 'open', $6, 'ai')`,
            [
              ctx.tenantId,
              ctx.contactId,
              ctx.conversationId,
              `Conflito de horário: ${action.title}`,
              `Cliente ${ctx.contactName || ctx.contactPhone} tentou agendar para ${startsAt.toLocaleString("pt-BR")}, mas já havia compromisso.`,
              startsAt,
            ],
          );
          executedCount += 1;
          continue;
        }

        const apptRes = await pool.query<{ id: string }>(
          `INSERT INTO appointments (tenant_id, contact_id, conversation_id, title, service_name, starts_at, ends_at, status, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'scheduled', $8)
           RETURNING id`,
          [
            ctx.tenantId,
            ctx.contactId,
            ctx.conversationId,
            action.title,
            action.service_name || action.title,
            startsAt,
            endsAt,
            action.notes || "",
          ],
        );
        const appointmentId = apptRes.rows[0].id;
        executedCount += 1;

        await syncItemToTenantGoogleCalendar(pool, ctx.tenantId, {
          table: "appointments",
          rowId: appointmentId,
          title: action.title,
          description: [
            ctx.contactName || ctx.contactPhone
              ? `Cliente: ${ctx.contactName || ctx.contactPhone}`
              : "",
            action.notes || "",
          ]
            .filter(Boolean)
            .join("\n"),
          startsAt,
          endsAt,
          isAnnualBirthday: isBirthdayText(action.title, action.notes),
        });

        // Gera um lembrete para cada antecedência pedida (ex.: 1 dia antes + 3 horas antes).
        const offsets = resolveReminderOffsets(
          action.reminder_offsets_minutes,
          action.auto_reminder_minutes_before ?? 120,
        );
        const reminderTimes = computeReminderSendTimes(startsAt, offsets);

        for (const reminderAt of reminderTimes) {
          if (!ctx.contactPhone) break;
          const reminderText = buildAppointmentReminderMessage(
            ctx.contactName,
            action.title,
            startsAt,
            reminderAt,
          );
          await pool.query(
            `INSERT INTO reminders (tenant_id, contact_id, conversation_id, appointment_id, target_phone, message, send_at, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
            [
              ctx.tenantId,
              ctx.contactId,
              ctx.conversationId,
              appointmentId,
              ctx.contactPhone,
              reminderText,
              reminderAt,
            ],
          );
        }
        continue;
      }

      if (action.type === "cancel_appointment") {
        const canceledRes = await pool.query<{ id: string; google_event_id: string | null }>(
          `UPDATE appointments
           SET status = 'canceled',
               notes = CASE WHEN $3 <> '' THEN CONCAT(notes, CASE WHEN notes = '' THEN '' ELSE E'\n' END, 'Cancelado: ', $3) ELSE notes END,
               updated_at = now()
           WHERE id = (
             SELECT id FROM appointments
             WHERE tenant_id = $1 AND contact_id = $2 AND status IN ('scheduled', 'confirmed')
             ORDER BY starts_at DESC
             LIMIT 1
           )
           RETURNING id, google_event_id`,
          [ctx.tenantId, ctx.contactId, action.reason || "Solicitado pelo cliente"],
        );
        if (canceledRes.rows[0]?.id) {
          await pool.query(
            `UPDATE reminders
             SET status = 'canceled', updated_at = now()
             WHERE tenant_id = $1 AND appointment_id = $2 AND status = 'pending'`,
            [ctx.tenantId, canceledRes.rows[0].id],
          );
          await deleteItemFromTenantGoogleCalendar(
            pool,
            ctx.tenantId,
            canceledRes.rows[0].google_event_id,
          );
          executedCount += 1;
        }
        continue;
      }

      if (action.type === "create_task") {
        const dueAt = action.due_at_iso ? new Date(action.due_at_iso) : null;
        const validDue = dueAt && !Number.isNaN(dueAt.getTime()) ? dueAt : null;
        const taskRes = await pool.query<{ id: string }>(
          `INSERT INTO tasks (tenant_id, contact_id, conversation_id, title, description, priority, status, due_at, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, 'open', $7, 'ai')
           RETURNING id`,
          [
            ctx.tenantId,
            ctx.contactId,
            ctx.conversationId,
            action.title,
            action.description || "",
            action.priority ?? "medium",
            validDue,
          ],
        );
        if (validDue) {
          await syncItemToTenantGoogleCalendar(pool, ctx.tenantId, {
            table: "tasks",
            rowId: taskRes.rows[0].id,
            title: action.title,
            description: action.description || "",
            startsAt: validDue,
            isAnnualBirthday: isBirthdayText(action.title, action.description),
          });
        }
        executedCount += 1;
        continue;
      }

      if (action.type === "create_reminder") {
        const sendAt = new Date(action.send_at_iso);
        if (Number.isNaN(sendAt.getTime()) || sendAt.getTime() <= Date.now()) continue;
        const remRes = await pool.query<{ id: string }>(
          `INSERT INTO reminders (tenant_id, contact_id, conversation_id, target_phone, message, send_at, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending')
           RETURNING id`,
          [
            ctx.tenantId,
            ctx.contactId,
            ctx.conversationId,
            ctx.contactPhone,
            action.message,
            sendAt,
          ],
        );
        await syncItemToTenantGoogleCalendar(pool, ctx.tenantId, {
          table: "reminders",
          rowId: remRes.rows[0].id,
          title: `Lembrete: ${action.message.slice(0, 140)}`,
          description: action.message,
          startsAt: sendAt,
          isAnnualBirthday: isBirthdayText(action.message),
        });
        executedCount += 1;
        continue;
      }

      if (action.type === "handoff_human") {
        await pool.query(
          `UPDATE conversations
           SET mode = 'human', status = 'pending_human'
           WHERE id = $1 AND tenant_id = $2`,
          [ctx.conversationId, ctx.tenantId],
        );
        await pool.query(
          `INSERT INTO tasks (tenant_id, contact_id, conversation_id, title, description, priority, status, created_by)
           VALUES ($1, $2, $3, $4, $5, 'high', 'open', 'ai')`,
          [
            ctx.tenantId,
            ctx.contactId,
            ctx.conversationId,
            `Atendimento humano solicitado: ${ctx.contactName || ctx.contactPhone}`,
            action.reason,
          ],
        );
        handoffTriggered = true;
        executedCount += 1;
        continue;
      }

      if (action.type === "update_conversation_report") {
        const countRes = await pool.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total
           FROM messages
           WHERE tenant_id = $1 AND conversation_id = $2`,
          [ctx.tenantId, ctx.conversationId],
        );
        const msgCount = Number(countRes.rows[0]?.total ?? 0);

        await pool.query(
          `INSERT INTO conversation_reports (
             tenant_id, conversation_id, contact_id, summary, customer_intent, sentiment, outcome, next_action, message_count, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
           ON CONFLICT (conversation_id) DO UPDATE SET
             summary = EXCLUDED.summary,
             customer_intent = EXCLUDED.customer_intent,
             sentiment = EXCLUDED.sentiment,
             outcome = EXCLUDED.outcome,
             next_action = EXCLUDED.next_action,
             message_count = EXCLUDED.message_count,
             updated_at = now()`,
          [
            ctx.tenantId,
            ctx.conversationId,
            ctx.contactId,
            action.summary,
            action.customer_intent,
            action.sentiment ?? "neutro",
            action.outcome ?? "em_andamento",
            action.next_action ?? "",
            msgCount,
          ],
        );

        if (action.customer_intent.trim()) {
          await pool.query(
            `UPDATE contacts
             SET interest = $3
             WHERE id = $1 AND tenant_id = $2`,
            [ctx.contactId, ctx.tenantId, action.customer_intent.trim().slice(0, 160)],
          );
        }

        reportUpdated = true;
        executedCount += 1;
      }
    } catch (err) {
      console.error("[intelligence/tools] erro ao executar ação", action.type, err);
    }
  }

  return {
    executedCount,
    appointmentConflict,
    handoffTriggered,
    reportUpdated,
  };
}
