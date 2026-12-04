export interface PlanCatalogItem {
  slug: "basico" | "essencial" | "profissional" | "escala";
  name: string;
  description: string;
  priceCents: number;
  priceLabel: string;
  highlight?: boolean;
  badge?: string;
  maxMessagesMonth: number;
  maxTokensMonth: number;
  maxAgentRunsMonth: number;
  maxToolCallsMonth: number;
  maxWhatsappSessions: number;
  features: string[];
}

export const DEFAULT_PLANS_CATALOG: PlanCatalogItem[] = [
  {
    slug: "basico",
    name: "Básico",
    description: "Para quem quer começar no automático com economia e atendimento 24h.",
    priceCents: 4799,
    priceLabel: "R$ 47,99",
    maxMessagesMonth: 1000,
    maxTokensMonth: 1000000,
    maxAgentRunsMonth: 1200,
    maxToolCallsMonth: 2000,
    maxWhatsappSessions: 1,
    features: [
      "1 instância de WhatsApp conectada",
      "Até 1.000 mensagens/mês (tokens inclusos)",
      "Configuração conversando com o KAIROS",
      "Assuma a conversa manual quando quiser",
    ],
  },
  {
    slug: "essencial",
    name: "Essencial",
    description: "Para autônomos e pequenos negócios organizarem o primeiro atendimento no WhatsApp.",
    priceCents: 9700,
    priceLabel: "R$ 97",
    maxMessagesMonth: 1500,
    maxTokensMonth: 1500000,
    maxAgentRunsMonth: 1500,
    maxToolCallsMonth: 3000,
    maxWhatsappSessions: 1,
    features: [
      "1 número de WhatsApp conectado",
      "Até 1.500 mensagens atendidas/mês",
      "Configuração conversando com o KAIROS",
      "Assuma a conversa manual quando quiser",
    ],
  },
  {
    slug: "profissional",
    name: "Profissional",
    description: "Mais capacidade para empresas em crescimento que recebem contatos todos os dias.",
    priceCents: 19700,
    priceLabel: "R$ 197",
    highlight: true,
    badge: "Mais escolhido",
    maxMessagesMonth: 5000,
    maxTokensMonth: 2500000,
    maxAgentRunsMonth: 5000,
    maxToolCallsMonth: 10000,
    maxWhatsappSessions: 1,
    features: [
      "1 número de WhatsApp conectado",
      "Até 5.000 mensagens atendidas/mês",
      "Qualificação inteligente de clientes",
      "Regras de encaminhamento para sua equipe",
    ],
  },
  {
    slug: "escala",
    name: "Escala",
    description: "Para empresas com alto fluxo diário de mensagens no WhatsApp.",
    priceCents: 34700,
    priceLabel: "R$ 347",
    maxMessagesMonth: 15000,
    maxTokensMonth: 8000000,
    maxAgentRunsMonth: 15000,
    maxToolCallsMonth: 30000,
    maxWhatsappSessions: 1,
    features: [
      "1 número de WhatsApp conectado",
      "Até 15.000 mensagens atendidas/mês",
      "Catálogo amplo de serviços e FAQ",
      "Prioridade no suporte e acompanhamento",
    ],
  },
];

export function formatCurrencyBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
}
