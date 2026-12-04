"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Bot,
  CalendarCheck2,
  ClipboardList,
  MessageSquare,
  Smartphone,
  Users,
} from "lucide-react";
import { UsageMeter } from "@/components/painel/UsageMeter";

interface OverviewData {
  tenantName: string;
  userFullName: string;
  onboardingCompleted: boolean;
  whatsappStatus: string;
  whatsappPhone: string | null;
  assistantActive: boolean;
  lifecycle: {
    effectiveStatus: string;
    aiAllowed: boolean;
    whatsappAllowed: boolean;
    billingOnly: boolean;
    daysRemaining: number;
    shouldSendDay8Warning: boolean;
    subscriptionStatus: string | null;
    planName: string;
  };
  metrics: {
    conversationsTotal: number;
    pendingHuman: number;
    contactsTotal: number;
  };
  usage: {
    messages: number;
    maxMessages: number;
    tokens: number;
    maxTokens: number;
    agentRuns: number;
    maxAgentRuns: number;
  };
  operations?: {
    appointmentsToday: number;
    openTasks: number;
    pendingReminders: number;
    reportsCount: number;
  };
  recentConversations: Array<{
    id: string;
    mode: string;
    status: string;
    last_message_at: string;
    contact_name: string;
    contact_phone: string;
    contact_interest: string;
    last_message_body: string | null;
  }>;
}

