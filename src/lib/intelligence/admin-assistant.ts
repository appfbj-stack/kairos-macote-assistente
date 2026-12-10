import { normalizeWhatsAppPhone } from "@/lib/whatsapp/adapter";

export interface AdminAssistantConfigSnapshot {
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

export interface BusinessMemorySnapshot {
  category: string;
  title: string;
  content: string;
}

export interface AppointmentSummaryItem {
  title: string;
  startsAt: Date | string;
  status?: string;
}

export interface ReminderSummaryItem {
  message: string;
  sendAt: Date | string;
}

export interface ParsedAdminScheduleCommand {
  kind: "appointment" | "reminder_only";
  title: string;
  startsAt: Date;
  reminderMinutesBefore: number;
  inferredDefaultTime: boolean;
  explicitPhone: string | null;
  isAnnualBirthday: boolean;
}

const MONTH_MAP: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  março: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatBrDateTime(date: Date): string {
  const datePart = date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  });
  const timePart = date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
  return `${datePart} às ${timePart}`;
}

export function buildDefaultGreeting(companyName: string): string {
  const cleanCompany = companyName.trim() || "sua empresa";
  return `Olá! Eu sou o KAIROS, assistente virtual da ${cleanCompany}. Como posso te ajudar hoje?`;
}

export function extractGreetingValue(message: string): string {
  const raw = message.trim();
  if (!raw) return "";

  let cleaned = raw
    .replace(
      /^(?:mudar|alterar|trocar|definir|colocar)\s+(?:a\s+)?(?:mensagem\s+inicial|mensagem\s+de\s+boas[\s-]?vindas|sauda[çc][ãa]o)(?:\s+inicial)?\s*(?:para|pra|:)?\s*/i,
      "",
    )
    .trim();

  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith("“") && cleaned.endsWith("”"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  return cleaned || raw;
}

const EDIT_OR_COMMAND_REGEX =
  /\b(mudar|alterar|trocar|atualizar|definir|colocar|adicionar|incluir|remover|apagar|criar\s+tarefa|criar\s+lembrete|criar\s+compromisso|guarda|guarde|agend(?:ar|e)|marc(?:ar|e)|me\s+lembr[ae]|lembre-me|anota|anote|salva|salve|registra|registre|passa\s+a\s+falar|a\s+partir\s+de\s+agora|quero\s+que\s+(?:voc[êe]|vc)\s+fale|fale\s+para\s+os\s+clientes|responda\s+que|diga\s+que)\b/i;

const INQUIRY_PATTERNS = [
  /\bo\s+que\s+(?:que\s+)?(?:voc[êe]|vc)\s+(?:fala|diz|responde|sabe|manda|envia|est[áa]|ta|t[áa])\b/i,
  /\bo\s+que\s+(?:eu\s+)?tenho\s+na\s+(?:minha\s+)?agenda\b/i,
  /\bcomo\s+(?:voc[êe]|vc)\s+(?:fala|responde|atende|recebe|cumprimenta|est[áa]|ta|t[áa])\b/i,
  /\bquero\s+saber\b/i,
  /\bme\s+(?:diz|diga|fala|fale|mostra|mostre)\b/i,
  /\bmostr(?:a|ar)\s+/i,
  /\bqual\s+(?:[ée]\s+)?(?:a\s+|o\s+)?(?:sua|seu|mensagem|sauda|hor[áa]rio|tom|regra)/i,
  /\bquais\s+(?:s[ãa]o|os|as|meus|minhas)\b/i,
  /\b(?:o\s+que|como)\s+(?:est[áa]|ta|t[áa])\s+(?:programado|configurado|salvo|definido)\b/i,
  /\bsimul(?:a|e)\b/i,
  /\bexemplo\s+de\s+atendimento\b/i,
  /\bcomo\s+funciona\s+(?:seu|o)\s+atendimento\b/i,
];

export function isAdminConfigInquiry(message: string, topic = "auto"): boolean {
  if (topic !== "auto") return false;
  const clean = message.trim();
  if (!clean) return false;
  if (EDIT_OR_COMMAND_REGEX.test(clean)) return false;
  if (clean.endsWith("?")) return true;
  return INQUIRY_PATTERNS.some((pattern) => pattern.test(clean));
}

const SCHEDULE_INTENT_REGEX =
  /\b(agenda|agendar|agende|compromisso|reuni[ãa]o|consulta|anivers[áa]rio|niver|lembrete|me\s+lembr(?:e|ar)|lembre-me|marcar\s+(?:dia|hor[áa]rio|para|pra)|guard(?:ar|a|e)\s+(?:para\s+mim\s+)?(?:na|em)\s+(?:minha\s+)?agenda|coloc(?:ar|a|e)\s+na\s+agenda)\b/i;

export function isAdminScheduleIntent(message: string, topic = "auto"): boolean {
  if (topic === "schedule") return true;
  if (topic !== "auto") return false;
  const clean = message.trim();
  if (!clean) return false;
  if (isAdminConfigInquiry(clean, "auto")) return false;
  return SCHEDULE_INTENT_REGEX.test(clean);
}

function buildBrazilIsoDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  const iso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00-03:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;

  // Valida que mês/dia não transbordaram (ex.: 31/02)
  const brShifted = new Date(parsed.getTime() - 3 * 60 * 60 * 1000);
  if (
    brShifted.getUTCFullYear() !== year ||
    brShifted.getUTCMonth() + 1 !== month ||
    brShifted.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

const ADVANCE_PATTERNS = [
  /(?:e\s+)?(?:me\s+lembr(?:e|ar)|lembre-me|avis(?:e|ar)|com\s+aviso(?:\s+de)?|lembrete(?:\s+de)?)\s+(?:(?:na\s+)?v[ée]spera|(?:um|uma|1)\s+dia\s+antes|24\s*h(?:oras)?\s+antes|\d+\s+dias?\s+antes|(?:\d+|uma|um)\s+horas?\s+antes|\d+\s+minutos?\s+antes)/gi,
  /\b(?:(?:na\s+)?v[ée]spera|(?:um|uma|1)\s+dia\s+antes|24\s*h(?:oras)?\s+antes|\d+\s+dias?\s+antes|(?:\d+|uma|um)\s+horas?\s+antes|\d+\s+minutos?\s+antes)\b/gi,
];

function extractReminderAdvance(message: string): { minutes: number; hasExplicitAdvance: boolean } {
  const daysMatch = message.match(/\b(\d+)\s+dias?\s+antes\b/i);
  if (daysMatch) {
    const mins = Math.min(Math.max(Number(daysMatch[1]) * 1440, 10), 43200);
    return { minutes: mins, hasExplicitAdvance: true };
  }

  if (/\b(?:(?:na\s+)?v[ée]spera|(?:um|uma)\s+dia\s+antes|24\s*h(?:oras)?\s+antes)\b/i.test(message)) {
    return { minutes: 1440, hasExplicitAdvance: true };
  }

  const hoursMatch = message.match(/\b(\d+|uma|um)\s+horas?\s+antes\b/i);
  if (hoursMatch) {
    const rawVal = hoursMatch[1].toLowerCase();
    const hours = rawVal === "um" || rawVal === "uma" ? 1 : Number(rawVal);
    return {
      minutes: Math.min(Math.max(hours * 60, 10), 43200),
      hasExplicitAdvance: true,
    };
  }

  const minsMatch = message.match(/\b(\d+)\s+minutos?\s+antes\b/i);
  if (minsMatch) {
    return {
      minutes: Math.min(Math.max(Number(minsMatch[1]), 10), 43200),
      hasExplicitAdvance: true,
    };
  }

  return { minutes: 120, hasExplicitAdvance: false };
}

export function parseAdminScheduleCommand(
  message: string,
  now: Date = new Date(),
): ParsedAdminScheduleCommand | null {
  const raw = message.trim();
  if (!raw) return null;

  // 1. Extrai telefone opcional se houver número BR completo no texto
  let explicitPhone: string | null = null;
  const phoneMatch = raw.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?[\s.-]*)\d{4,5}[\s.-]*\d{4}\b/);
  let work = raw;
  if (phoneMatch) {
    const normalized = normalizeWhatsAppPhone(phoneMatch[0]);
    if (normalized) {
      explicitPhone = normalized;
      work = work.replace(phoneMatch[0], " ");
    }
  }

  // 2. Identifica antecedência e remove cláusula de aviso antes de buscar hora/data
  const advance = extractReminderAdvance(work);
  let withoutAdvance = work;
  for (const pat of ADVANCE_PATTERNS) {
    withoutAdvance = withoutAdvance.replace(pat, " ");
  }

  // 3. Tipo: compromisso de agenda (inclui aniversários) vs lembrete simples
  const isAnnualBirthday = /\b(anivers[áa]rio|niver|birthday)\b/i.test(raw);
  const isAppointment =
    isAnnualBirthday ||
    /(?:^|[\s,:;.!?-])(agenda|agendar|agende|compromisso|reuni[ãa]o|consulta|marc(?:ar|a|e)|guard(?:ar|a|e)\s+(?:para\s+mim\s+)?(?:na|em)\s+(?:minha\s+)?agenda|coloc(?:ar|a|e)\s+na\s+agenda)(?=$|[\s,:;.!?-])/i.test(
      raw,
    );
  const kind: ParsedAdminScheduleCommand["kind"] = isAppointment ? "appointment" : "reminder_only";
  const reminderMinutesBefore =
    kind === "appointment" ? advance.minutes : advance.hasExplicitAdvance ? advance.minutes : 0;

  // 4. Horário
  let hour = 9;
  let minute = 0;
  let inferredDefaultTime = true;
  let matchedTimeSnippet = "";

  const noonMatch = withoutAdvance.match(/\bmeio[\s-]?dia\b/i);
  const colonOrHMatch = withoutAdvance.match(
    /(?:[àa]s?\s*)?(\d{1,2})\s*[:h]\s*(\d{2})(?:\s*h(?:oras?)?)?\b/i,
  );
  const hourOnlyMatch = withoutAdvance.match(/(?:[àa]s?\s*)?(\d{1,2})\s*(?:h\b|horas?\b)/i);

  if (noonMatch) {
    hour = 12;
    minute = 0;
    inferredDefaultTime = false;
    matchedTimeSnippet = noonMatch[0];
  } else if (colonOrHMatch) {
    const h = Number(colonOrHMatch[1]);
    const m = Number(colonOrHMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      hour = h;
      minute = m;
      inferredDefaultTime = false;
      matchedTimeSnippet = colonOrHMatch[0];
    }
  } else if (hourOnlyMatch) {
    const h = Number(hourOnlyMatch[1]);
    if (h >= 0 && h <= 23) {
      hour = h;
      minute = 0;
      inferredDefaultTime = false;
      matchedTimeSnippet = hourOnlyMatch[0];
    }
  }

  // 5. Data (no calendário de Brasília -03:00)
  const brNow = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  const brYear = brNow.getUTCFullYear();
  let startsAt: Date | null = null;
  let matchedDateSnippet = "";

  const slashMatch = withoutAdvance.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  const monthNameMatch = withoutAdvance.match(
    /\b(\d{1,2})\s+de\s+(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+(?:de\s+)?(\d{4}))?\b/i,
  );
  const relDayMatch = withoutAdvance.match(
    /(?:^|[\s,:;.!?-])(depois\s+de\s+amanh[ãa]|amanh[ãa]|hoje)(?=$|[\s,:;.!?-])/i,
  );

  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const rawYear = slashMatch[3];
    let year = rawYear
      ? rawYear.length === 2
        ? 2000 + Number(rawYear)
        : Number(rawYear)
      : brYear;

    let candidate = buildBrazilIsoDate(year, month, day, hour, minute);
    if (candidate && !rawYear && candidate.getTime() <= now.getTime()) {
      year += 1;
      candidate = buildBrazilIsoDate(year, month, day, hour, minute);
    }
    startsAt = candidate;
    matchedDateSnippet = slashMatch[0];
  } else if (monthNameMatch) {
    const day = Number(monthNameMatch[1]);
    const month = MONTH_MAP[monthNameMatch[2].toLowerCase()] ?? 0;
    const rawYear = monthNameMatch[3];
    let year = rawYear ? Number(rawYear) : brYear;

    let candidate = buildBrazilIsoDate(year, month, day, hour, minute);
    if (candidate && !rawYear && candidate.getTime() <= now.getTime()) {
      year += 1;
      candidate = buildBrazilIsoDate(year, month, day, hour, minute);
    }
    startsAt = candidate;
    matchedDateSnippet = monthNameMatch[0];
  } else if (relDayMatch) {
    const token = relDayMatch[1].toLowerCase();
    const offsetDays = token.includes("depois") ? 2 : token.includes("amanh") ? 1 : 0;
    const targetUtc = new Date(
      Date.UTC(brNow.getUTCFullYear(), brNow.getUTCMonth(), brNow.getUTCDate() + offsetDays),
    );
    startsAt = buildBrazilIsoDate(
      targetUtc.getUTCFullYear(),
      targetUtc.getUTCMonth() + 1,
      targetUtc.getUTCDate(),
      hour,
      minute,
    );
    matchedDateSnippet = relDayMatch[0];
  }

  if (!startsAt) return null;

  // 6. Título limpo
  let title = withoutAdvance;
  if (matchedDateSnippet) {
    title = title.replace(matchedDateSnippet, " ");
  }
  if (matchedTimeSnippet) {
    title = title.replace(matchedTimeSnippet, " ");
  }
  title = title
    .replace(/\b(?:no|para\s+o|pro)\s+dia\b/gi, " ")
    .replace(/\bdia\b/gi, " ")
    .replace(/\b(?:eu\s+)?quero\s+que\s+(?:voc[êe]|vc)\s+/gi, " ")
    .replace(/\b(?:guard(?:ar|a|e)|agend(?:ar|a|e)|marc(?:ar|a|e)|coloc(?:ar|a|e)|me\s+lembr(?:e|ar)|lembre-me|cri(?:ar|a|e))\b/gi, " ")
    .replace(/\b(?:para\s+mim|pra\s+mim)\b/gi, " ")
    .replace(/\b(?:na|em)\s+(?:minha\s+)?agenda\b/gi, " ")
    .replace(/\btenho\b/gi, " ")
    .replace(/\b(?:no\s+whatsapp|no\s+telefone|pelo\s+whatsapp)\b/gi, " ")
    .replace(/^[\s,:;.!?-]+|[\s,:;.!?-]+$/g, "")
    .replace(/^(?:de|do|da|para|pra|a|o|um|uma)\s+/i, "")
    .replace(/\b(?:de|no|na|para|em)\s*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!title || /^compromisso$/i.test(title)) {
    title = kind === "appointment" ? "Compromisso agendado" : "Lembrete";
  } else {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  return {
    kind,
    title: title.slice(0, 160),
    startsAt,
    reminderMinutesBefore,
    inferredDefaultTime,
    explicitPhone,
    isAnnualBirthday,
  };
}

