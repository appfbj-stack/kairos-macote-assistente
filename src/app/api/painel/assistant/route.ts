import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionFromRequest } from "@/lib/auth/session";
import { isBirthdayText, syncItemToTenantGoogleCalendar } from "@/lib/calendar/google-calendar";
import { getPool } from "@/lib/db";
import { loadTenantRuntimeContext } from "@/lib/tenant-context";
import {
  assertAgentRoleCanPerform,
  callKairosIntelligence,
  hasAnyIntelligenceProvider,
  RolePermissionError,
} from "@/lib/intelligence/client";
import {
  buildDefaultGreeting,
  extractGreetingValue,
  formatBrDateTime,
  formatCurrentConfigSummary,
  isAdminConfigInquiry,
  isAdminScheduleIntent,
  parseAdminScheduleCommand,
} from "@/lib/intelligence/admin-assistant";
import {
  computeReminderSendAt,
  hasAppointmentConflict,
} from "@/lib/intelligence/tools";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { checkTenantAiQuota } from "@/lib/usage/guard";
import { loadTenantMonthlyUsage } from "@/lib/usage/quota-db";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp/adapter";

export const dynamic = "force-dynamic";

interface AssistantConfigRow {
  company_name: string;
  services_summary: string;
  business_hours: { texto?: string } | Record<string, unknown>;
  qualification_questions: string[];
  handoff_rules: { quando_encaminhar?: string; resumo?: string } | Record<string, unknown>;
  commercial_info: string;
  faq: Array<{ pergunta?: string; resposta?: string } | string>;
  tone_of_voice: string;
  greeting_message: string;
}

const ONBOARDING_STEPS = [
  {
    field: "company_name" as const,
    question: "1. Qual é o nome da empresa que devo usar no atendimento?",
  },
  {
    field: "services_summary" as const,
    question: "2. O que sua empresa oferece? (serviços, produtos ou atendimentos principais)",
  },
  {
    field: "business_hours" as const,
    question: "3. Quais são os horários de atendimento da sua empresa?",
  },
  {
    field: "faq" as const,
    question:
      "4. Quais informações os clientes costumam perguntar mais? (ex.: preços, endereço, convênios, entregas)",
  },
  {
    field: "handoff_rules" as const,
    question:
      "5. Quando devemos encaminhar a conversa para você ou para sua equipe humana?",
  },
];

