"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ArrowRight } from "lucide-react";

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

  async function load(q: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/painel/contatos?q=${encodeURIComponent(q)}`);
      if (res.status === 401) {
        router.push("/entrar");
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
    void load("");
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Contatos</h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Pessoas que entraram em contato pelo seu WhatsApp e o interesse identificado.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load(query);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar nome ou telefone..."
              className="rounded-xl border border-slate-700 bg-[#081833] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#2bff4d] px-3.5 py-2 text-xs font-extrabold text-[#040d1e] cursor-pointer"
          >
            Buscar
          </button>
        </form>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
          Carregando contatos...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center space-y-2">
          <p className="font-bold text-white">Nenhum contato encontrado</p>
          <p className="text-xs text-slate-400">
            Cada novo cliente que chamar no WhatsApp conectado é salvo automaticamente aqui.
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
                  <p className="font-bold text-white">{c.name || "Cliente sem nome"}</p>
                  <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                    {c.attendance_status}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Telefone: <span className="font-mono text-white">{c.phone}</span> · 1º contato:{" "}
                  {new Date(c.first_contact_at).toLocaleDateString("pt-BR")}
                </p>
                {c.interest && (
                  <p className="text-xs text-[#2bff4d]">Interesse: {c.interest}</p>
                )}
                {c.last_message_body && (
                  <p className="text-xs text-slate-400 truncate max-w-2xl">
                    Última mensagem: “{c.last_message_body}”
                  </p>
                )}
              </div>

              {c.last_conversation_id && (
                <Link
                  href={`/painel/conversas?id=${c.last_conversation_id}`}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:border-[#2bff4d] transition"
                >
                  Ver conversa <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
