"use client";

import { useState } from "react";
import { CheckCheck, Forward, Sparkles } from "lucide-react";

interface SegmentStory {
  id: string;
  label: string;
  business: string;
  customerMsg: string;
  kairosMsg: string;
  handoffSummary: string;
  badge: string;
  autoActions: string[];
}

const STORIES: SegmentStory[] = [
  {
    id: "clinica",
    label: "Clínicas e Consultórios",
    business: "Clínica Vida & Saúde",
    badge: "Saúde e Agendamento",
    customerMsg: "Oi! Vocês têm consulta com dermatologista essa semana? Aceitam Unimed?",
    kairosMsg:
      "Olá! Temos agenda esta semana na terça e quinta (manhã e tarde) e atendemos Unimed e particular a partir de R$ 180. Qual período prefere e qual seu nome para eu encaminhar à nossa recepção?",
    handoffSummary: "Paciente com Unimed · Dermatologia · Preferência quinta à tarde",
    autoActions: ["Agenda sem conflito", "Lembrete 2h antes", "Memória: Unimed"],
  },
  {
    id: "estetica",
    label: "Estética e Beleza",
    business: "Studio Lumière Estética",
    badge: "Beleza e Bem-estar",
    customerMsg: "Quanto custa a limpeza de pele profunda e tem horário no sábado?",
    kairosMsg:
      "Oi! A Limpeza de Pele Profunda está R$ 160 e inclui avaliação gratuita da pele. Aos sábados atendemos das 09h às 16h. Quer que eu reserve sua avaliação com nossa especialista?",
    handoffSummary: "Interesse em Limpeza de Pele · Sábado de manhã · Pronta para confirmar",
    autoActions: ["Horário reservado", "Relatório salvo", "Lembrete automático"],
  },
  {
    id: "oficina",
    label: "Oficinas e Auto Centers",
    business: "Auto Center Prime",
    badge: "Automotivo",
    customerMsg: "Quanto fica a revisão dos 40 mil km com troca de óleo?",
    kairosMsg:
      "Olá! Fazemos revisão completa com check-up eletrônico no mesmo dia. Para passar a estimativa certinha, me informe o modelo e ano do seu carro para nosso consultor técnico já separar!",
    handoffSummary: "Revisão 40 mil km + óleo · Aguardando modelo/ano para orçamento",
    autoActions: ["Foto da peça (Visão IA)", "Tarefa de orçamento", "Memória do veículo"],
  },
  {
    id: "servicos",
    label: "Serviços e Escritórios",
    business: "Silva Contabilidade & Gestão",
    badge: "Prestação de Serviços",
    customerMsg: "Preciso abrir um CNPJ para minha loja, como funciona o orçamento?",
    kairosMsg:
      "Oi! Cuidamos de toda a abertura e contabilidade mensal com atendimento direto no WhatsApp. Você já tem o nome da empresa e o ramo de atividade definidos para eu encaminhar ao nosso contador?",
    handoffSummary: "Lead quente · Abertura de CNPJ · Ramo varejo · Encaminhado ao sócio",
    autoActions: ["Áudio transcrito", "Relatório de lead", "Encaminhamento humano"],
  },
  {
    id: "comercio",
    label: "Comércio Local",
    business: "Empório Sabor & Casa",
    badge: "Varejo e Delivery",
    customerMsg: "Vocês entregam hoje no Centro e aceitam Pix?",
    kairosMsg:
      "Sim! Pedidos confirmados até 16h saem no mesmo dia e aceitamos Pix ou cartão. Quer receber o catálogo com preços ou me dizer o que você procura hoje?",
    handoffSummary: "Entrega Centro hoje · Pagamento Pix · Solicitou catálogo de kits",
    autoActions: ["Comprovante PIX lido", "Tarefa: Conferir PIX", "Entrega registrada"],
  },
];

export function SegmentShowcase() {
  const [selectedId, setSelectedId] = useState<string>(STORIES[0].id);
  const current = STORIES.find((s) => s.id === selectedId) ?? STORIES[0];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap justify-center gap-2.5">
        {STORIES.map((story) => {
          const active = story.id === selectedId;
          return (
            <button
              key={story.id}
              type="button"
              onClick={() => setSelectedId(story.id)}
              className={`rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                active
                  ? "bg-[#2bff4d] text-[#030916] shadow-lg kairos-glow-green"
                  : "border border-slate-700/80 bg-[#081630]/80 text-slate-300 hover:border-cyan-400/50 hover:text-white"
              }`}
            >
              {story.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-center rounded-3xl kairos-glass-card p-6 sm:p-8">
        <div className="lg:col-span-4 flex flex-col items-center text-center space-y-4">
          <div className="relative">
            <div className="absolute -inset-2 rounded-3xl bg-gradient-to-tr from-[#2bff4d]/25 to-cyan-400/20 blur-xl" />
            <img
              src="/mascot/kairos-explicando.webp"
              alt="Mascote KAIROS atendendo em múltiplos segmentos"
              className="relative h-52 w-52 sm:h-60 sm:w-60 rounded-2xl object-cover border border-[#2bff4d]/35 shadow-2xl"
            />
          </div>
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 px-3 py-1 text-[11px] font-bold text-cyan-300">
              <Sparkles className="h-3 w-3" />
              {current.badge}
            </span>
            <p className="text-base font-bold text-white">{current.business}</p>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-[#050e1c]/90 p-4 sm:p-6 space-y-4">
            <div className="flex justify-start">
              <div className="max-w-[88%] rounded-2xl rounded-bl-sm bg-[#162742] px-4 py-3 text-sm text-slate-100 border border-slate-700/70">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Cliente no WhatsApp
                </span>
                {current.customerMsg}
              </div>
            </div>

            <div className="flex justify-end">
              <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-[#064e41] px-4 py-3 text-sm text-white shadow-lg border border-emerald-400/20">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#2bff4d] mb-1">
                  KAIROS Assistente · resposta imediata
                </span>
                <p>{current.kairosMsg}</p>
                <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-emerald-200/80">
                  <span>agora</span>
                  <CheckCheck className="h-3.5 w-3.5 text-cyan-300" />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#2bff4d]/30 bg-[#2bff4d]/[0.07] px-4 py-3.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-200">
                <Forward className="h-4 w-4 text-[#2bff4d] shrink-0" />
                <span>
                  <strong className="text-white">Pronto para você fechar:</strong>{" "}
                  {current.handoffSummary}
                </span>
              </div>
              <span className="text-[11px] font-bold text-[#2bff4d] shrink-0">
                Salvo em Contatos
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-0.5">
              {current.autoActions.map((action) => (
                <span
                  key={action}
                  className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-[#050e1c]/85 px-2.5 py-1 text-[11px] font-semibold text-cyan-200"
                >
                  <Sparkles className="h-3 w-3 text-[#2bff4d]" />
                  {action}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