function computeCurrentStep(cfg: AssistantConfigRow, onboardingCompleted: boolean): number {
  if (onboardingCompleted) return 5;
  if (!cfg.company_name.trim()) return 0;
  if (!cfg.services_summary.trim()) return 1;
  const hours = cfg.business_hours as { texto?: string };
  if (!hours?.texto?.trim()) return 2;
  if (!Array.isArray(cfg.faq) || cfg.faq.length === 0) return 3;
  const handoff = cfg.handoff_rules as { quando_encaminhar?: string };
  if (!handoff?.quando_encaminhar?.trim()) return 4;
  return 5;
}

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  topic: z
    .enum([
      "auto",
      "greeting",
      "services",
      "hours",
      "questions",
      "handoff",
      "commercial",
      "faq",
      "tone",
      "task",
      "schedule",
    ])
    .optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1500),
      }),
    )
    .max(10)
    .optional(),
});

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

    const pool = getPool();
    const [cfgRes, memRes] = await Promise.all([
      pool.query<AssistantConfigRow>(
        `SELECT company_name, services_summary, business_hours, qualification_questions,
                handoff_rules, commercial_info, faq, tone_of_voice, greeting_message
         FROM assistant_configs
         WHERE tenant_id = $1
         LIMIT 1`,
        [session.tenantId],
      ),
      pool.query<{ id: string; category: string; title: string; content: string }>(
        `SELECT id, category, title, content
         FROM business_memories
         WHERE tenant_id = $1 AND active = true
         ORDER BY updated_at DESC
         LIMIT 20`,
        [session.tenantId],
      ),
    ]);

    const config: AssistantConfigRow = cfgRes.rows[0] ?? {
      company_name: ctx.tenantName,
      services_summary: "",
      business_hours: {},
      qualification_questions: [],
      handoff_rules: {},
      commercial_info: "",
      faq: [],
      tone_of_voice: "cordial e objetivo",
      greeting_message: "",
    };

    const stepIndex = computeCurrentStep(config, ctx.onboardingCompleted);

    let initialGreeting =
      "Olá! Eu sou o KAIROS. Seu atendimento já está configurado — me diga o que deseja ajustar (horários, serviços, perguntas, encaminhamento, tom de voz ou dúvidas frequentes).";

    if (!ctx.onboardingCompleted) {
      if (stepIndex <= 1 && !config.services_summary.trim()) {
        initialGreeting = `Olá! Eu sou o KAIROS. Vou ajudar você a preparar seu atendimento.\n\nPara confirmar: o nome da empresa continua "${config.company_name || ctx.tenantName}" ou prefere outro nome? Se já estiver certo, pode me dizer o que sua empresa oferece.`;
      } else {
        const nextPrompt = ONBOARDING_STEPS[Math.min(stepIndex, 4)]?.question ?? "";
        initialGreeting = `Olá! Eu sou o KAIROS. Vamos continuar preparando seu atendimento.\n\n${nextPrompt}`;
      }
    }

    return NextResponse.json({
      onboardingCompleted: ctx.onboardingCompleted,
      stepIndex,
      totalSteps: ONBOARDING_STEPS.length,
      initialGreeting,
      config,
      memories: memRes.rows,
    });
  } catch (err) {
    console.error("[painel/assistant GET] erro:", err);
    return NextResponse.json({ error: "failed_to_load_assistant" }, { status: 500 });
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

  const parsed = chatSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_message" }, { status: 400 });
  }

  try {
    assertAgentRoleCanPerform("kairos_admin", "update_config");

    const ctx = await loadTenantRuntimeContext(session.tenantId, session.userId);
    if (!ctx) {
      return NextResponse.json({ error: "tenant_not_found" }, { status: 404 });
    }

    const rate = checkRateLimit(`assistant:tenant:${session.tenantId}`, 30, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: "rate_limited",
          reply: "Muitas mensagens em sequência. Aguarde alguns instantes e tente novamente.",
        },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
      );
    }

    if (ctx.access.billingOnly) {
      return NextResponse.json(
        {
          error: "billing_required",
          reply:
            "Seu período de teste expirou. Escolha um plano em Conta / Plano para continuar usando o KAIROS.",
        },
        { status: 402 },
      );
    }

    const pool = getPool();
    const [cfgRes, memRes, upcomingApptRes, pendingRemindersRes, monthlyUsage] = await Promise.all([
      pool.query<AssistantConfigRow>(
        `SELECT company_name, services_summary, business_hours, qualification_questions,
                handoff_rules, commercial_info, faq, tone_of_voice, greeting_message
         FROM assistant_configs
         WHERE tenant_id = $1
         LIMIT 1`,
        [session.tenantId],
      ),
      pool.query<{ category: string; title: string; content: string }>(
        `SELECT category, title, content
         FROM business_memories
         WHERE tenant_id = $1 AND active = true
         ORDER BY updated_at DESC
         LIMIT 12`,
        [session.tenantId],
      ),
      pool.query<{ title: string; starts_at: Date; ends_at: Date; status: string }>(
        `SELECT title, starts_at, ends_at, status
         FROM appointments
         WHERE tenant_id = $1
           AND status IN ('scheduled', 'confirmed')
           AND starts_at >= now() - interval '1 hour'
         ORDER BY starts_at ASC
         LIMIT 10`,
        [session.tenantId],
      ),
      pool.query<{ message: string; send_at: Date }>(
        `SELECT message, send_at
         FROM reminders
         WHERE tenant_id = $1
           AND status = 'pending'
           AND send_at >= now()
         ORDER BY send_at ASC
         LIMIT 10`,
        [session.tenantId],
      ),
      loadTenantMonthlyUsage(pool, session.tenantId),
    ]);

    const quotaCheck = checkTenantAiQuota(
      {
        maxMessagesMonth: ctx.maxMessagesMonth,
        maxTokensMonth: ctx.maxTokensMonth,
        maxAgentRunsMonth: ctx.maxAgentRunsMonth,
        maxToolCallsMonth: ctx.maxToolCallsMonth,
      },
      monthlyUsage,
    );
    const aiQuotaAllowed = ctx.access.aiAllowed && quotaCheck.allowed;
    const quotaExceeded = !quotaCheck.allowed;

    const upcomingAppointments = upcomingApptRes.rows.map((a) => ({
      title: a.title,
      startsAt: new Date(a.starts_at),
      endsAt: new Date(a.ends_at),
      status: a.status,
    }));
    const pendingReminders = pendingRemindersRes.rows.map((r) => ({
      message: r.message,
      sendAt: new Date(r.send_at),
    }));

    const cfg: AssistantConfigRow = cfgRes.rows[0] ?? {
      company_name: ctx.tenantName,
      services_summary: "",
      business_hours: {},
      qualification_questions: [],
      handoff_rules: {},
      commercial_info: "",
      faq: [],
      tone_of_voice: "cordial e objetivo",
      greeting_message: "",
    };
    const memories = memRes.rows;

    const userMessage = parsed.data.message;
    const topic = parsed.data.topic ?? "auto";
    const recentHistory = parsed.data.history ?? [];
    let reply = "";
    let updatedField = "";
    let onboardingCompleted = ctx.onboardingCompleted;

    if (!ctx.onboardingCompleted) {
      const stepIndex = computeCurrentStep(cfg, false);

      if (stepIndex === 0) {
        await pool.query(
          "UPDATE assistant_configs SET company_name = $2, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, userMessage],
        );
        updatedField = "company_name";
        reply = `Perfeito, registrei o nome "${userMessage}"!\n\n${ONBOARDING_STEPS[1].question}`;
      } else if (stepIndex === 1) {
        const lower = userMessage.toLowerCase();
        // Caso o usuário tenha respondido confirmando nome + serviços juntos ou apenas serviços:
        await pool.query(
          "UPDATE assistant_configs SET services_summary = $2, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, userMessage],
        );
        updatedField = "services_summary";
        if (lower.startsWith("sim,") || lower.startsWith("pode manter")) {
          reply = `Ótimo, anotei seus serviços!\n\n${ONBOARDING_STEPS[2].question}`;
        } else {
          reply = `Excelente! Já guardei o que a ${cfg.company_name || ctx.tenantName} oferece.\n\n${ONBOARDING_STEPS[2].question}`;
        }
      } else if (stepIndex === 2) {
        await pool.query(
          "UPDATE assistant_configs SET business_hours = $2::jsonb, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, JSON.stringify({ texto: userMessage })],
        );
        updatedField = "business_hours";
        reply = `Horário anotado: "${userMessage}".\n\n${ONBOARDING_STEPS[3].question}`;
      } else if (stepIndex === 3) {
        const faqItem = [{ pergunta: "Dúvidas mais comuns", resposta: userMessage }];
        await pool.query(
          "UPDATE assistant_configs SET faq = $2::jsonb, commercial_info = $3, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, JSON.stringify(faqItem), userMessage],
        );
        updatedField = "faq";
        reply = `Ótimo, já sei responder essas dúvidas comuns!\n\n${ONBOARDING_STEPS[4].question}`;
      } else {
        const greeting = buildDefaultGreeting(cfg.company_name || ctx.tenantName);
        await pool.query(
          `UPDATE assistant_configs
           SET handoff_rules = $2::jsonb,
               greeting_message = CASE WHEN greeting_message = '' THEN $3 ELSE greeting_message END,
               updated_at = now()
           WHERE tenant_id = $1`,
          [
            session.tenantId,
            JSON.stringify({ quando_encaminhar: userMessage }),
            greeting,
          ],
        );
        await pool.query(
          "UPDATE tenants SET onboarding_completed = true, updated_at = now() WHERE id = $1",
          [session.tenantId],
        );
        updatedField = "handoff_rules";
        onboardingCompleted = true;
        reply = `Tudo pronto! Configurei o atendimento da ${cfg.company_name || ctx.tenantName} com suas regras.\n\nAgora você já pode conectar seu WhatsApp pelo QR Code em Conta / WhatsApp ou continuar conversando comigo quando quiser ajustar mensagens, preços ou horários.`;
      }
    } else if (isAdminConfigInquiry(userMessage, topic)) {
      const companyName = cfg.company_name || ctx.tenantName;
      const effectiveGreeting = cfg.greeting_message?.trim() || buildDefaultGreeting(companyName);
      reply = formatCurrentConfigSummary(
        cfg,
        memories,
        upcomingAppointments,
        pendingReminders,
      );

      if (aiQuotaAllowed && hasAnyIntelligenceProvider()) {
        try {
          const remote = await callKairosIntelligence({
            tenantId: session.tenantId,
            role: "kairos_admin",
            userId: session.userId,
            channel: "in_app",
            message: userMessage,
            context: {
              isInquiry: true,
              nowIso: new Date().toISOString(),
              companyName,
              greetingMessage: effectiveGreeting,
              servicesSummary: cfg.services_summary,
              businessHours: cfg.business_hours,
              qualificationQuestions: cfg.qualification_questions,
              handoffRules: cfg.handoff_rules,
              commercialInfo: cfg.commercial_info,
              faq: cfg.faq,
              toneOfVoice: cfg.tone_of_voice,
              memories,
              upcomingAppointments: upcomingAppointments.map((a) => ({
                title: a.title,
                startsAt: a.startsAt.toISOString(),
                status: a.status,
              })),
              pendingReminders: pendingReminders.map((r) => ({
                message: r.message,
                sendAt: r.sendAt.toISOString(),
              })),
              recentHistory,
            },
          });
          if (remote.reply?.trim()) {
            reply = remote.reply.trim();
          }
          await pool.query(
            `INSERT INTO ai_usage_ledger (tenant_id, source, model, prompt_tokens, completion_tokens, tool_calls)
             VALUES ($1, 'kairos_config', $2, $3, $4, $5)`,
            [
              session.tenantId,
              remote.model ?? "kairos-intelligence",
              remote.promptTokens ?? 0,
              remote.completionTokens ?? 0,
              remote.toolCalls ?? 0,
            ],
          );
        } catch (aiErr) {
          console.warn("[painel/assistant] fallback local após erro no KAIROS Intelligence:", aiErr);
        }
      } else if (quotaExceeded) {
        reply = `${reply}\n\nAviso: o limite mensal de tokens do seu teste/plano foi atingido. Assine ou faça upgrade em Conta / Plano para continuar usando a IA.`;
      }
    } else if (isAdminScheduleIntent(userMessage, topic)) {
      const tenantId = session.tenantId;
      const parsedSchedule = parseAdminScheduleCommand(userMessage);
      const targetPhone = normalizeWhatsAppPhone(
        parsedSchedule?.explicitPhone || ctx.whatsappPhone || "",
      );

      async function saveOwnerAppointment(params: {
        title: string;
        serviceName: string;
        startsAt: Date;
        durationMinutes: number;
        notes: string;
        reminderMinutesBefore: number;
        isAnnualBirthday?: boolean;
      }): Promise<string> {
        const endsAt = new Date(params.startsAt.getTime() + params.durationMinutes * 60_000);
        if (hasAppointmentConflict(upcomingAppointments, params.startsAt, endsAt)) {
          return `Já existe outro compromisso na sua Agenda próximo a ${formatBrDateTime(params.startsAt)}. Me informe outro dia ou horário para eu agendar sem conflito.`;
        }

        const apptRes = await pool.query<{ id: string }>(
          `INSERT INTO appointments (tenant_id, contact_id, conversation_id, title, service_name, starts_at, ends_at, status, notes)
           VALUES ($1, NULL, NULL, $2, $3, $4, $5, 'scheduled', $6)
           RETURNING id`,
          [
            tenantId,
            params.title,
            params.serviceName,
            params.startsAt,
            endsAt,
            params.notes,
          ],
        );
        const appointmentId = apptRes.rows[0].id;
        updatedField = "appointments";

        const gcalResult = await syncItemToTenantGoogleCalendar(pool, tenantId, {
          table: "appointments",
          rowId: appointmentId,
          title: params.title,
          description: params.notes,
          startsAt: params.startsAt,
          endsAt,
          isAnnualBirthday: params.isAnnualBirthday ?? isBirthdayText(params.title, params.notes),
        });
        const gcalLine = gcalResult.synced
          ? "\nAvisos no celular (1 dia antes e 1 hora antes) programados automaticamente na sua agenda."
          : "";

        const reminderAt = computeReminderSendAt(
          params.startsAt,
          params.reminderMinutesBefore,
        );
        if (reminderAt && targetPhone) {
          const reminderMessage = `Lembrete KAIROS: você tem "${params.title}" em ${formatBrDateTime(params.startsAt)}.`;
          await pool.query(
            `INSERT INTO reminders (tenant_id, contact_id, conversation_id, appointment_id, target_phone, message, send_at, status)
             VALUES ($1, NULL, NULL, $2, $3, $4, $5, 'pending')`,
            [
              tenantId,
              appointmentId,
              targetPhone,
              reminderMessage,
              reminderAt,
            ],
          );
          updatedField = "appointments_and_reminders";
          return `Compromisso "${params.title}" salvo na Agenda para ${formatBrDateTime(params.startsAt)}.\nLembrete automático programado no WhatsApp (${targetPhone}) para ${formatBrDateTime(reminderAt)}.${gcalLine}\nVocê pode acompanhar tudo na aba Operação.`;
        }

        if (!targetPhone) {
          return `Compromisso "${params.title}" salvo na Agenda para ${formatBrDateTime(params.startsAt)}.${gcalLine}\nConecte um número em Conta / WhatsApp para eu conseguir disparar também o lembrete automático no seu WhatsApp.`;
        }

        return `Compromisso "${params.title}" salvo na Agenda para ${formatBrDateTime(params.startsAt)}.${gcalLine} Você pode acompanhar tudo na aba Operação.`;
      }

      if (parsedSchedule) {
        if (parsedSchedule.kind === "appointment") {
          reply = await saveOwnerAppointment({
            title: parsedSchedule.title,
            serviceName: parsedSchedule.isAnnualBirthday ? "Aniversário" : "Compromisso pessoal",
            startsAt: parsedSchedule.startsAt,
            durationMinutes: 60,
            notes: parsedSchedule.isAnnualBirthday
              ? "Aniversário anual salvo via Meu Assistente"
              : "Agendado via Meu Assistente",
            reminderMinutesBefore: parsedSchedule.reminderMinutesBefore,
            isAnnualBirthday: parsedSchedule.isAnnualBirthday,
          });
        } else if (targetPhone && parsedSchedule.startsAt.getTime() > Date.now()) {
          const remInsert = await pool.query<{ id: string }>(
            `INSERT INTO reminders (tenant_id, contact_id, conversation_id, target_phone, message, send_at, status)
             VALUES ($1, NULL, NULL, $2, $3, $4, 'pending')
             RETURNING id`,
            [
              session.tenantId,
              targetPhone,
              `Lembrete KAIROS: ${parsedSchedule.title}.`,
              parsedSchedule.startsAt,
            ],
          );
          const gcalRem = await syncItemToTenantGoogleCalendar(pool, session.tenantId, {
            table: "reminders",
            rowId: remInsert.rows[0].id,
            title: `Lembrete: ${parsedSchedule.title}`,
            description: "Lembrete pessoal salvo via Meu Assistente",
            startsAt: parsedSchedule.startsAt,
            isAnnualBirthday: parsedSchedule.isAnnualBirthday,
          });
          updatedField = "reminders";
          const gcalNote = gcalRem.synced ? " Lembrete também ativo no seu celular!" : "";
          reply = `Lembrete salvo para ${formatBrDateTime(parsedSchedule.startsAt)} no WhatsApp (${targetPhone}): "${parsedSchedule.title}".${gcalNote} Você pode acompanhar na aba Operação.`;
        } else if (!targetPhone) {
          const taskInsert = await pool.query<{ id: string }>(
            `INSERT INTO tasks (tenant_id, title, description, priority, status, due_at, created_by)
             VALUES ($1, $2, 'Lembrete criado via Meu Assistente (WhatsApp ainda não conectado).', 'medium', 'open', $3, 'human')
             RETURNING id`,
            [session.tenantId, parsedSchedule.title.slice(0, 180), parsedSchedule.startsAt],
          );
          const gcalTask = await syncItemToTenantGoogleCalendar(pool, session.tenantId, {
            table: "tasks",
            rowId: taskInsert.rows[0].id,
            title: parsedSchedule.title.slice(0, 180),
            description: "Lembrete salvo via Meu Assistente",
            startsAt: parsedSchedule.startsAt,
            isAnnualBirthday: parsedSchedule.isAnnualBirthday,
          });
          updatedField = "tasks";
          const gcalNote = gcalTask.synced
            ? " Aviso automático no celular já programado (1 dia antes e 1 hora antes)."
            : "";
          reply = `Anotei "${parsedSchedule.title}" para ${formatBrDateTime(parsedSchedule.startsAt)}.${gcalNote} Assim que você conectar seu WhatsApp em Conta / WhatsApp, também passo a enviar o lembrete automático por mensagem.`;
        } else {
          reply = "Esse horário já passou. Me informe uma data e horário futuros para eu programar o lembrete.";
        }
      } else {
        let handledByAi = false;
        if (aiQuotaAllowed && hasAnyIntelligenceProvider()) {
          try {
            const companyName = cfg.company_name || ctx.tenantName;
            const remote = await callKairosIntelligence({
              tenantId: session.tenantId,
              role: "kairos_admin",
              userId: session.userId,
              channel: "in_app",
              message: userMessage,
              context: {
                isInquiry: false,
                enableAdminScheduleTools: true,
                nowIso: new Date().toISOString(),
                companyName,
                greetingMessage: cfg.greeting_message?.trim() || buildDefaultGreeting(companyName),
                upcomingAppointments: upcomingAppointments.map((a) => ({
                  title: a.title,
                  startsAt: a.startsAt.toISOString(),
                  status: a.status,
                })),
                recentHistory,
              },
            });

            const actions = remote.actions ?? [];
            for (const act of actions) {
              if (act.type === "create_appointment") {
                const startsAt = new Date(act.starts_at_iso);
                if (!Number.isNaN(startsAt.getTime())) {
                  reply = await saveOwnerAppointment({
                    title: act.title,
                    serviceName: act.service_name || "Compromisso pessoal",
                    startsAt,
                    durationMinutes: act.duration_minutes ?? 60,
                    notes: act.notes || "Agendado via Meu Assistente",
                    reminderMinutesBefore: act.auto_reminder_minutes_before ?? 120,
                    isAnnualBirthday: isBirthdayText(act.title, act.notes),
                  });
                  handledByAi = true;
                  break;
                }
              } else if (act.type === "create_reminder") {
                const sendAt = new Date(act.send_at_iso);
                if (!Number.isNaN(sendAt.getTime()) && sendAt.getTime() > Date.now() && targetPhone) {
                  const aiRemInsert = await pool.query<{ id: string }>(
                    `INSERT INTO reminders (tenant_id, contact_id, conversation_id, target_phone, message, send_at, status)
                     VALUES ($1, NULL, NULL, $2, $3, $4, 'pending')
                     RETURNING id`,
                    [session.tenantId, targetPhone, act.message, sendAt],
                  );
                  await syncItemToTenantGoogleCalendar(pool, session.tenantId, {
                    table: "reminders",
                    rowId: aiRemInsert.rows[0].id,
                    title: `Lembrete: ${act.message.slice(0, 140)}`,
                    description: act.message,
                    startsAt: sendAt,
                    isAnnualBirthday: isBirthdayText(act.message),
                  });
                  updatedField = "reminders";
                  reply = `Lembrete salvo para ${formatBrDateTime(sendAt)} no WhatsApp (${targetPhone}): "${act.message}".`;
                  handledByAi = true;
                  break;
                }
              }
            }
          } catch (aiErr) {
            console.warn("[painel/assistant] fallback agenda IA:", aiErr);
          }
        }

        if (!handledByAi) {
          reply =
            'Para eu guardar na sua Agenda e programar o lembrete automático, me informe o dia e a hora (por exemplo: "dia 01/10 às 08:00").';
        }
      }
    } else {
      // Configuração contínua conversacional
      const lower = userMessage.toLowerCase();
      const detectedTopic =
        topic !== "auto"
          ? topic
          : lower.includes("horário") || lower.includes("horario") || lower.includes("abre") || lower.includes("fecha")
            ? "hours"
            : lower.includes("serviço") || lower.includes("servico") || lower.includes("produto") || lower.includes("oferece")
              ? "services"
              : lower.includes("sauda") || lower.includes("boas-vindas") || lower.includes("boas vindas") || lower.includes("olá")
                ? "greeting"
                : lower.includes("pergunta") || lower.includes("perguntar") || lower.includes("qualifica")
                  ? "questions"
                  : lower.includes("encaminha") || lower.includes("transfer") || lower.includes("humano")
                    ? "handoff"
                    : lower.includes("tom") || lower.includes("formal") || lower.includes("informal") || lower.includes("descontra")
                      ? "tone"
                      : lower.includes("preço") || lower.includes("preco") || lower.includes("endereço") || lower.includes("pix") || lower.includes("comercial")
                        ? "commercial"
                        : lower.includes("tarefa") || lower.includes("lembrar de") || lower.includes("pendência") || lower.includes("pendencia")
                          ? "task"
                          : "faq";

      const snapshotCfg: AssistantConfigRow = { ...cfg };

      if (detectedTopic === "task") {
        await pool.query(
          `INSERT INTO tasks (tenant_id, title, description, priority, status, created_by)
           VALUES ($1, $2, 'Criada pelo chat de configuração com o KAIROS.', 'medium', 'open', 'human')`,
          [session.tenantId, userMessage.slice(0, 180)],
        );
        updatedField = "tasks";
        reply = `Tarefa registrada na aba Agenda e Tarefas: "${userMessage}".`;
      } else if (detectedTopic === "hours") {
        snapshotCfg.business_hours = { texto: userMessage };
        await pool.query(
          "UPDATE assistant_configs SET business_hours = $2::jsonb, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, JSON.stringify(snapshotCfg.business_hours)],
        );
        updatedField = "business_hours";
        reply = `Atualizei os horários de atendimento para: "${userMessage}".`;
      } else if (detectedTopic === "services") {
        snapshotCfg.services_summary = userMessage;
        await pool.query(
          "UPDATE assistant_configs SET services_summary = $2, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, userMessage],
        );
        updatedField = "services_summary";
        reply = "Atualizei a lista de serviços e ofertas que apresento aos seus clientes!";
      } else if (detectedTopic === "greeting") {
        const cleanGreeting = extractGreetingValue(userMessage);
        snapshotCfg.greeting_message = cleanGreeting;
        await pool.query(
          "UPDATE assistant_configs SET greeting_message = $2, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, cleanGreeting],
        );
        updatedField = "greeting_message";
        reply = `Combinado! Nova mensagem de boas-vindas salva:\n"${cleanGreeting}"`;
      } else if (detectedTopic === "questions") {
        const nextQuestions = Array.isArray(cfg.qualification_questions)
          ? [...cfg.qualification_questions.slice(-5), userMessage]
          : [userMessage];
        snapshotCfg.qualification_questions = nextQuestions;
        await pool.query(
          "UPDATE assistant_configs SET qualification_questions = $2::jsonb, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, JSON.stringify(nextQuestions)],
        );
        updatedField = "qualification_questions";
        reply = "Perfeito! Passei a incluir essa pergunta durante os primeiros atendimentos.";
      } else if (detectedTopic === "handoff") {
        snapshotCfg.handoff_rules = { quando_encaminhar: userMessage };
        await pool.query(
          "UPDATE assistant_configs SET handoff_rules = $2::jsonb, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, JSON.stringify(snapshotCfg.handoff_rules)],
        );
        updatedField = "handoff_rules";
        reply = "Regra de encaminhamento atualizada! Sempre que acontecer isso, sinalizo como pendente para você.";
      } else if (detectedTopic === "tone") {
        snapshotCfg.tone_of_voice = userMessage;
        await pool.query(
          "UPDATE assistant_configs SET tone_of_voice = $2, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, userMessage],
        );
        updatedField = "tone_of_voice";
        reply = `Entendido! Ajustei meu tom de comunicação para: "${userMessage}".`;
      } else if (detectedTopic === "commercial") {
        snapshotCfg.commercial_info = userMessage;
        await pool.query(
          "UPDATE assistant_configs SET commercial_info = $2, updated_at = now() WHERE tenant_id = $1",
          [session.tenantId, userMessage],
        );
        updatedField = "commercial_info";
        reply = "Informações comerciais atualizadas com sucesso!";
      } else {
        await pool.query(
          `INSERT INTO business_memories (tenant_id, category, title, content, active)
           VALUES ($1, 'faq', 'Instrução via KAIROS', $2, true)`,
          [session.tenantId, userMessage],
        );
        updatedField = "business_memories";
        reply = "Anotei essa informação na memória comercial da sua empresa para usar nas próximas respostas!";
      }

      // Enriquecimento opcional pelo KAIROS Intelligence / provedores configurados
      if (aiQuotaAllowed && hasAnyIntelligenceProvider()) {
        try {
          const companyName = snapshotCfg.company_name || ctx.tenantName;
          const remote = await callKairosIntelligence({
            tenantId: session.tenantId,
            role: "kairos_admin",
            userId: session.userId,
            channel: "in_app",
            message: `O dono da empresa pediu a seguinte atualização (${updatedField}): ${userMessage}. Responda de forma curta e amigável confirmando o ajuste.`,
            context: {
              isInquiry: false,
              updatedField,
              companyName,
              greetingMessage:
                snapshotCfg.greeting_message?.trim() || buildDefaultGreeting(companyName),
              servicesSummary: snapshotCfg.services_summary,
              businessHours: snapshotCfg.business_hours,
              qualificationQuestions: snapshotCfg.qualification_questions,
              handoffRules: snapshotCfg.handoff_rules,
              commercialInfo: snapshotCfg.commercial_info,
              faq: snapshotCfg.faq,
              toneOfVoice: snapshotCfg.tone_of_voice,
              memories,
              recentHistory,
            },
          });
          if (remote.reply?.trim()) {
            reply = remote.reply.trim();
          }
          await pool.query(
            `INSERT INTO ai_usage_ledger (tenant_id, source, model, prompt_tokens, completion_tokens, tool_calls)
             VALUES ($1, 'kairos_config', $2, $3, $4, $5)`,
            [
              session.tenantId,
              remote.model ?? "kairos-intelligence",
              remote.promptTokens ?? 0,
              remote.completionTokens ?? 0,
              remote.toolCalls ?? 1,
            ],
          );
        } catch (aiErr) {
          console.warn("[painel/assistant] fallback local após erro no KAIROS Intelligence:", aiErr);
        }
      } else if (quotaExceeded) {
        reply = `${reply}\n\n(Aviso: o limite de tokens do seu período de teste/plano foi atingido. Assine um plano em Conta / Plano para liberar novas respostas de IA.)`;
      }
    }

    const refreshed = await pool.query<AssistantConfigRow>(
      `SELECT company_name, services_summary, business_hours, qualification_questions,
              handoff_rules, commercial_info, faq, tone_of_voice, greeting_message
       FROM assistant_configs
       WHERE tenant_id = $1
       LIMIT 1`,
      [session.tenantId],
    );

    const updatedConfig = refreshed.rows[0] ?? cfg;

    return NextResponse.json({
      ok: true,
      reply,
      updatedField,
      onboardingCompleted,
      quotaExceeded,
      stepIndex: computeCurrentStep(updatedConfig, onboardingCompleted),
      config: updatedConfig,
    });
  } catch (err) {
    if (err instanceof RolePermissionError) {
      return NextResponse.json({ error: "forbidden_role" }, { status: 403 });
    }
    console.error("[painel/assistant POST] erro:", err);
    return NextResponse.json({ error: "assistant_update_failed" }, { status: 500 });
  }
}
