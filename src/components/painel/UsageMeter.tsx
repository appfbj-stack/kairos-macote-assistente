"use client";

import Link from "next/link";
import { AlertTriangle, Cpu, MessageSquare } from "lucide-react";

export interface UsageMeterProps {
  messages: number;
  maxMessages: number;
  tokens: number;
  maxTokens: number;
  planName?: string;
  showUpgradeLink?: boolean;
}

function getBarColor(pct: number): string {
  if (pct >= 90) return "bg-rose-500";
  if (pct >= 70) return "bg-amber-400";
  return "bg-gradient-to-r from-[#2bff4d] to-cyan-400";
}

function calcPercent(used: number, max: number): number {
  if (max <= 0) return 0;
  return Math.min(100, Math.round((used / max) * 100));
}

export function UsageMeter({
  messages,
  maxMessages,
  tokens,
  maxTokens,
  planName,
  showUpgradeLink = true,
}: UsageMeterProps) {
  const msgPct = calcPercent(messages, maxMessages);
  const tokPct = calcPercent(tokens, maxTokens);
  const remainingMessages = Math.max(0, maxMessages - messages);
  const highestPct = Math.max(msgPct, tokPct);

  return (
    <div className="rounded-3xl border border-slate-800 bg-[#081833] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white">
            Consumo mensal {planName ? `· Plano ${planName}` : ""}
          </h2>
          <p className="text-xs text-slate-400">
            Acompanhe em tempo real o gasto de mensagens e tokens do seu assistente.
          </p>
        </div>

        {showUpgradeLink && (
          <Link
            href="/painel/conta"
            className="text-xs font-bold text-[#2bff4d] hover:underline"
          >
            Gerenciar plano
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* Barra de mensagens */}
        <div className="rounded-2xl border border-slate-800 bg-[#040d1e]/75 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
              <MessageSquare className="h-3.5 w-3.5 text-[#2bff4d]" />
              Mensagens no mês
            </span>
            <span className="font-extrabold text-white">{msgPct}%</span>
          </div>

          <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${getBarColor(msgPct)}`}
              style={{ width: `${Math.max(messages > 0 ? 4 : 0, msgPct)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              <strong className="text-white">{messages.toLocaleString("pt-BR")}</strong> de{" "}
              {maxMessages.toLocaleString("pt-BR")} usadas
            </span>
            <span>Restam {remainingMessages.toLocaleString("pt-BR")}</span>
          </div>
        </div>

        {/* Barra de tokens de IA */}
        <div className="rounded-2xl border border-slate-800 bg-[#040d1e]/75 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              Tokens de IA
            </span>
            <span className="font-extrabold text-white">{tokPct}%</span>
          </div>

          <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${getBarColor(tokPct)}`}
              style={{ width: `${Math.max(tokens > 0 ? 4 : 0, tokPct)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              <strong className="text-white">{tokens.toLocaleString("pt-BR")}</strong> de{" "}
              {maxTokens.toLocaleString("pt-BR")}
            </span>
            <span>Renova mensalmente</span>
          </div>
        </div>
      </div>

      {highestPct >= 70 && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            highestPct >= 90
              ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
              : "border-amber-400/40 bg-amber-500/10 text-amber-100"
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {highestPct >= 90
              ? "Limite mensal próximo de 100% — considere subir de plano para não pausar."
              : "Seu consumo mensal já passou de 70% da franquia."}
          </span>
          {showUpgradeLink && (
            <Link
              href="/painel/conta"
              className="font-extrabold text-[#2bff4d] hover:underline"
            >
              Ver planos maiores
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
