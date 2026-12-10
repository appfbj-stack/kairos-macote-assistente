"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { GoogleAuthButton } from "@/components/GoogleAuthButton";

export default function EntrarPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleGoogleError = useCallback((msg: string) => setError(msg), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429) {
          setError("Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.");
        } else {
          setError("E-mail ou senha incorretos.");
        }
        return;
      }

      router.push(data.isPlatformAdmin ? "/admin" : "/painel");
      router.refresh();
    } catch {
      setError("Falha ao conectar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#040d1e] text-slate-100 kairos-grid-bg flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/mascot/kairos-avatar.webp"
              alt="KAIROS"
              className="h-12 w-12 rounded-2xl border border-[#2bff4d]/50 shadow-lg"
            />
          </Link>
          <h1 className="text-2xl font-extrabold text-white">Acessar seu KAIROS Assistente</h1>
          <p className="text-sm text-slate-400">
            Acompanhe conversas, contatos e configure seu atendimento.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-6 sm:p-8 shadow-2xl space-y-4">
          <GoogleAuthButton mode="login" onError={handleGoogleError} />

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@suaempresa.com.br"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Senha
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2bff4d] px-6 py-3.5 text-sm font-extrabold text-[#040d1e] hover:bg-[#5cff76] disabled:opacity-50 cursor-pointer transition"
            >
              {loading ? "Entrando..." : "Entrar no painel"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            Ainda não tem conta?{" "}
            <Link href="/cadastro" className="font-semibold text-[#2bff4d] hover:underline">
              Começar 10 dias grátis
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
