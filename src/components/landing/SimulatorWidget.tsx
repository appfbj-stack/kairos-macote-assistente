"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCheck, Send, ShieldCheck, Sparkles } from "lucide-react";

type SegmentId = "clinica" | "estetica" | "oficina" | "imobiliaria" | "comercio";

interface SegmentOption {
  id: SegmentId;
  label: string;
  businessName: string;
  initialGreeting: string;
  quickPrompts: string[];
}

const SEGMENTS: SegmentOption[] = [
  {
    id: "clinica",
    label: "Clínica",
    businessName: "Clínica Vida & Saúde",
    initialGreeting:
      "Olá! Seja bem-vindo(a) à Clínica Vida & Saúde. Como posso te ajudar hoje?",
    quickPrompts: [
      "Quais são os horários de consulta?",
      "Vocês aceitam convênio e qual o valor?",
      "Onde fica a clínica?",
    ],
  },
  {
    id: "estetica",
    label: "Estética",
    businessName: "Studio Lumière Estética",
    initialGreeting:
      "Oi! Aqui é o atendimento do Studio Lumière. Quer saber sobre limpeza de pele, harmonização ou depilação?",
    quickPrompts: [
      "Qual o valor da limpeza de pele?",
      "Posso agendar avaliação no sábado?",
    ],
  },
  {
    id: "oficina",
    label: "Oficina",
    businessName: "Auto Center Prime",
    initialGreeting:
      "Olá! Bem-vindo à Auto Center Prime. Precisa de revisão, troca de óleo, freios ou orçamento?",
    quickPrompts: [
      "Quero orçamento de revisão e troca de óleo",
      "Vocês estão abertos hoje?",
    ],
  },
  {
    id: "imobiliaria",
    label: "Imobiliária",
    businessName: "Nova Morada Imóveis",
    initialGreeting:
      "Olá! Aqui é a equipe Nova Morada Imóveis. Você busca imóvel para comprar ou alugar?",
    quickPrompts: [
      "Procuro apartamento de 2 quartos para alugar",
      "Quero simular compra com financiamento",
    ],
  },
  {
    id: "comercio",
    label: "Comércio",
    businessName: "Empório Sabor & Casa",
    initialGreeting:
      "Oi! Obrigado por chamar o Empório Sabor & Casa. Quer ver nosso catálogo, prazos de entrega ou fazer um pedido?",
    quickPrompts: [
      "Vocês entregam hoje e aceitam Pix?",
      "Quais opções de kits e valores vocês têm?",
    ],
  },
];

interface DemoMessage {
  role: "assistant" | "user";
  text: string;
}

const MAX_DEMO_CREDITS = 6;

