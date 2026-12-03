"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCheck,
  Forward,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

type SegmentId = "clinica" | "estetica" | "oficina" | "imobiliaria" | "comercio";

interface DemoTurn {
  role: "user" | "assistant";
  text: string;
}

interface SegmentScript {
  id: SegmentId;
  label: string;
  businessName: string;
  script: DemoTurn[];
  handoffBadge: string;
  presets: Array<{ question: string; answer: string }>;
}

const SEGMENT_SCRIPTS: SegmentScript[] = [
  {
    id: "clinica",
    label: "Clínica",
    businessName: "Clínica Vida & Saúde",
    script: [
      {
        role: "user",
        text: "Olá! Vocês têm consulta esta semana e aceitam Unimed?",
      },
      {
        role: "assistant",
        text: "Olá! Seja bem-vindo(a) à Clínica Vida & Saúde. Atendemos Unimed e particular (R$ 180). Temos horários quinta e sexta!",
      },
      {
        role: "user",
        text: "Quinta de manhã seria ótimo para mim.",
      },
      {
        role: "assistant",
        text: "Perfeito! Já anotei seu nome e preferência para quinta pela manhã e estou encaminhando agora para nossa recepção confirmar seu horário.",
      },
    ],
    handoffBadge: "Paciente qualificado · Unimed · Quinta de manhã",
    presets: [
      {
        question: "Qual o endereço?",
        answer:
          "Ficamos na Av. Central, 420 — Centro, com estacionamento conveniado no subsolo.",
      },
      {
        question: "Qual o horário?",
        answer: "Atendemos de segunda a sexta das 08h às 19h e sábados das 08h às 12h.",
      },
    ],
  },
  {
    id: "estetica",
    label: "Estética",
    businessName: "Studio Lumière Estética",
    script: [
      {
        role: "user",
        text: "Oi! Quanto custa a limpeza de pele profunda?",
      },
      {
        role: "assistant",
        text: "Oi! Nossa Limpeza de Pele Profunda está R$ 160 e já inclui avaliação gratuita da pele. Quer saber os horários disponíveis?",
      },
      {
        role: "user",
        text: "Sim, quero para sábado à tarde!",
      },
      {
        role: "assistant",
        text: "Combinado! Separei sua solicitação para sábado à tarde e já chamei nossa especialista para fechar o horário com você.",
      },
    ],
    handoffBadge: "Interesse: Limpeza de Pele · Sábado à tarde",
    presets: [
      {
        question: "Fazem avaliação grátis?",
        answer: "Sim! Toda avaliação estética inicial é gratuita e sem compromisso.",
      },
      {
        question: "Aceitam Pix e cartão?",
        answer: "Aceitamos Pix, débito e parcelamento em até 4x sem juros no cartão.",
      },
    ],
  },
  {
    id: "oficina",
    label: "Oficina",
    businessName: "Auto Center Prime",
    script: [
      {
        role: "user",
        text: "Bom dia! Quanto fica revisão com troca de óleo?",
      },
      {
        role: "assistant",
        text: "Bom dia! Fazemos revisão completa com check-up no mesmo dia. Qual é o modelo e o ano do seu carro para passar o valor certinho?",
      },
      {
        role: "user",
        text: "É um Onix 2022.",
      },
      {
        role: "assistant",
        text: "Show! Já passei Onix 2022 + revisão com troca de óleo para nosso consultor técnico — em instantes ele envia seu orçamento exato.",
      },
    ],
    handoffBadge: "Orçamento: Onix 2022 · Revisão + Troca de óleo",
    presets: [
      {
        question: "Abrem aos sábados?",
        answer: "Sim! Segunda a sexta das 08h às 18h e sábados das 08h às 13h.",
      },
      {
        question: "Tem garantia do serviço?",
        answer: "Todas as revisões e peças contam com garantia de 90 dias.",
      },
    ],
  },
  {
    id: "imobiliaria",
    label: "Imobiliária",
    businessName: "Nova Morada Imóveis",
    script: [
      {
        role: "user",
        text: "Oi! Procuro apartamento de 2 quartos para alugar.",
      },
      {
        role: "assistant",
        text: "Olá! Temos ótimas opções disponíveis. Qual bairro você prefere e qual faixa de valor mensal fica ideal para você?",
      },
      {
        role: "user",
        text: "Bairro Jardim América, até R$ 2.200.",
      },
      {
        role: "assistant",
        text: "Perfeito! Selecionei 3 opções no Jardim América nessa faixa e encaminhei seu contato ao corretor de plantão para agendar visita.",
      },
    ],
    handoffBadge: "Locação · 2 quartos · Jardim América · até R$ 2.200",
    presets: [
      {
        question: "Aceitam caução ou seguro fiança?",
        answer: "Trabalhamos com seguro fiança, título de capitalização ou fiador.",
      },
      {
        question: "Posso visitar hoje?",
        answer: "Nosso corretor confirma a disponibilidade das chaves ainda hoje!",
      },
    ],
  },
  {
    id: "comercio",
    label: "Comércio",
    businessName: "Empório Sabor & Casa",
    script: [
      {
        role: "user",
        text: "Vocês entregam hoje no Centro e aceitam Pix?",
      },
      {
        role: "assistant",
        text: "Oi! Entregamos no mesmo dia para pedidos até as 16h e aceitamos Pix ou cartão! Qual produto ou kit você procura hoje?",
      },
      {
        role: "user",
        text: "Quero uma cesta café da manhã para presente.",
      },
      {
        role: "assistant",
        text: "Temos cestas a partir de R$ 89,90! Já encaminhei seu pedido para nossa atendente enviar as fotos e finalizar a entrega.",
      },
    ],
    handoffBadge: "Pedido rápido · Cesta Café da Manhã · Entrega Centro",
    presets: [
      {
        question: "Qual o prazo de entrega?",
        answer: "Entregas expressas em até 2 horas após confirmação do pedido.",
      },
      {
        question: "Mandam cartão com mensagem?",
        answer: "Sim, incluímos cartão personalizado gratuitamente no pedido!",
      },
    ],
  },
];

