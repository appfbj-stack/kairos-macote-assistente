"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { GoogleAuthButton } from "@/components/GoogleAuthButton";

export default function CadastroPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleGoogleError = useCallback((msg: string) => setError(msg), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!acceptedTerms) {
      setError("Aceite os Termos de Uso e a Política de Privacidade para criar sua conta.");
      return;
    }
    setLoading(true);

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, companyName, email, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429) {
          setError("Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.");
        } else if (data.error === "email_already_registered") {
          setError("Este e-mail já está cadastrado. Tente entrar na sua conta.");
        } else {
          setError("Verifique os campos preenchidos (senha mínima de 8 caracteres).");
        }
        return;
      }

      router.push("/painel/assistente");
      router.refresh();
    } catch {
      setError("Não foi possível concluir o cadastro agora. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#040d1e] text-slate-100 kairos-grid-bg flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-4xl grid gap-8 md:grid-cols-12 items-center">
        <div className="md:col-span-5 space-y-5">
          <Link href="/" className="inline-flex items-center gap-2.5 text-white font-bold">
            <img
              src="/mascot/kairos-avatar.webp"
              alt="KAIROS"
              className="h-9 w-9 rounded-xl border border-[#2bff4d]/50"
            />
            <span>
              KAIROS <span className="text-[#2bff4d]">Assistente</span>
            </span>
          </Link>

          <div className="rounded-3xl border border-slate-800 bg-[#081833]/85 p-5 space-y-4">
            <img
              src="/mascot/kairos-boas-vindas.webp"
              alt="Mascote KAIROS dando boas-vindas"
              className="w-40 mx-auto rounded-2xl border border-[#2bff4d]/30"
            />
            <div className="space-y-2 text-center md:text-left">
              <p className="text-base font-bold text-white">
                Teste grátis por 10 dias sem compromisso
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                Logo após o cadastro, o KAIROS vai conversar com você para preparar seu atendimento
                em menos de 3 minutos.
              </p>
            </div>
            <ul className="space-y-2 text-xs text-slate-300 pt-1">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0" />
                Sem cartão de crédito ou Pix antecipado
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0" />
                Painel simples feito para usar no celular
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0" />
                WhatsApp e dados exclusivos da sua empresa
              </li>
            </ul>
          </div>
        </div>

        <div className="md:col-span-7">
          <div className="rounded-3xl border border-slate-800 bg-[#081833] p-6 sm:p-8 shadow-2xl">
            <h1 className="text-2xl font-extrabold text-white">Começar 10 dias grátis</h1>
            <p className="mt-1 text-sm text-slate-400">
              Preencha seus dados para liberar seu assistente no WhatsApp.
            </p>

            <div className="mt-6">
              <GoogleAuthButton mode="signup" onError={handleGoogleError} />
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="fullName" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Seu nome completo
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex.: Mariana Souza"
                  className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="companyName" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Nome da sua empresa
                </label>
                <input
                  id="companyName"
                  type="text"
                  required
                  minLength={2}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex.: Studio Lumière ou Auto Center Prime"
                  className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  E-mail profissional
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
                  Crie uma senha (mínimo 8 caracteres)
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 accent-[#2bff4d]"
                />
                <span>
                  Li e concordo com os{" "}
                  <Link
                    href="/termos"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#2bff4d] hover:underline"
                  >
                    Termos de Uso
                  </Link>{" "}
                  e a{" "}
                  <Link
                    href="/privacidade"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-cyan-300 hover:underline"
                  >
                    Política de Privacidade (LGPD)
                  </Link>
                  .
                </span>
              </label>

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
                {loading ? "Preparando sua conta..." : "Criar conta e conversar com KAIROS"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-slate-400">
              Já tem conta no KAIROS Assistente?{" "}
              <Link href="/entrar" className="font-semibold text-[#2bff4d] hover:underline">
                Entrar agora
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