export function SimulatorWidget() {
  const [segmentId, setSegmentId] = useState<SegmentId>("clinica");
  const currentSegment = SEGMENTS.find((s) => s.id === segmentId) ?? SEGMENTS[0];
  const [messages, setMessages] = useState<DemoMessage[]>([
    { role: "assistant", text: currentSegment.initialGreeting },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState<number>(MAX_DEMO_CREDITS);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleSelectSegment(nextId: SegmentId) {
    const found = SEGMENTS.find((s) => s.id === nextId) ?? SEGMENTS[0];
    setSegmentId(nextId);
    setMessages([{ role: "assistant", text: found.initialGreeting }]);
    setErrorMsg(null);
  }

  async function sendDemoMessage(textToSend: string) {
    const clean = textToSend.trim();
    if (!clean || loading || remaining <= 0) return;

    setErrorMsg(null);
    setMessages((prev) => [...prev, { role: "user", text: clean }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ segment: segmentId, message: clean }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Limite de demonstração atingido.");
        if (typeof data.remaining === "number") {
          setRemaining(data.remaining);
        }
        return;
      }

      setMessages((prev) => [...prev, { role: "assistant", text: data.reply }]);
      if (typeof data.remaining === "number") {
        setRemaining(data.remaining);
      }
    } catch {
      setErrorMsg("Falha temporária de conexão no simulador.");
    } finally {
      setLoading(false);
    }
  }

  const creditPct = Math.round((remaining / MAX_DEMO_CREDITS) * 100);

  return (
    <div className="grid gap-8 lg:grid-cols-12 items-center rounded-[2rem] kairos-glass-card p-6 sm:p-10 shadow-2xl kairos-glow-cyan">
      <div className="lg:col-span-5 space-y-5">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#2bff4d]/35 bg-[#2bff4d]/10 px-3.5 py-1.5 text-xs font-semibold text-[#2bff4d]">
          <Sparkles className="h-3.5 w-3.5" />
          Simulador ao vivo · ambiente demonstrativo
        </div>

        <h3 className="text-2xl sm:text-4xl font-extrabold text-white leading-tight tracking-tight">
          Teste como um cliente chamando sua empresa agora
        </h3>

        <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
          Escolha um ramo de negócio, clique em uma pergunta pronta ou digite a sua. O simulador
          demonstra respostas instantâneas com dados fictícios — sem acesso a conversas reais.
        </p>

        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Segmento simulado
          </span>
          <div className="flex flex-wrap gap-2">
            {SEGMENTS.map((seg) => {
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

        <div className="rounded-2xl border border-slate-800 bg-[#040d1e]/85 p-4 space-y-3">
          <div className="flex items-center gap-3.5">
            <img
              src="/mascot/kairos-pensando.webp"
              alt="Mascote KAIROS no simulador"
              className="h-14 w-14 rounded-xl object-cover shrink-0 border border-[#2bff4d]/35"
            />
            <div className="text-xs text-slate-300 space-y-1 flex-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Mensagens nesta demonstração</span>
                <span className="font-extrabold text-[#2bff4d]">{remaining} restantes</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2bff4d] to-cyan-400 transition-all duration-300"
                  style={{ width: `${creditPct}%` }}
                />
              </div>
            </div>
          </div>

          <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            No seu painel, todas as respostas são personalizadas conversando com o KAIROS.
          </p>
        </div>
      </div>

      <div className="lg:col-span-7">
        {/* Moldura estilo smartphone WhatsApp */}
        <div className="rounded-[1.75rem] border border-slate-700/90 bg-[#07111a] p-2 shadow-2xl">
          <div className="overflow-hidden rounded-[1.35rem] border border-slate-800 bg-[#0b141a]">
            {/* Header WhatsApp */}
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
                  <p className="text-sm font-bold text-white">{currentSegment.businessName}</p>
                  <p className="text-[11px] text-[#2bff4d]">
                    {loading ? "digitando..." : "Atendimento inteligente · online"}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[#2bff4d]/10 border border-[#2bff4d]/30 px-2.5 py-1 text-[10px] font-bold text-[#2bff4d]">
                Demo segura
              </span>
            </div>

            {/* Mensagens */}
            <div className="h-72 overflow-y-auto p-4 space-y-3 bg-[radial-gradient(circle_at_top,_rgba(43,255,77,0.06),_transparent_65%)]">
              {messages.map((m, idx) => (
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
              {loading && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-1.5 rounded-2xl bg-[#152842] border border-slate-700/60 px-4 py-2.5 text-xs text-[#2bff4d]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2bff4d] animate-bounce" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2bff4d] animate-bounce [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2bff4d] animate-bounce [animation-delay:240ms]" />
                  </div>
                </div>
              )}
            </div>

            {/* Sugestões rápidas */}
            <div className="flex flex-wrap gap-1.5 border-t border-slate-800/80 bg-[#081322] px-3 py-2.5">
              {currentSegment.quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading || remaining <= 0}
                  onClick={() => sendDemoMessage(prompt)}
                  className="rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#2bff4d]/60 hover:text-white disabled:opacity-40 cursor-pointer transition"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {errorMsg && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-500/15 border-t border-amber-400/30 px-4 py-2.5 text-xs text-amber-200">
                <span>{errorMsg}</span>
                <Link
                  href="/cadastro"
                  className="inline-flex items-center gap-1 font-semibold text-[#2bff4d] hover:underline"
                >
                  Começar 10 dias grátis <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendDemoMessage(input);
              }}
              className="flex items-center gap-2 border-t border-slate-800 bg-[#0f2238] p-2.5"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading || remaining <= 0}
                placeholder={
                  remaining > 0
                    ? "Digite uma dúvida como se fosse um cliente..."
                    : "Limite da demonstração concluído"
                }
                className="flex-1 rounded-xl bg-[#040d1e] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 border border-slate-700 focus:border-[#2bff4d] focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={loading || remaining <= 0 || !input.trim()}
                aria-label="Enviar mensagem de simulação"
                className="inline-flex items-center justify-center rounded-xl bg-[#2bff4d] px-4 py-2.5 text-sm font-bold text-[#040d1e] hover:bg-[#55ff71] disabled:opacity-40 cursor-pointer transition"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