export function SimulatorWidget() {
  const [segmentId, setSegmentId] = useState<SegmentId>("clinica");
  const current = SEGMENT_SCRIPTS.find((s) => s.id === segmentId) ?? SEGMENT_SCRIPTS[0];

  const [visibleCount, setVisibleCount] = useState<number>(2);
  const [extraTurns, setExtraTurns] = useState<DemoTurn[]>([]);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isTyping, setIsTyping] = useState<boolean>(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearTimers() {
    for (const t of timersRef.current) {
      clearTimeout(t);
    }
    timersRef.current = [];
  }

  useEffect(() => {
    return () => clearTimers();
  }, []);

  function runGuidedSimulation(targetSegment: SegmentScript = current) {
    clearTimers();
    setExtraTurns([]);
    setVisibleCount(1);
    setIsPlaying(true);
    setIsTyping(true);

    let elapsed = 850;
    for (let idx = 1; idx < targetSegment.script.length; idx += 1) {
      const step = targetSegment.script[idx];
      const showTypingBefore = step.role === "assistant";

      if (showTypingBefore) {
        const tType = setTimeout(() => {
          setIsTyping(true);
        }, elapsed - 450);
        timersRef.current.push(tType);
      }

      const stepNumber = idx + 1;
      const tStep = setTimeout(() => {
        setVisibleCount(stepNumber);
        setIsTyping(
          stepNumber < targetSegment.script.length &&
            targetSegment.script[stepNumber]?.role === "assistant",
        );
        if (stepNumber === targetSegment.script.length) {
          setIsPlaying(false);
          setIsTyping(false);
        }
      }, elapsed);
      timersRef.current.push(tStep);

      elapsed += step.role === "assistant" ? 1150 : 900;
    }
  }

  function handleSelectSegment(nextId: SegmentId) {
    const found = SEGMENT_SCRIPTS.find((s) => s.id === nextId) ?? SEGMENT_SCRIPTS[0];
    clearTimers();
    setSegmentId(nextId);
    setExtraTurns([]);
    setVisibleCount(2);
    setIsPlaying(false);
    setIsTyping(false);
    // Inicia automaticamente a simulação quando escolhe outro segmento
    runGuidedSimulation(found);
  }

  function handlePresetClick(preset: { question: string; answer: string }) {
    if (isPlaying) return;
    setVisibleCount(current.script.length);
    setExtraTurns((prev) => [
      ...prev.slice(-2),
      { role: "user", text: preset.question },
      { role: "assistant", text: preset.answer },
    ]);
  }

  const shownTurns = [...current.script.slice(0, visibleCount), ...extraTurns];
  const finished = visibleCount >= current.script.length && !isPlaying;

  return (
    <div className="grid gap-8 lg:grid-cols-12 items-center rounded-[2rem] kairos-glass-card p-6 sm:p-10 shadow-2xl kairos-glow-cyan">
      <div className="lg:col-span-5 space-y-5">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#2bff4d]/35 bg-[#2bff4d]/10 px-3.5 py-1.5 text-xs font-semibold text-[#2bff4d]">
          <Sparkles className="h-3.5 w-3.5" />
          Demonstração pronta · sem custo ou cadastro
        </div>

        <h3 className="text-2xl sm:text-4xl font-extrabold text-white leading-tight tracking-tight">
          Veja o KAIROS atendendo em 10 segundos
        </h3>

        <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
          Escolha um segmento e aperte o botão abaixo para assistir e repetir uma simulação pronta
          de atendimento no WhatsApp. Simples, direto e com dados fictícios.
        </p>

        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Escolha o segmento
          </span>
          <div className="flex flex-wrap gap-2">
            {SEGMENT_SCRIPTS.map((seg) => {
              const active = seg.id === segmentId;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => handleSelectSegment(seg.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-[#2bff4d] text-[#030916] shadow-md"
                      : "border border-slate-700 bg-[#040d1e]/80 text-slate-300 hover:border-cyan-400/50 hover:text-white"
                  }`}
                >
                  {seg.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => runGuidedSimulation(current)}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#2bff4d] px-5 py-3 text-sm font-extrabold text-[#030916] hover:bg-[#5cff76] cursor-pointer transition shadow-lg kairos-glow-green"
          >
            {finished || isPlaying ? (
              <>
                <RotateCcw className="h-4 w-4" />
                Repetir simulação
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                Ver simulação completa
              </>
            )}
          </button>

          <Link
            href="/cadastro"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-cyan-300 hover:text-white transition"
          >
            Testar no meu WhatsApp <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#040d1e]/85 p-3.5 flex items-center gap-3.5">
          <img
            src="/mascot/kairos-pensando.webp"
            alt="Mascote KAIROS no simulador"
            className="h-12 w-12 rounded-xl object-cover shrink-0 border border-[#2bff4d]/35"
          />
          <p className="text-xs text-slate-300 leading-relaxed">
            <ShieldCheck className="inline h-3.5 w-3.5 text-[#2bff4d] mr-1 -mt-0.5" />
            Simulação pré-configurada para visualização instantânea — no seu painel você adapta
            tudo conversando com o KAIROS.
          </p>
        </div>
      </div>

      <div className="lg:col-span-7">
        {/* Moldura smartphone WhatsApp */}
        <div className="rounded-[1.75rem] border border-slate-700/90 bg-[#07111a] p-2 shadow-2xl">
          <div className="overflow-hidden rounded-[1.35rem] border border-slate-800 bg-[#0b141a]">
            <div className="flex items-center justify-between bg-[#0f2238] px-4 py-3.5 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <img
                    src="/mascot/kairos-avatar.webp"
                    alt="Avatar KAIROS"
                    className="h-10 w-10 rounded-full object-cover border border-[#2bff4d]/60"
                  />
                  <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[#2bff4d] ring-2 ring-[#0f2238]" />
                </div>
                <div>
                  <p className="text-sm font-bold text-white">{current.businessName}</p>
                  <p className="text-[11px] text-[#2bff4d]">
                    {isTyping ? "digitando resposta..." : "KAIROS atendendo · online"}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[#2bff4d]/10 border border-[#2bff4d]/30 px-2.5 py-1 text-[10px] font-bold text-[#2bff4d]">
                Simulação pronta
              </span>
            </div>

            <div className="h-72 overflow-y-auto p-4 space-y-3 bg-[radial-gradient(circle_at_top,_rgba(43,255,77,0.06),_transparent_65%)]">
              {shownTurns.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                      m.role === "user"
                        ? "bg-[#005c4b] text-white rounded-br-sm"
                        : "bg-[#152842] text-slate-100 border border-slate-700/70 rounded-bl-sm"
                    }`}
                  >
                    <p>{m.text}</p>
                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-300/70">
                      <span>agora</span>
                      <CheckCheck className="h-3 w-3 text-cyan-300" />
                    </div>
                  </div>
                </div>
              ))}

              {isTyping && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-1.5 rounded-2xl bg-[#152842] border border-slate-700/60 px-4 py-2.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2bff4d] animate-bounce" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2bff4d] animate-bounce [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2bff4d] animate-bounce [animation-delay:240ms]" />
                  </div>
                </div>
              )}

              {finished && (
                <div className="rounded-xl border border-[#2bff4d]/35 bg-[#2bff4d]/10 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-100">
                  <Forward className="h-4 w-4 text-[#2bff4d] shrink-0" />
                  <span>
                    <strong className="text-[#2bff4d]">Encaminhado para você:</strong>{" "}
                    {current.handoffBadge}
                  </span>
                </div>
              )}
            </div>

            {/* Perguntas prontas clicáveis (sem consumo de tokens) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#081322] px-3.5 py-3">
              <div className="flex flex-wrap gap-1.5">
                {current.presets.map((preset) => (
                  <button
                    key={preset.question}
                    type="button"
                    disabled={isPlaying}
                    onClick={() => handlePresetClick(preset)}
                    className="rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-[#2bff4d]/60 hover:text-white disabled:opacity-40 cursor-pointer transition"
                  >
                    {preset.question}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => runGuidedSimulation(current)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2bff4d]/40 bg-[#2bff4d]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#2bff4d] hover:bg-[#2bff4d]/20 cursor-pointer transition"
              >
                <RotateCcw className="h-3 w-3" />
                Repetir
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
