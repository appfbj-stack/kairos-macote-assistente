"use client";

import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, Smartphone, Unlink } from "lucide-react";

interface GoogleCalendarStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface GoogleCalendarBannerProps {
  from: "operacao" | "assistente";
  compact?: boolean;
}

export function GoogleCalendarBanner({ from, compact = false }: GoogleCalendarBannerProps) {
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  async function loadStatus() {
    try {
      const res = await fetch("/api/painel/google-calendar");
      if (!res.ok) return;
      const data = (await res.json()) as GoogleCalendarStatus;
      setStatus(data);
    } catch {
      // falha silenciosa para não poluir o painel
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  if (!status || !status.configured) {
    return null;
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      const res = await fetch("/api/painel/google-calendar", { method: "DELETE" });
      if (res.ok) {
        await loadStatus();
      }
    } finally {
      setDisconnecting(false);
    }
  }

  if (compact) {
    if (status.connected) {
      return (
        <div
          title={
            status.email
              ? `Sincronizado com ${status.email} (avisos no celular 1 dia antes e 1 hora antes)`
              : "Avisos automáticos ativos no celular"
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2bff4d]/40 bg-[#2bff4d]/10 px-3 py-2 text-xs font-semibold text-[#2bff4d]"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>Lembretes no celular ativos</span>
        </div>
      );
    }

    return (
      <a
        href={`/api/auth/google/calendar?from=${from}`}
        className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
      >
        <Smartphone className="h-3.5 w-3.5 shrink-0" />
        <span>Ativar lembretes no celular (Google)</span>
      </a>
    );
  }

  if (status.connected) {
    return (
      <div className="rounded-2xl border border-[#2bff4d]/35 bg-[#071d29] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0" />
          <div>
            <span className="font-bold text-white">Lembretes no celular ativos</span>
            <span className="text-slate-300">
              {status.email ? ` (${status.email})` : ""} — compromissos, aniversários e lembretes
              avisam automaticamente 1 dia antes e 1 hora antes no celular.
            </span>
          </div>
        </div>
        <button
          type="button"
          disabled={disconnecting}
          onClick={handleDisconnect}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white hover:border-slate-500 cursor-pointer disabled:opacity-50"
        >
          <Unlink className="h-3 w-3" />
          {disconnecting ? "Desconectando..." : "Desconectar"}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-cyan-500/35 bg-[#061834] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-xs">
        <BellRing className="h-4 w-4 text-cyan-300 shrink-0" />
        <p className="text-slate-200">
          Ative os avisos no celular para receber lembretes automáticos (1 dia antes e 1 hora antes)
          de cada compromisso e aniversário salvo aqui ou pelo assistente.
        </p>
      </div>
      <a
        href={`/api/auth/google/calendar?from=${from}`}
        className="inline-flex items-center gap-1.5 rounded-xl bg-[#2bff4d] px-3.5 py-2 text-xs font-extrabold text-[#040d1e] hover:bg-[#5cff76] transition shrink-0"
      >
        <Smartphone className="h-3.5 w-3.5" />
        Ativar lembretes no celular (Google)
      </a>
    </div>
  );
}
