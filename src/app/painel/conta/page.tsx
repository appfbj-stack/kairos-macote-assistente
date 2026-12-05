"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  PauseCircle,
  PlayCircle,
  QrCode,
  RefreshCw,
  Smartphone,
  Unplug,
  Volume2,
} from "lucide-react";
import { formatCurrencyBRL } from "@/lib/plans-catalog";
import { UsageMeter } from "@/components/painel/UsageMeter";

interface WhatsAppData {
  provider: string;
  sessionName: string;
  status: string;
  phoneNumber: string | null;
  qrBase64?: string | null;
  autoReplyEnabled: boolean;
  voiceReplyEnabled?: boolean;
  voiceCapabilities?: {
    sttConfigured: boolean;
    ttsConfigured: boolean;
    chatProviders?: string[];
    sttProviders?: string[];
    ttsProviders?: string[];
  };
  visionCapabilities?: {
    visionConfigured: boolean;
    visionProviders?: string[];
  };
  whatsappAllowed: boolean;
}

interface BillingData {
  tenantName: string;
  subscriptionStatus: string | null;
  currentPlanSlug: string;
  currentPlanName: string;
  trialEndsAt: string;
  lifecycle: {
    daysRemaining: number;
    billingOnly: boolean;
    effectiveStatus: string;
  };
  usage: {
    messages: number;
    tokens: number;
    agentRuns: number;
    toolCalls: number;
  };
  limits: {
    maxMessagesMonth: number;
    maxTokensMonth: number;
    maxAgentRunsMonth: number;
    maxToolCallsMonth: number;
  };
  plans: Array<{
    id: string;
    slug: "basico" | "essencial" | "profissional" | "escala";
    name: string;
    description: string;
    price_cents: number;
    max_messages_month: number;
  }>;
}

