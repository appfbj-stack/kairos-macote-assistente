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
  /\b(mudar|alterar|trocar|atualizar|definir|colocar|adicionar|incluir|remover|apagar|criar\s+tarefa|anota|anote|salva|salve|registra|registre|passa\s+a\s+falar|a\s+partir\s+de\s+agora|quero\s+que\s+(?:voc[êe]|vc)\s+fale|fale\s+para\s+os\s+clientes|responda\s+que|diga\s+que)\b/i;

const INQUIRY_PATTERNS = [
  /\bo\s+que\s+(?:que\s+)?(?:voc[êe]|vc)\s+(?:fala|diz|responde|sabe|manda|envia|est[áa]|ta|t[áa])\b/i,
  /\bcomo\s+(?:voc[êe]|vc)\s+(?:fala|responde|atende|recebe|cumprimenta|est[áa]|ta|t[áa])\b/i,
  /\bquero\s+saber\b/i,
  /\bme\s+(?:diz|diga|fala|fale|mostra|mostre)\b/i,
  /\bmostr(?:a|ar)\s+/i,
  /\bqual\s+(?:[ée]\s+)?(?:a\s+|o\s+)?(?:sua|seu|mensagem|sauda|hor[áa]rio|tom|regra)/i,
  /\bquais\s+(?:s[ãa]o|os|as)\b/i,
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

  lines.push("", "Se quiser mudar a saudação ou qualquer regra acima, é só me dizer!");
  return lines.join("\n");
}