export default function PainelInicioPage() {
  const router = useRouter();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/painel/overview");
        if (res.status === 401) {
          router.push("/entrar");
          return;
        }
        const json = await res.json();
        if (!res.ok) {
          if (active) setError("Não foi possível carregar o painel agora.");
          return;
        }
        if (active) setData(json);
      } catch {
        if (active) setError("Falha de conexão ao carregar o painel.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
        Carregando seu KAIROS Assistente...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-3xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
        {error ?? "Erro inesperado."}
      </div>
    );
  }

  const firstName = data.userFullName.split(" ")[0] || "Empresário";
  const whatsappConnected = data.whatsappStatus === "connected";

  return (
    <div className="space-y-6">
      {/* Alertas de ciclo de vida: bloqueio dia 10 ou aviso dia 8 */}
      {data.lifecycle.billingOnly && (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-500/15 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-300 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-rose-100">
              <p className="font-bold">Período gratuito encerrado — atendimento automático pausado</p>
              <p className="text-rose-200/80">
                Seus contatos e configurações estão preservados. Ative sua assinatura para liberar o
                WhatsApp e o KAIROS novamente.
              </p>
            </div>
          </div>
          <Link
            href="/painel/conta"
            className="shrink-0 rounded-xl bg-[#2bff4d] px-4 py-2.5 text-xs font-extrabold text-[#040d1e]"
          >
            Ativar assinatura
          </Link>
        </div>
      )}

      {!data.lifecycle.billingOnly &&
        data.lifecycle.subscriptionStatus !== "active" &&
        data.lifecycle.daysRemaining <= 3 && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-amber-100">
              <p className="font-bold">
                Seu teste grátis termina em {data.lifecycle.daysRemaining} dia(s)
              </p>
              <p className="text-amber-200/80">
                Ative via Pix Automático ou Cartão para não interromper seus atendimentos no
                WhatsApp.
              </p>
            </div>
            <Link
              href="/painel/conta"
              className="shrink-0 rounded-xl bg-amber-300 px-4 py-2 text-xs font-extrabold text-[#040d1e]"
            >
              Ver planos
            </Link>
          </div>
        )}

      {/* Saudação personalizada com o mascote KAIROS */}
      <section className="rounded-3xl border border-slate-800 bg-gradient-to-br from-[#0a1f42] via-[#081833] to-[#040d1e] p-5 sm:p-7 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-4 sm:gap-5">
          <img
            src={
              data.onboardingCompleted
                ? "/mascot/kairos-principal.webp"
                : "/mascot/kairos-boas-vindas.webp"
            }
            alt="Mascote KAIROS"
            className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl object-cover border border-[#2bff4d]/40 shrink-0"
          />
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#2bff4d]">
              {data.tenantName} · Plano {data.lifecycle.planName}
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">
              Olá, {firstName}!
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-md">
              {!data.onboardingCompleted
                ? "Ainda falta concluir as 5 perguntas rápidas para deixar seu KAIROS atendendo do seu jeito."
                : whatsappConnected
                  ? "Seu KAIROS está acompanhando os primeiros atendimentos no WhatsApp."
                  : "Tudo configurado! Conecte seu WhatsApp pelo QR Code para começar a atender."}
            </p>
          </div>
        </div>

        <Link
          href="/painel/assistente"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2bff4d] px-5 py-3.5 text-sm font-extrabold text-[#040d1e] hover:bg-[#5cff76] transition shrink-0"
        >
          <Bot className="h-4 w-4" />
          Conversar com KAIROS
        </Link>
      </section>

      {/* Cards de status essenciais */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/painel/conta"
          className="rounded-2xl border border-slate-800 bg-[#081833] p-4 hover:border-cyan-400/50 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>WhatsApp</span>
            <Smartphone className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="text-base font-bold text-white">
            {whatsappConnected ? "Conectado" : "Desconectado"}
          </p>
          <p className="text-[11px] text-slate-400">
            {data.whatsappPhone
              ? data.whatsappPhone
              : "Toque para conectar com QR Code"}
          </p>
        </Link>

        <div className="rounded-2xl border border-slate-800 bg-[#081833] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Estado do assistente</span>
            <Bot className="h-4 w-4 text-[#2bff4d]" />
          </div>
          <p className="text-base font-bold text-white">
            {data.assistantActive ? "Atendendo" : "Pausado"}
          </p>
          <p className="text-[11px] text-slate-400">
            {data.onboardingCompleted ? "Configuração concluída" : "Configuração pendente"}
          </p>
        </div>

        <Link
          href="/painel/conversas"
          className="rounded-2xl border border-slate-800 bg-[#081833] p-4 hover:border-[#2bff4d]/50 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Conversas</span>
            <MessageSquare className="h-4 w-4 text-[#2bff4d]" />
          </div>
          <p className="text-2xl font-extrabold text-white">{data.metrics.conversationsTotal}</p>
          <p className="text-[11px] text-amber-300">
            {data.metrics.pendingHuman > 0
              ? `${data.metrics.pendingHuman} aguardando você`
              : "Nenhuma pendência manual"}
          </p>
        </Link>

        <Link
          href="/painel/contatos"
          className="rounded-2xl border border-slate-800 bg-[#081833] p-4 hover:border-cyan-400/50 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Contatos recebidos</span>
            <Users className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">{data.metrics.contactsTotal}</p>
          <p className="text-[11px] text-slate-400">
            {data.lifecycle.subscriptionStatus === "active"
              ? "Assinatura ativa"
              : `${data.lifecycle.daysRemaining} dias grátis restantes`}
          </p>
        </Link>
      </section>

      {/* Barra de consumo mensal (mensagens e tokens de IA) */}
      <UsageMeter
        messages={data.usage.messages}
        maxMessages={data.usage.maxMessages}
        tokens={data.usage.tokens}
        maxTokens={data.usage.maxTokens}
        planName={data.lifecycle.planName}
      />

      {/* Resumo operacional: Agenda, Tarefas e Lembretes */}
      <section className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/painel/operacao"
          className="rounded-2xl border border-slate-800 bg-[#081833] p-4 hover:border-[#2bff4d]/50 transition space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Agendamentos hoje</span>
            <CalendarCheck2 className="h-4 w-4 text-[#2bff4d]" />
          </div>
          <p className="text-2xl font-extrabold text-white">
            {data.operations?.appointmentsToday ?? 0}
          </p>
          <p className="text-[11px] text-slate-400">Abrir Agenda inteligente →</p>
        </Link>

        <Link
          href="/painel/operacao"
          className="rounded-2xl border border-slate-800 bg-[#081833] p-4 hover:border-amber-400/50 transition space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tarefas abertas</span>
            <ClipboardList className="h-4 w-4 text-amber-300" />
          </div>
          <p className="text-2xl font-extrabold text-white">
            {data.operations?.openTasks ?? 0}
          </p>
          <p className="text-[11px] text-slate-400">Gerenciar tarefas →</p>
        </Link>

        <Link
          href="/painel/operacao"
          className="rounded-2xl border border-slate-800 bg-[#081833] p-4 hover:border-cyan-400/50 transition space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Lembretes pendentes</span>
            <Bell className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">
            {data.operations?.pendingReminders ?? 0}
          </p>
          <p className="text-[11px] text-slate-400">
            {data.operations?.reportsCount ?? 0} relatório(s) de conversa
          </p>
        </Link>
      </section>

      {/* Últimas conversas */}
      <section className="rounded-3xl border border-slate-800 bg-[#081833] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Últimas conversas</h2>
          <Link
            href="/painel/conversas"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2bff4d] hover:underline"
          >
            Ver todas <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {data.recentConversations.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#040d1e]/60 p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-white">Ainda não há conversas recebidas</p>
            <p className="text-xs text-slate-400">
              Conecte seu WhatsApp em Conta e Plano para ver os atendimentos aparecerem aqui.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {data.recentConversations.map((conv) => (
              <Link
                key={conv.id}
                href={`/painel/conversas?id=${conv.id}`}
                className="flex items-center justify-between gap-4 py-3.5 hover:bg-slate-800/30 rounded-xl px-2 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-sm text-white truncate">
                      {conv.contact_name || conv.contact_phone}
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        conv.mode === "human" || conv.status === "pending_human"
                          ? "bg-amber-400/20 text-amber-300"
                          : "bg-[#2bff4d]/15 text-[#2bff4d]"
                      }`}
                    >
                      {conv.mode === "human" ? "Com você" : "KAIROS"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {conv.last_message_body || conv.contact_interest || conv.contact_phone}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-500 shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