export default function ContaPage() {
  const router = useRouter();
  const [wa, setWa] = useState<WhatsAppData | null>(null);
  const [billing, setBilling] = useState<BillingData | null>(null);
  const [qrBase64, setQrBase64] = useState<string | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [waNotice, setWaNotice] = useState<string | null>(null);
  const [checkoutMethod, setCheckoutMethod] = useState<"pix_automatico" | "cartao_credito">(
    "pix_automatico",
  );
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    try {
      const [waRes, billRes] = await Promise.all([
        fetch("/api/painel/whatsapp"),
        fetch("/api/painel/billing"),
      ]);
      if (waRes.status === 401 || billRes.status === 401) {
        router.push("/entrar");
        return;
      }
      if (waRes.ok) {
        const waJson = (await waRes.json()) as WhatsAppData;
        setWa(waJson);
        if (waJson.status === "connected") {
          setQrBase64(null);
        } else if (waJson.qrBase64) {
          setQrBase64(waJson.qrBase64);
        }
      }
      if (billRes.ok) setBilling(await billRes.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  // Polling automático enquanto aguarda QR Code ou leitura no celular
  useEffect(() => {
    if (wa?.status !== "starting" && wa?.status !== "scan_qr") return;
    const timer = setInterval(() => {
      void loadAll();
    }, 3500);
    return () => clearInterval(timer);
  }, [wa?.status]);

  async function handleWaAction(
    action: "connect" | "refresh_qr" | "disconnect" | "sync" | "toggle_auto_reply" | "toggle_voice_reply",
    enabled?: boolean,
  ) {
    if (action === "sync") setSyncing(true);
    else setWaBusy(true);
    setWaNotice(null);

    try {
      const res = await fetch("/api/painel/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "toggle_auto_reply" || action === "toggle_voice_reply"
            ? { action, enabled }
            : { action },
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        setWaNotice(json.message || "Erro ao comunicar com o serviço de WhatsApp.");
        return;
      }

      if (action === "sync") {
        setWaNotice(
          json.connected
            ? `Sincronizado! ${json.contactsSynced} contato(s) e ${json.conversationsSynced} conversa(s) importada(s). Veja em Contatos e Conversas.`
            : "Conecte seu WhatsApp primeiro para sincronizar os contatos.",
        );
      } else if (json.qrBase64) {
        setQrBase64(json.qrBase64);
      } else if (action === "disconnect" || json.status === "connected") {
        setQrBase64(null);
      }
      await loadAll();
    } finally {
      setWaBusy(false);
      setSyncing(false);
    }
  }

  async function handleCheckout(planSlug: "basico" | "essencial" | "profissional" | "escala") {
    setCheckoutNotice(null);
    const res = await fetch("/api/painel/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planSlug, paymentMethod: checkoutMethod }),
    });
    const json = await res.json();
    if (json.checkoutUrl) {
      window.open(json.checkoutUrl, "_blank", "noopener,noreferrer");
      setCheckoutNotice("Checkout Cakto aberto em uma nova aba.");
    } else {
      setCheckoutNotice(json.message || "Plano selecionado para pagamento.");
    }
  }

  if (loading) {
    return (
      <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
        Carregando conexão WhatsApp e plano...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-white">Conta, WhatsApp e Plano</h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Conecte seu número pelo QR Code e gerencie sua assinatura mensal via Cakto.
        </p>
      </div>

      {/* Conexão WhatsApp (WAHA GOWS modular) */}
      <section className="rounded-3xl border border-slate-800 bg-[#081833] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[#2bff4d]/15 text-[#2bff4d] flex items-center justify-center">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Conexão do WhatsApp</h2>
              <p className="text-xs text-slate-400">
                Status atual:{" "}
                <span className="font-bold text-[#2bff4d]">
                  {wa?.status === "connected"
                    ? "Conectado"
                    : wa?.status === "scan_qr" || wa?.status === "starting"
                      ? "Aguardando leitura do QR Code"
                      : "Desconectado"}
                </span>
                {wa?.phoneNumber ? ` · ${wa.phoneNumber}` : ""}
              </p>
              {wa?.voiceCapabilities && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {(wa.voiceCapabilities.chatProviders?.length ?? 0) > 0
                    ? `IA ativa: ${wa.voiceCapabilities.chatProviders?.join(", ")} · `
                    : ""}
                  Áudios no WhatsApp:{" "}
                  {wa.voiceCapabilities.sttConfigured
                    ? `Transcrição pronta (${wa.voiceCapabilities.sttProviders?.join(", ") || "ativa"})`
                    : "Aguardando chave MiniMax/Gemini/OpenRouter/OpenAI"}{" "}
                  ·{" "}
                  {wa.voiceCapabilities.ttsConfigured
                    ? `Voz disponível (${wa.voiceCapabilities.ttsProviders?.join(", ") || "ativa"})`
                    : "Sem síntese configurada"}
                  {wa.visionCapabilities && (
                    <>
                      {" · "}
                      Visão (fotos/PIX):{" "}
                      {wa.visionCapabilities.visionConfigured
                        ? `Pronta (${wa.visionCapabilities.visionProviders?.join(", ") || "ativa"})`
                        : "Aguardando chave MiniMax/Gemini/OpenRouter/OpenAI"}
                    </>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={waBusy || !wa?.whatsappAllowed}
              onClick={() => void handleWaAction("connect")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-2.5 text-xs font-extrabold text-[#040d1e] disabled:opacity-40 cursor-pointer"
            >
              <QrCode className="h-4 w-4" />
              {wa?.status === "connected" ? "Reconectar" : "Conectar via QR Code"}
            </button>

            {wa?.status === "connected" && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleWaAction("sync")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2bff4d]/50 bg-[#2bff4d]/10 px-3.5 py-2.5 text-xs font-bold text-[#2bff4d] hover:bg-[#2bff4d]/20 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Sincronizando..." : "Sincronizar contatos"}
              </button>
            )}

            <button
              type="button"
              disabled={waBusy}
              onClick={() =>
                void handleWaAction("toggle_auto_reply", !(wa?.autoReplyEnabled ?? true))
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#040d1e] px-3.5 py-2.5 text-xs font-semibold text-white hover:border-cyan-400 cursor-pointer"
            >
              {wa?.autoReplyEnabled ? (
                <>
                  <PauseCircle className="h-4 w-4 text-amber-300" />
                  Pausar IA
                </>
              ) : (
                <>
                  <PlayCircle className="h-4 w-4 text-[#2bff4d]" />
                  Reativar IA
                </>
              )}
            </button>

            <button
              type="button"
              disabled={waBusy}
              onClick={() =>
                void handleWaAction("toggle_voice_reply", !(wa?.voiceReplyEnabled ?? false))
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold cursor-pointer ${
                wa?.voiceReplyEnabled
                  ? "border-[#2bff4d]/50 bg-[#2bff4d]/10 text-[#2bff4d]"
                  : "border-slate-700 bg-[#040d1e] text-slate-300 hover:border-cyan-400"
              }`}
            >
              <Volume2 className="h-4 w-4" />
              {wa?.voiceReplyEnabled ? "Voz sob demanda: Ligada" : "Voz sob demanda: Desligada"}
            </button>

            {wa?.status === "connected" && (
              <button
                type="button"
                disabled={waBusy}
                onClick={() => void handleWaAction("disconnect")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 px-3.5 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 cursor-pointer"
              >
                <Unplug className="h-4 w-4" />
                Desconectar
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-400">
            O KAIROS responde sempre em texto. Quando o cliente pedir explicitamente (ex.:
            &quot;me responda falando&quot;), ele responde em áudio — desde que a voz sob demanda
            esteja ligada.
          </p>
        </div>

        {qrBase64 && (
          <div className="rounded-2xl border border-[#2bff4d]/40 bg-[#040d1e] p-5 flex flex-col sm:flex-row items-center gap-5">
            <img
              src={
                qrBase64.startsWith("data:")
                  ? qrBase64
                  : `data:image/png;base64,${qrBase64}`
              }
              alt="QR Code do WhatsApp"
              className="h-48 w-48 rounded-xl bg-white p-2"
            />
            <div className="space-y-3 text-xs sm:text-sm text-slate-300">
              <p className="font-bold text-white">Leia este QR Code no seu WhatsApp</p>
              <p>
                Abra WhatsApp → Dispositivos conectados → Conectar dispositivo e aponte a câmera.
              </p>
              <button
                type="button"
                disabled={waBusy}
                onClick={() => void handleWaAction("refresh_qr")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-white hover:border-[#2bff4d] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Atualizar QR Code
              </button>
            </div>
          </div>
        )}

        {waNotice && (
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100">
            {waNotice}
          </div>
        )}
      </section>

      {/* Assinatura e consumo mensal */}
      {billing && (
        <section className="rounded-3xl border border-slate-800 bg-[#081833] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">
                Seu Plano: {billing.currentPlanName}
              </h2>
              <p className="text-xs text-slate-400">
                {billing.subscriptionStatus === "active"
                  ? "Assinatura ativa via Cakto."
                  : billing.lifecycle.billingOnly
                    ? "Teste de 10 dias encerrado — escolha uma forma de pagamento abaixo."
                    : `Teste grátis ativo · ${billing.lifecycle.daysRemaining} dia(s) restante(s).`}
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#040d1e] p-1">
              <button
                type="button"
                onClick={() => setCheckoutMethod("pix_automatico")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                  checkoutMethod === "pix_automatico"
                    ? "bg-[#2bff4d] text-[#040d1e]"
                    : "text-slate-300"
                }`}
              >
                Pix Automático
              </button>
              <button
                type="button"
                onClick={() => setCheckoutMethod("cartao_credito")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                  checkoutMethod === "cartao_credito"
                    ? "bg-[#2bff4d] text-[#040d1e]"
                    : "text-slate-300"
                }`}
              >
                Cartão de Crédito
              </button>
            </div>
          </div>

          <UsageMeter
            messages={billing.usage.messages}
            maxMessages={billing.limits.maxMessagesMonth}
            tokens={billing.usage.tokens}
            maxTokens={billing.limits.maxTokensMonth}
            planName={billing.currentPlanName}
            showUpgradeLink={false}
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {billing.plans.map((plan) => (
              <div
                key={plan.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between space-y-4 ${
                  plan.slug === billing.currentPlanSlug
                    ? "border-[#2bff4d]/60 bg-[#0b1f40]"
                    : "border-slate-800 bg-[#040d1e]/60"
                }`}
              >
                <div className="space-y-1.5">
                  <p className="font-bold text-white">{plan.name}</p>
                  <p className="text-2xl font-extrabold text-[#2bff4d]">
                    {formatCurrencyBRL(plan.price_cents)}
                    <span className="text-xs font-normal text-slate-400"> / mês</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    Até {plan.max_messages_month.toLocaleString("pt-BR")} mensagens/mês
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCheckout(plan.slug)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-2.5 text-xs font-extrabold text-[#040d1e] hover:bg-[#5cff76] cursor-pointer transition"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Assinar {plan.name}
                </button>
              </div>
            ))}
          </div>

          {checkoutNotice && (
            <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100">
              {checkoutNotice}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
