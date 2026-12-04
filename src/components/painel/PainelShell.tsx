"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bot,
  CalendarCheck2,
  Home,
  LogOut,
  MessageSquare,
  Settings2,
  Users,
} from "lucide-react";

const MAIN_NAV = [
  { href: "/painel", label: "Início", icon: Home },
  { href: "/painel/conversas", label: "Conversas", icon: MessageSquare },
  { href: "/painel/operacao", label: "Agenda", icon: CalendarCheck2 },
  { href: "/painel/contatos", label: "Contatos", icon: Users },
  { href: "/painel/assistente", label: "Meu Assistente", icon: Bot },
];

export function PainelShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/entrar");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#040d1e] text-slate-100 flex flex-col md:flex-row">
      {/* Sidebar compacta (desktop) */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:border-r md:border-slate-800/80 md:bg-[#061229] md:p-4 md:justify-between shrink-0">
        <div className="space-y-6">
          <Link href="/painel" className="flex items-center gap-3 px-2 py-1">
            <img
              src="/mascot/kairos-avatar.webp"
              alt="KAIROS"
              className="h-10 w-10 rounded-xl border border-[#2bff4d]/50 object-cover"
            />
            <div>
              <span className="block text-sm font-extrabold text-white">
                KAIROS <span className="text-[#2bff4d]">Assistente</span>
              </span>
              <span className="block text-[11px] text-slate-400">Painel simplificado</span>
            </div>
          </Link>

          <nav className="space-y-1.5" aria-label="Menu principal">
            {MAIN_NAV.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/painel"
                  ? pathname === "/painel"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold transition ${
                    active
                      ? "bg-[#2bff4d] text-[#040d1e] shadow-md"
                      : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Acesso secundário: Conta / WhatsApp / Plano */}
        <div className="space-y-2 border-t border-slate-800 pt-4">
          <Link
            href="/painel/conta"
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
              pathname.startsWith("/painel/conta")
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/40"
                : "text-slate-300 hover:bg-slate-800/70"
            }`}
          >
            <Settings2 className="h-4 w-4 shrink-0" />
            <span>Conta, WhatsApp e Plano</span>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-slate-400 hover:bg-slate-800/70 hover:text-rose-300 cursor-pointer transition"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Sair da conta</span>
          </button>
        </div>
      </aside>

      {/* Topbar mobile */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#061229]/95 px-4 py-3 backdrop-blur-md md:hidden">
        <Link href="/painel" className="flex items-center gap-2.5">
          <img
            src="/mascot/kairos-avatar.webp"
            alt="KAIROS"
            className="h-8 w-8 rounded-lg border border-[#2bff4d]/50 object-cover"
          />
          <span className="text-sm font-extrabold text-white">
            KAIROS <span className="text-[#2bff4d]">Assistente</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/painel/conta"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
              pathname.startsWith("/painel/conta")
                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                : "border-slate-700 text-slate-300"
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            Conta
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sair"
            className="rounded-xl border border-slate-700 p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="flex-1 pb-24 md:pb-8">
        <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">{children}</div>
      </main>

      {/* Barra inferior mobile com os itens principais */}
      <nav
        aria-label="Navegação mobile"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-slate-800 bg-[#061229]/95 backdrop-blur-md md:hidden"
      >
        {MAIN_NAV.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/painel"
              ? pathname === "/painel"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
                active ? "text-[#2bff4d]" : "text-slate-400"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