function stringifyBusinessHours(hours: AdminAssistantConfigSnapshot["business_hours"]): string {
  if (!hours || typeof hours !== "object") return "";
  const texto = typeof hours.texto === "string" ? hours.texto.trim() : "";
  if (texto) return texto;
  const serialized = JSON.stringify(hours);
  return serialized === "{}" ? "" : serialized;
}

function stringifyHandoff(rules: AdminAssistantConfigSnapshot["handoff_rules"]): string {
  if (!rules || typeof rules !== "object") return "";
  const quando = typeof rules.quando_encaminhar === "string" ? rules.quando_encaminhar.trim() : "";
  if (quando) return quando;
  const serialized = JSON.stringify(rules);
  return serialized === "{}" ? "" : serialized;
}

export function formatCurrentConfigSummary(
  cfg: AdminAssistantConfigSnapshot,
  memories: BusinessMemorySnapshot[] = [],
  upcomingAppointments: AppointmentSummaryItem[] = [],
  pendingReminders: ReminderSummaryItem[] = [],
): string {
  const company = cfg.company_name.trim() || "sua empresa";
  const customGreeting = cfg.greeting_message.trim();
  const greetingText = customGreeting || buildDefaultGreeting(company);
  const greetingLabel = customGreeting ? "" : " (padrão automática)";

  const lines = [
    `Hoje estou programado para atender os clientes da ${company} assim:`,
    "",
    `• Saudação inicial no WhatsApp${greetingLabel}: "${greetingText}"`,
    `• Empresa: ${company}`,
    `• Serviços: ${cfg.services_summary.trim() || "Atendimento geral da empresa"}`,
    `• Horários: ${stringifyBusinessHours(cfg.business_hours) || "Ainda não informado"}`,
    `• Tom de voz: ${cfg.tone_of_voice.trim() || "cordial e objetivo"}`,
  ];

  if (Array.isArray(cfg.qualification_questions) && cfg.qualification_questions.length > 0) {
    lines.push(`• Perguntas de qualificação: ${cfg.qualification_questions.join(" | ")}`);
  }

  lines.push(
    `• Quando encaminhar para humano: ${stringifyHandoff(cfg.handoff_rules) || "Quando o cliente pedir orçamento detalhado ou falar com atendente"}`,
  );

  if (cfg.commercial_info.trim()) {
    lines.push(`• Informações comerciais: ${cfg.commercial_info.trim()}`);
  }

  if (memories.length > 0) {
    lines.push(
      `• Memórias recentes: ${memories
        .slice(0, 5)
        .map((m) => m.content.trim())
        .filter(Boolean)
        .join(" | ")}`,
    );
  }

  if (upcomingAppointments.length > 0) {
    lines.push(
      `• Próximos compromissos na Agenda: ${upcomingAppointments
        .slice(0, 5)
        .map((a) => `${a.title} (${formatBrDateTime(new Date(a.startsAt))})`)
        .join(" | ")}`,
    );
  }

  if (pendingReminders.length > 0) {
    lines.push(
      `• Lembretes agendados no WhatsApp: ${pendingReminders
        .slice(0, 5)
        .map((r) => `${formatBrDateTime(new Date(r.sendAt))}: ${r.message.slice(0, 80)}`)
        .join(" | ")}`,
    );
  }

  lines.push("", "Se quiser mudar a saudação ou agendar um compromisso/lembrete, é só me dizer!");
  return lines.join("\n");
}
