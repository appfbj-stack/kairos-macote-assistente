import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkSimulatorQuota } from "@/lib/usage/guard";

export const dynamic = "force-dynamic";

type SegmentId = "clinica" | "estetica" | "oficina" | "imobiliaria" | "comercio";

const simulatorSchema = z.object({
  segment: z.enum(["clinica", "estetica", "oficina", "imobiliaria", "comercio"]),
  message: z.string().trim().min(1).max(350),
});

interface SegmentProfile {
  businessName: string;
  attendantGreeting: string;
  servicesKeywords: Array<{ keywords: string[]; reply: string }>;
  fallbackReply: string;
}

const SEGMENT_PROFILES: Record<SegmentId, SegmentProfile> = {
  clinica: {
    businessName: "Clínica Vida & Saúde",
    attendantGreeting:
      "Olá! Seja bem-vindo(a) à Clínica Vida & Saúde. Como posso te ajudar hoje?",
    servicesKeywords: [
      {
        keywords: ["horário", "horario", "agenda", "marcar", "consulta", "vaga"],
        reply:
          "Atendemos de segunda a sexta, das 08h às 19h, e aos sábados das 08h às 12h. Qual especialidade você procura e prefere manhã ou tarde para eu encaminhar à nossa recepção?",
      },
      {
        keywords: ["preço", "preco", "valor", "convênio", "convenio", "unimed", "plano"],
        reply:
          "Trabalhamos com consultas particulares a partir de R$ 180 e principais convênios. Me diga seu nome e qual especialidade deseja para confirmarmos a cobertura com nossa atendente.",
      },
      {
        keywords: ["endereço", "endereco", "onde", "fica", "estacionamento"],
        reply:
          "Estamos na Av. Central, 420 — Centro, com estacionamento conveniado no subsolo. Quer que eu já reserve um pré-agendamento com nossa equipe?",
      },
    ],
    fallbackReply:
      "Entendi! Posso tirar suas dúvidas sobre especialidades, valores ou pré-agendamento. Se preferir falar direto com nossa recepção humana, é só me informar seu nome e o melhor horário.",
  },
  estetica: {
    businessName: "Studio Lumière Estética",
    attendantGreeting:
      "Oi! Aqui é o atendimento do Studio Lumière. Quer saber sobre limpeza de pele, harmonização ou depilação?",
    servicesKeywords: [
      {
        keywords: ["preço", "preco", "valor", "limpeza", "botox", "depilação", "pacote"],
        reply:
          "Nossa Limpeza de Pele Profunda está R$ 160 e temos pacotes promocionais para depilação a laser e estética corporal. Qual tratamento despertou seu interesse para eu passar os detalhes?",
      },
      {
        keywords: ["horário", "horario", "agendar", "avaliação", "avaliacao", "sábado", "sabado"],
        reply:
          "Temos horários de terça a sábado, das 09h às 20h, e fazemos avaliação gratuita. Qual dia e turno ficam melhores para você?",
      },
    ],
    fallbackReply:
      "Perfeito! Fazemos avaliação personalizada antes de cada protocolo. Me conte qual procedimento você busca e seu nome para eu encaminhar à nossa especialista!",
  },
  oficina: {
    businessName: "Auto Center Prime",
    attendantGreeting:
      "Olá! Bem-vindo à Auto Center Prime. Precisa de revisão, troca de óleo, freios ou orçamento?",
    servicesKeywords: [
      {
        keywords: ["orçamento", "orcamento", "preço", "preco", "valor", "revisão", "revisao", "óleo", "oleo"],
        reply:
          "Fazemos revisão completa com check-up computadorizado. Para te passar uma estimativa precisa, me informe o modelo, ano do carro e qual serviço ou sintoma você notou!",
      },
      {
        keywords: ["horário", "horario", "guinho", "guincho", "hoje", "aberto"],
        reply:
          "Funcionamos de segunda a sexta das 08h às 18h e sábados até 13h. Se estiver com carro parado, me avise agora que priorizo para nosso consultor técnico te chamar!",
      },
    ],
    fallbackReply:
      "Combinado! Para agilizar seu atendimento com nosso mecânico chefe, me diga o modelo/ano do veículo e o que está acontecendo.",
  },
  imobiliaria: {
    businessName: "Nova Morada Imóveis",
    attendantGreeting:
      "Olá! Aqui é a equipe Nova Morada Imóveis. Você busca imóvel para comprar ou alugar?",
    servicesKeywords: [
      {
        keywords: ["alugar", "aluguel", "locação", "locacao", "apartamento", "casa"],
        reply:
          "Temos ótimas opções de casas e apartamentos para locação! Qual bairro você prefere, quantos quartos precisa e qual faixa de valor mensal procura?",
      },
      {
        keywords: ["comprar", "compra", "venda", "financiamento", "visita"],
        reply:
          "Trabalhamos com financiamento bancário e uso do FGTS. Me conte a região desejada e seu orçamento aproximado que já separo as melhores opções e encaminho ao corretor!",
      },
    ],
    fallbackReply:
      "Ótimo! Me diga se busca compra ou aluguel, o bairro de preferência e quantidade de quartos para eu enviar sugestões e conectar você com um corretor.",
  },
  comercio: {
    businessName: "Empório Sabor & Casa",
    attendantGreeting:
      "Oi! Obrigado por chamar o Empório Sabor & Casa. Quer ver nosso catálogo, prazos de entrega ou fazer um pedido?",
    servicesKeywords: [
      {
        keywords: ["entrega", "delivery", "frete", "prazo", "hoje", "pix"],
        reply:
          "Entregamos no mesmo dia para pedidos confirmados até as 16h e aceitamos Pix e cartão! Qual é o seu bairro para eu confirmar a taxa de entrega?",
      },
      {
        keywords: ["preço", "preco", "valor", "catálogo", "catalogo", "cardápio", "cardapio", "kit"],
        reply:
          "Temos cestas, kits presentes e itens artesanais a partir de R$ 49,90. Me diga o que você está procurando ou para qual ocasião seria, que já te indico as opções!",
      },
    ],
    fallbackReply:
      "Com certeza! Me fale qual produto você procura ou seu bairro de entrega que te respondo na hora (e se precisar fechar um pedido personalizado, chamo nosso atendente).",
  },
};

