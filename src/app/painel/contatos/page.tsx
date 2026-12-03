"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, MessageSquarePlus, RefreshCw, Search } from "lucide-react";

interface ContactItem {
  id: string;
  name: string;
  phone: string;
  interest: string;
  attendance_status: string;
  first_contact_at: string;
  last_contact_at: string;
  last_conversation_id: string | null;
  last_message_body: string | null;
}

export default function ContatosPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ContactItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [newPhone, setNewPhone] = useState("");
  const [newName, setNewName] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);

  async function load(q: string, forceSync: boolean = false) {
    if (forceSync) setSyncing(true);
    else setLoading(true);

    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (forceSync) params.set("sync", "1");
      const qs = params.toString() ? `?${params.toString()}` : "";

      const res = await fetch(`/api/painel/contatos${qs}`);
      if (res.status === 401) {
        router.push("/entrar");
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setItems(data.items ?? []);
        if (forceSync && data.sync) {
          if (!data.sync.connected) {
            setSyncNotice(
              "WhatsApp ainda não está conectado. Conecte pelo QR Code em Conta e Plano.",
            );
          } else {
            setSyncNotice(
              `Sincronizado! ${data.sync.contactsSynced} contato(s) e ${data.sync.conversationsSynced} conversa(s) importada(s).`,
            );
          }
        }
      }
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    void load("");
  }, []);

  async function handleOpenChat(contact: ContactItem) {
    if (contact.last_conversation_id) {
      router.push(`/painel/conversas?id=${contact.last_conversation_id}`);
      return;
    }

    setOpeningId(contact.id);
    try {
      const res = await fetch("/api/painel/contatos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: contact.id }),
      });
      const json = await res.json();
      if (res.ok && json.conversationId) {
        router.push(`/painel/conversas?id=${json.conversationId}`);
      }
    } finally {
      setOpeningId(null);
    }
  }

  async function handleStartNewChat(e: React.FormEvent) {
    e.preventDefault();
    const cleanPhone = newPhone.replace(/\D+/g, "");
    if (cleanPhone.length < 8) return;

    setOpeningId("new");
    try {
      const res = await fetch("/api/painel/contatos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanPhone, name: newName.trim() }),
      });
      const json = await res.json();
      if (res.ok && json.conversationId) {
        router.push(`/painel/conversas?id=${json.conversationId}`);
      }
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Contatos</h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Contatos sincronizados do seu WhatsApp e clientes que chamaram sua empresa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void load(query, true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#2bff4d]/50 bg-[#2bff4d]/10 px-3.5 py-2 text-xs font-bold text-[#2bff4d] hover:bg-[#2bff4d]/20 disabled:opacity-50 cursor-pointer transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Sincronizando..." : "Sincronizar WhatsApp"}
          </button>

          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#081833] px-3.5 py-2 text-xs font-semibold text-white hover:border-cyan-400 cursor-pointer transition"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-cyan-400" />
            Novo número
          </button>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load(query);
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar nome ou telefone..."
            className="w-full rounded-xl border border-slate-700 bg-[#081833] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-[#2bff4d] px-4 py-2 text-xs font-extrabold text-[#040d1e] cursor-pointer"
        >
          Buscar
        </button>
      </form>

      {showNewForm && (
        <form
          onSubmit={handleStartNewChat}
          className="rounded-2xl border border-cyan-500/40 bg-[#081833] p-4 grid gap-3 sm:grid-cols-3 items-end"
        >
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Telefone com DDI/DDD
            </label>
            <input
              type="text"
              required
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Ex.: 5511999998888"
              className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs sm:text-sm text-white focus:border-[#2bff4d] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Nome (opcional)
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome do cliente"
              className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs sm:text-sm text-white focus:border-[#2bff4d] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={openingId === "new"}
            className="rounded-xl bg-[#2bff4d] px-4 py-2.5 text-xs font-extrabold text-[#040d1e] hover:bg-[#5cff76] cursor-pointer"
          >
            {openingId === "new" ? "Abrindo..." : "Iniciar conversa"}
          </button>
        </form>
      )}

      {syncNotice && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100">
          {syncNotice}
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
          Carregando contatos do WhatsApp...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center space-y-3">
          <p className="font-bold text-white">Nenhum contato encontrado ainda</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Se você acabou de conectar o WhatsApp pelo QR Code, clique em{" "}
            <strong className="text-[#2bff4d]">Sincronizar WhatsApp</strong> acima para importar
            seus contatos e conversas recentes.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {items.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-slate-800 bg-[#081833] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-white">{c.name || c.phone}</p>
                  <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                    {c.attendance_status}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Telefone: <span className="font-mono text-white">{c.phone}</span> · 1º contato:{" "}
                  {new Date(c.first_contact_at).toLocaleDateString("pt-BR")}
                </p>
                {c.interest && <p className="text-xs text-[#2bff4d]">Interesse: {c.interest}</p>}
                {c.last_message_body && (
                  <p className="text-xs text-slate-400 truncate max-w-2xl">
                    Última mensagem: “{c.last_message_body}”
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={openingId === c.id}
                onClick={() => void handleOpenChat(c)}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-2 text-xs font-extrabold text-[#040d1e] hover:bg-[#5cff76] disabled:opacity-50 cursor-pointer transition"
              >
                {openingId === c.id
                  ? "Abrindo..."
                  : c.last_conversation_id
                    ? "Ver conversa"
                    : "Conversar"}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
