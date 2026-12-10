"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

function googleErrorText(code: string | null): string | null {
  switch (code) {
    case "google_indisponivel":
      return "O login com Google ainda não está habilitado neste ambiente.";
    case "google_cancelado":
      return "Login com Google cancelado. Você pode tentar novamente quando quiser.";
    case "google_estado_invalido":
      return "Sua tentativa de login com Google expirou. Tente novamente.";
    case "google_email_nao_verificado":
      return "Sua conta Google precisa estar com o e-mail verificado para entrar.";
    case "google_conflito":
      return "Este e-mail já está vinculado a outra conta Google. Entre com e-mail e senha ou fale com o suporte.";
    case "google_muitas_tentativas":
      return "Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.";
    case "google_falhou":
      return "Não foi possível validar sua conta Google agora. Tente novamente.";
    default:
      return null;
  }
}

export function GoogleAuthButton({
  mode,
  onError,
}: {
  mode: "login" | "signup";
  onError?: (msg: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let active = true;

    const params = new URLSearchParams(window.location.search);
    const errMsg = googleErrorText(params.get("erro"));
    if (errMsg && onError) {
      onError(errMsg);
    }

    fetch("/api/auth/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { google?: boolean } | null) => {
        if (active && data?.google) {
          setEnabled(true);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [onError]);

  if (!enabled) {
    return null;
  }

  return (
    <div className="space-y-4">
      <a
        href={`/api/auth/google?mode=${mode}`}
        className="w-full inline-flex items-center justify-center gap-3 rounded-2xl border border-slate-700 bg-[#040d1e] px-5 py-3 text-sm font-bold text-white hover:border-[#2bff4d]/70 hover:bg-[#0b1f3f] transition"
      >
        <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
          />
          <path
            fill="#34A853"
            d="M3.5 7.5l3.2 2.3C7.6 7.8 9.6 6.4 12 6.4c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.2 2.4 5 4.5 3.5 7.5z"
          />
          <path
            fill="#FBBC05"
            d="M12 21.6c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.6-1.7-5.4-4l-3.3 2.5c1.6 3.1 4.8 5.2 8.7 5.2z"
          />
          <path
            fill="#4285F4"
            d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.2-1 2.2-2.1 2.9l2.9 2.4c1.8-1.6 3-4.2 3-7.6z"
          />
        </svg>
        <span>{mode === "signup" ? "Cadastrar com Google" : "Entrar com Google"}</span>
      </a>

      {mode === "signup" && (
        <p className="text-[11px] text-slate-400 text-center leading-relaxed">
          Ao continuar com Google, você concorda com os{" "}
          <Link href="/termos" target="_blank" rel="noopener noreferrer" className="text-[#2bff4d] hover:underline">
            Termos de Uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">
            Política de Privacidade
          </Link>
          .
        </p>
      )}

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-slate-800" />
        <span className="mx-3 shrink-0 text-[11px] uppercase tracking-wider text-slate-500">
          ou continue com e-mail
        </span>
        <div className="flex-grow border-t border-slate-800" />
      </div>
    </div>
  );
}
