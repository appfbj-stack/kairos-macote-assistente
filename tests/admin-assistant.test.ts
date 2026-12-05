import { describe, expect, it, vi } from "vitest";
import {
  buildDefaultGreeting,
  extractGreetingValue,
  formatCurrentConfigSummary,
  isAdminConfigInquiry,
  isAdminScheduleIntent,
  parseAdminScheduleCommand,
} from "@/lib/intelligence/admin-assistant";
import { computeReminderSendAt } from "@/lib/intelligence/tools";
import { callKairosIntelligence } from "@/lib/intelligence/client";

describe("Admin assistant config inquiry & greeting prompt injection", () => {
  it("distinguishes owner questions about current behavior from update commands", () => {
    expect(isAdminConfigInquiry("Mas eu quero saber o que que você fala")).toBe(true);
    expect(
      isAdminConfigInquiry(
        "Então você me diz o que que tá programado para você falar quando a pessoa",
      ),
    ).toBe(true);
    expect(
      isAdminConfigInquiry("O que você fala quando um cliente entra em contato?"),
    ).toBe(true);
    expect(isAdminConfigInquiry("Qual sua mensagem de boas-vindas?")).toBe(true);

    expect(isAdminConfigInquiry("Mudar saudação para Oi, eu sou o Kairos")).toBe(false);
    expect(isAdminConfigInquiry("Atendemos de segunda a sexta das 8h às 18h")).toBe(false);
    expect(isAdminConfigInquiry("Criar tarefa: ligar para cliente")).toBe(false);
    expect(isAdminConfigInquiry("Qual sua mensagem de boas-vindas?", "greeting")).toBe(false);
  });

  it("extracts clean greeting text and builds friendly summary", () => {
    expect(
      extractGreetingValue('Mudar mensagem inicial para "Oi, eu sou o KAIROS da Kairos Tecnologia!"'),
    ).toBe("Oi, eu sou o KAIROS da Kairos Tecnologia!");
    expect(extractGreetingValue("Alterar saudação: Olá, como posso te ajudar?")).toBe(
      "Olá, como posso te ajudar?",
    );

    const summary = formatCurrentConfigSummary({
      company_name: "Kairos Tecnologia",
      services_summary: "Assistentes de IA",
      business_hours: { texto: "Seg a Sex 08h às 18h" },
      qualification_questions: ["Qual seu nome?"],
      handoff_rules: { quando_encaminhar: "Quando pedir orçamento" },
      commercial_info: "",
      faq: [],
      tone_of_voice: "cordial e objetivo",
      greeting_message: "",
    });
    expect(summary).toContain(buildDefaultGreeting("Kairos Tecnologia"));
    expect(summary).toContain("Seg a Sex 08h às 18h");
    expect(summary).toContain("Qual seu nome?");
  });

  it("injects greetingMessage, qualificationQuestions, and first-contact rule into WhatsApp and admin prompts", async () => {
    const promptsCaptured: string[] = [];

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "{}")) as {
        messages?: Array<{ role?: string; content?: string }>;
      };
      const sysPrompt = payload.messages?.find((m) => m.role === "system")?.content ?? "";
      promptsCaptured.push(sysPrompt);
      return new Response(
        JSON.stringify({
          model: "MiniMax-M3.1-Flash",
          choices: [{ message: { content: "Oi! Eu sou o KAIROS da Kairos Tecnologia." } }],
          usage: { prompt_tokens: 50, completion_tokens: 12 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    await callKairosIntelligence(
      {
        tenantId: "t1",
        role: "customer_attendant",
        channel: "whatsapp",
        message: "Oi",
        context: {
          companyName: "Kairos Tecnologia",
          greetingMessage: "Oi, eu sou o KAIROS, seu assistente da Kairos Tecnologia!",
          qualificationQuestions: ["Qual é o seu nome?", "Qual serviço procura?"],
          isFirstContact: true,
        },
      },
      {
        baseUrl: "",
        internalSecret: "",
        minimaxApiKey: "mm-test",
        fetchImpl: fetchMock,
      },
    );

    expect(promptsCaptured[0]).toContain(
      'Mensagem de boas-vindas configurada para o primeiro contato: "Oi, eu sou o KAIROS, seu assistente da Kairos Tecnologia!".',
    );
    expect(promptsCaptured[0]).toContain('["Qual é o seu nome?","Qual serviço procura?"]');
    expect(promptsCaptured[0]).toContain("Como esta é a primeira mensagem do cliente nesta conversa");

    await callKairosIntelligence(
      {
        tenantId: "t1",
        role: "kairos_admin",
        channel: "in_app",
        message: "O que você fala quando um cliente entra em contato?",
        context: {
          isInquiry: true,
          companyName: "Kairos Tecnologia",
          greetingMessage: "Oi, eu sou o KAIROS, seu assistente da Kairos Tecnologia!",
        },
      },
      {
        baseUrl: "",
        internalSecret: "",
        minimaxApiKey: "mm-test",
        fetchImpl: fetchMock,
      },
    );

    expect(promptsCaptured[1]).toContain(
      'Saudação inicial programada para o WhatsApp: "Oi, eu sou o KAIROS, seu assistente da Kairos Tecnologia!".',
    );
    expect(promptsCaptured[1]).toContain("NUNCA responda apenas 'Combinado, vou te dizer'");
  });

  it("parses Portuguese personal appointments, 1-day-before reminders, and schedule vs inquiry intent", () => {
    expect(
      isAdminScheduleIntent(
        "Eu quero que você guarde para mim na minha agenda: dia 01/10 às 8 horas tenho compromisso, me lembre um dia antes",
      ),
    ).toBe(true);
    expect(isAdminScheduleIntent("O que tenho na minha agenda?")).toBe(false);
    expect(isAdminConfigInquiry("O que tenho na minha agenda?")).toBe(true);

    const now = new Date("2026-12-05T13:30:00Z");
    const parsedAppt = parseAdminScheduleCommand(
      "Eu quero que você guarde para mim na minha agenda: dia 01/10 às 8 horas tenho compromisso, me lembre um dia antes",
      now,
    );
    expect(parsedAppt).not.toBeNull();
    expect(parsedAppt?.kind).toBe("appointment");
    expect(parsedAppt?.startsAt.toISOString()).toBe(
      new Date("2027-10-01T08:00:00-03:00").toISOString(),
    );
    expect(parsedAppt?.reminderMinutesBefore).toBe(1440);
    const reminderAt = computeReminderSendAt(
      parsedAppt!.startsAt,
      parsedAppt!.reminderMinutesBefore,
      now,
    );
    expect(reminderAt?.toISOString()).toBe(
      new Date("2027-09-30T08:00:00-03:00").toISOString(),
    );

    const parsedReminder = parseAdminScheduleCommand(
      "Me lembre amanhã às 09:30 de enviar proposta no 15991710080",
      now,
    );
    expect(parsedReminder).not.toBeNull();
    expect(parsedReminder?.kind).toBe("reminder_only");
    expect(parsedReminder?.startsAt.toISOString()).toBe(
      new Date("2026-12-06T09:30:00-03:00").toISOString(),
    );
    expect(parsedReminder?.explicitPhone).toBe("5515991710080");
    expect(parsedReminder?.title).toContain("Enviar proposta");

    const parsedMonth = parseAdminScheduleCommand(
      "Agendar reunião dia 15 de outubro às 14h30 com aviso 2 horas antes",
      now,
    );
    expect(parsedMonth).not.toBeNull();
    expect(parsedMonth?.kind).toBe("appointment");
    expect(parsedMonth?.startsAt.toISOString()).toBe(
      new Date("2027-10-15T14:30:00-03:00").toISOString(),
    );
    expect(parsedMonth?.reminderMinutesBefore).toBe(120);
  });
});
