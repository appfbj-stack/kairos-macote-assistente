"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle2, Clock, Shield } from "lucide-react";

interface AdminTenantRow {
  id: string;
  name: string;
  status: string;
  trial_starts_at: string;
  trial_ends_at: string;
  plan_slug: string | null;
  plan_name: string | null;
  subscription_status: string | null;
  payment_method: string | null;
  whatsapp_status: string | null;
  phone_number: string | null;
  tokens_month: string | number;
  runs_month: string | number;
}

export default function SaaSAdminPage() {
  const router = useRouter();
  const [items, setItems] = useState<AdminTenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadTenants() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/tenants");
      if (res.status === 401) {
        router.push("/entrar");
        return;
      }
      if (res.status === 403) {
        setError("Acesso restrito ao administrador da plataforma KAIROS Assistente.");
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setItems(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTenants();
  }, []);

  async function runAdminAction(body: Record<string, unknown>) {
    await fetch("/api/admin/tenants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    await loadTenants();
  }

  return (
    <div className="min-h-screen bg-[#040d1e] text-slate-100 p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                Administração SaaS · KAIROS Assistente
              </h1>
              <p className="text-xs text-slate-400">
                Empresas cadastradas, período gratuito, assinaturas Cakto, sessões WAHA e consumo.
              </p>
            </div>
          </div>

          <Link
            href="/painel"
            className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#2bff4d]"
          >
            Voltar ao painel
          </Link>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
            Carregando empresas...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
            {error}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
            Nenhuma empresa cadastrada ainda.
          </div>
        ) : (
          <div className="grid gap-4">
            {items.map((t) => (
              <div
                key={t.id}
                className="rounded-2xl border border-slate-800 bg-[#081833] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-bold text-white">{t.name}</h2>
                    <span className="rounded-full bg-[#2bff4d]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#2bff4d]">
                      {t.status}
                    </span>
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
                      Plano: {t.plan_name ?? "Essencial"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Assinatura: {t.subscription_status ?? "Em teste"} ({t.payment_method ?? "sem cobrança"})
                    {" · "}WhatsApp: {t.whatsapp_status ?? "disconnected"}
                    {t.phone_number ? ` (${t.phone_number})` : ""}
                  </p>
                  <p className="text-xs text-slate-400">
                    Consumo mês: {Number(t.runs_month).toLocaleString("pt-BR")} execuções ·{" "}
                    {Number(t.tokens_month).toLocaleString("pt-BR")} tokens · Trial até{" "}
                    {new Date(t.trial_ends_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void runAdminAction({
                        action: "extend_trial",
                        tenantId: t.id,
                        extraDays: 5,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs font-semibold text-white hover:border-cyan-400 cursor-pointer"
                  >
                    <Clock className="h-3.5 w-3.5 text-cyan-400" />
                    +5 dias trial
                  </button>

                  {t.status === "bloqueado" ? (
                    <button
                      type="button"
                      onClick={() =>
                        void runAdminAction({ action: "unblock", tenantId: t.id })
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-[#2bff4d] px-3 py-2 text-xs font-extrabold text-[#040d1e] cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Desbloquear
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void runAdminAction({
                          action: "block",
                          tenantId: t.id,
                          reason: "Suspensão administrativa",
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Bloquear
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
