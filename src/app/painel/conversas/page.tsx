"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, RefreshCw, Send, UserCheck } from "lucide-react";

interface ConversationRow {
  id: string;
  mode: "ai" | "human";
  status: "open" | "pending_human" | "closed";
  unread_count: number;
  last_message_at: string;
  contact_name: string;
  contact_phone: string;
  contact_interest: string;
}

interface MessageRow {
  id: string;
  sender_type: "customer" | "ai" | "human";
  body: string;
  created_at: string;
}

export default function ConversasPage() {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [manualText, setManualText] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    busyRef.current = sending || syncing;
  }, [sending, syncing]);

  async function loadConversations(
    targetId?: string,
    forceSync: boolean = false,
    silent: boolean = false,
  ) {
    if (forceSync) setSyncing(true);
    try {
      const params = new URLSearchParams();
      if (targetId) params.set("conversationId", targetId);
      if (forceSync) params.set("sync", "1");
      const qs = params.toString() ? `?${params.toString()}` : "";

      const res = await fetch(`/api/painel/conversas${qs}`);
      if (res.status === 401) {
        router.push("/entrar");
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setConversations(data.conversations ?? []);
        setSelectedId(data.selectedConversationId ?? null);
        setMessages(data.messages ?? []);
      }
    } finally {
      if (!silent) setLoading(false);
      if (forceSync) setSyncing(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    void loadConversations(params.get("id") ?? undefined);

    const timer = setInterval(() => {
      if (busyRef.current || document.visibilityState !== "visible") return;
      void loadConversations(selectedIdRef.current ?? undefined, false, true);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  async function runAction(action: "assume_human" | "return_ai" | "send_manual") {
    if (!selected) return;
    if (action === "send_manual" && !manualText.trim()) return;

    setSending(true);
    setFeedback(null);
    try {
      const body =
        action === "send_manual" ? { action, text: manualText.trim() } : { action };
      const res = await fetch(`/api/painel/conversas/${selected.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setFeedback(json.message || "Não foi possível executar a ação.");
        return;
      }
      if (action === "send_manual") {
        setManualText("");
      }
      await loadConversations(selected.id, false, true);
    } catch {
      setFeedback("Falha de conexão ao enviar mensagem pelo WhatsApp.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Conversas</h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Acompanhe atendimentos do WhatsApp, assuma manualmente ou devolva para o KAIROS.
          </p>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={() => void loadConversations(selectedId ?? undefined, true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2bff4d]/50 bg-[#2bff4d]/10 px-3.5 py-2 text-xs font-bold text-[#2bff4d] hover:bg-[#2bff4d]/20 disabled:opacity-50 cursor-pointer transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Sincronizando..." : "Sincronizar WhatsApp"}
        </button>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
          Carregando conversas...
        </div>
      ) : conversations.length === 0 ? (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center space-y-2">
          <p className="font-bold text-white">Nenhuma conversa registrada ainda</p>
          <p className="text-xs text-slate-400">
            Clique em <strong>Sincronizar WhatsApp</strong> acima para puxar conversas recentes ou
            inicie um atendimento pela aba <strong>Contatos</strong>.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Lista lateral */}
          <div className="lg:col-span-4 rounded-3xl border border-slate-800 bg-[#081833] p-3 space-y-1.5 max-h-[560px] overflow-y-auto">
            {conversations.map((conv) => {
              const active = conv.id === selectedId;
              const pending = conv.status === "pending_human" || conv.mode === "human";
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => void loadConversations(conv.id)}
                  className={`w-full text-left rounded-2xl p-3.5 transition cursor-pointer border ${
                    active
                      ? "border-[#2bff4d]/60 bg-[#0d244a]"
                      : "border-transparent hover:bg-slate-800/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-white truncate">
                      {conv.contact_name || conv.contact_phone}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                        pending
                          ? "bg-amber-400/20 text-amber-300"
                          : "bg-[#2bff4d]/15 text-[#2bff4d]"
                      }`}
                    >
                      {pending ? "Pendente / Você" : "KAIROS IA"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-1">
                    {conv.contact_interest || conv.contact_phone}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Thread ativa */}
          <div className="lg:col-span-8 rounded-3xl border border-slate-800 bg-[#081833] flex flex-col overflow-hidden min-h-[480px]">
            {selected && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 bg-[#0b1f40]">
                  <div>
                    <p className="font-bold text-white">
                      {selected.contact_name || selected.contact_phone}
                    </p>
                    <p className="text-xs text-slate-400">{selected.contact_phone}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    {selected.mode === "ai" ? (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void runAction("assume_human")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-[#040d1e] hover:bg-amber-300 cursor-pointer transition"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Assumir atendimento
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void runAction("return_ai")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#2bff4d] px-3.5 py-2 text-xs font-extrabold text-[#040d1e] hover:bg-[#5cff76] cursor-pointer transition"
                      >
                        <Bot className="h-3.5 w-3.5" />
                        Devolver ao KAIROS
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#050f23] max-h-[380px]">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">
                      Nenhuma mensagem ainda nesta conversa. Escreva abaixo para enviar pelo
                      WhatsApp!
                    </p>
                  ) : (
                    messages.map((m) => {
                      const isCustomer = m.sender_type === "customer";
                      return (
                        <div
                          key={m.id}
                          className={`flex ${isCustomer ? "justify-start" : "justify-end"}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                              isCustomer
                                ? "bg-[#152842] text-slate-100 rounded-bl-sm"
                                : m.sender_type === "human"
                                  ? "bg-cyan-700 text-white rounded-br-sm"
                                  : "bg-[#005c4b] text-white rounded-br-sm"
                            }`}
                          >
                            <span className="block text-[10px] opacity-75 mb-0.5 font-semibold">
                              {isCustomer
                                ? "Cliente"
                                : m.sender_type === "human"
                                  ? "Você (manual)"
                                  : "KAIROS"}
                            </span>
                            {m.body}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {feedback && (
                  <div className="bg-rose-500/15 border-t border-rose-500/30 px-4 py-2 text-xs text-rose-200">
                    {feedback}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction("send_manual");
                  }}
                  className="flex items-center gap-2 border-t border-slate-800 p-3 bg-[#0b1f40]"
                >
                  <input
                    type="text"
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Escreva uma resposta manual no WhatsApp..."
                    className="flex-1 rounded-xl border border-slate-700 bg-[#040d1e] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !manualText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-2.5 text-xs font-extrabold text-[#040d1e] disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    Enviar
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