const MAX_DEMO_MESSAGES_PER_VISITOR = 6;
const RATE_WINDOW_MS = 30 * 60 * 1000;

interface IpBucket {
  count: number;
  resetAt: number;
}

const simulatorBuckets = new Map<string, IpBucket>();

function extractVisitorKey(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "demo-local";
}

function generateDemonstrativeReply(segment: SegmentId, message: string): string {
  const profile = SEGMENT_PROFILES[segment];
  const lower = message.toLowerCase();

  for (const rule of profile.servicesKeywords) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.reply;
    }
  }

  return profile.fallbackReply;
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = simulatorSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Mensagem ou segmento inválido para demonstração." },
        { status: 400 },
      );
    }

    const visitorKey = extractVisitorKey(req);
    const now = Date.now();
    const existing = simulatorBuckets.get(visitorKey);
    const currentCount = !existing || existing.resetAt <= now ? 0 : existing.count;

    const quota = checkSimulatorQuota(currentCount, MAX_DEMO_MESSAGES_PER_VISITOR);
    if (!quota.allowed) {
      return NextResponse.json(
        {
          error:
            "Você atingiu o limite desta demonstração. Crie sua conta gratuita para testar por 10 dias no seu WhatsApp real!",
          remaining: 0,
        },
        { status: 429 },
      );
    }

    simulatorBuckets.set(visitorKey, {
      count: currentCount + 1,
      resetAt: !existing || existing.resetAt <= now ? now + RATE_WINDOW_MS : existing.resetAt,
    });

    const profile = SEGMENT_PROFILES[parsed.data.segment];
    const reply = generateDemonstrativeReply(parsed.data.segment, parsed.data.message);
    const updatedQuota = checkSimulatorQuota(currentCount + 1, MAX_DEMO_MESSAGES_PER_VISITOR);

    return NextResponse.json({
      demonstrationOnly: true,
      businessName: profile.businessName,
      reply,
      remaining: updatedQuota.remaining,
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível processar a simulação agora." },
      { status: 500 },
    );
  }
}
