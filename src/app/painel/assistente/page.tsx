"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GoogleCalendarBanner } from "@/components/GoogleCalendarBanner";
import {
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript?: string }> & { isFinal?: boolean }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface AssistantConfig {
  company_name: string;
  services_summary: string;
  business_hours: { texto?: string };
  qualification_questions: string[];
  handoff_rules: { quando_encaminhar?: string };
  commercial_info: string;
  faq: Array<{ pergunta?: string; resposta?: string }>;
  tone_of_voice: string;
  greeting_message: string;
}

interface ChatItem {
  role: "kairos" | "user";
  text: string;
}

const QUICK_TOPICS = [
  { label: "Ver o que eu falo", topic: "auto" as const, hint: "O que você fala quando um cliente entra em contato?" },
  {
    label: "Agendar / Lembrete",
    topic: "schedule" as const,
    hint: "Guarde na minha agenda dia 01/10 às 08:00: compromisso e me lembre 1 dia antes",
  },
  { label: "Alterar saudação", topic: "greeting" as const, hint: "Mudar mensagem inicial para..." },
  { label: "Serviços oferecidos", topic: "services" as const, hint: "Nossos principais serviços são..." },
  { label: "Horários", topic: "hours" as const, hint: "Atendemos de segunda a sexta..." },
  { label: "Perguntas aos clientes", topic: "questions" as const, hint: "Perguntar qual serviço e bairro..." },
  { label: "Quando encaminhar", topic: "handoff" as const, hint: "Encaminhar para mim quando..." },
  { label: "Tom de voz", topic: "tone" as const, hint: "Tom de voz simpático e direto" },
  { label: "Criar tarefa", topic: "task" as const, hint: "Criar tarefa: " },
];

export default function MeuAssistentePage() {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<string>("auto");
  const [config, setConfig] = useState<AssistantConfig | null>(null);
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [celebrating, setCelebrating] = useState(false);

  // Voz no painel (Web Speech API - custo zero de API)
  const [speechSupported, setSpeechSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const selectedTopicRef = useRef<string>("auto");
  const sendMessageRef = useRef<(text: string) => Promise<void>>(async () => {});

  useEffect(() => {
    selectedTopicRef.current = selectedTopic;
  }, [selectedTopic]);

  function speakText(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = "pt-BR";
    const ptVoice = window.speechSynthesis
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith("pt-br") || v.lang.toLowerCase().startsWith("pt"));
    if (ptVoice) utterance.voice = ptVoice;
    utterance.rate = 1.03;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      const win = window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      };
      setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    }

    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/painel/assistant");
        if (res.status === 401) {
          router.push("/entrar");
          return;
        }
        const json = await res.json();
        if (res.ok && active) {
          setConfig(json.config);
          setOnboardingCompleted(Boolean(json.onboardingCompleted));
          setStepIndex(Number(json.stepIndex ?? 0));
          setMessages([{ role: "kairos", text: json.initialGreeting }]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup stop error
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [router]);

  async function sendMessage(rawText: string) {
    const clean = rawText.trim();
    if (!clean || sending) return;

    stopSpeaking();
    setMessages((prev) => [...prev, { role: "user", text: clean }]);
    setInput("");
    setSending(true);
    setCelebrating(false);

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role === "user" ? ("user" as const) : ("assistant" as const),
        content: m.text.slice(0, 1500),
      }));

      const res = await fetch("/api/painel/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          topic: selectedTopicRef.current,
          history: historyPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = "Ops, não consegui salvar agora. Tente novamente.";
        setMessages((prev) => [...prev, { role: "kairos", text: errText }]);
        if (voiceOutputEnabled) speakText(errText);
        return;
      }

      setMessages((prev) => [...prev, { role: "kairos", text: data.reply }]);
      setConfig(data.config);
      setOnboardingCompleted(Boolean(data.onboardingCompleted));
      setStepIndex(Number(data.stepIndex ?? 0));
      setSelectedTopic("auto");
      setCelebrating(true);
      if (voiceOutputEnabled && data.reply) {
        speakText(String(data.reply));
      }
    } finally {
      setSending(false);
    }
  }

  sendMessageRef.current = sendMessage;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    await sendMessage(input);
  }

  function toggleMicrophone() {
    setVoiceNotice(null);
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop error
      }
      setListening(false);
      return;
    }

    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecCtor) {
      setVoiceNotice("Seu navegador não suporta ditado por microfone. Digite normalmente.");
      return;
    }

    stopSpeaking();
    const recognition = new RecCtor();
    recognition.lang = "pt-BR";
    recognition.interimResults = true;
    recognition.continuous = false;

    let finalTranscript = "";
    recognition.onresult = (event) => {
      let combined = "";
      let isFinal = false;
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const part = res?.[0]?.transcript ?? "";
        combined += part;
        if (res?.isFinal) isFinal = true;
      }
      setInput(combined);
      if (isFinal) {
        finalTranscript = combined.trim();
      }
    };

    recognition.onerror = () => {
      setListening(false);
      setVoiceNotice("Não consegui captar o microfone. Verifique a permissão do navegador.");
    };

    recognition.onend = () => {
      setListening(false);
      if (finalTranscript) {
        void sendMessageRef.current(finalTranscript);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceNotice("Não foi possível iniciar o microfone neste navegador.");
    }
  }

  const mascotImage = sending
    ? "/mascot/kairos-pensando.webp"
    : celebrating
      ? "/mascot/kairos-comemorando.webp"
      : onboardingCompleted
        ? "/mascot/kairos-configurando.webp"
        : "/mascot/kairos-boas-vindas.webp";

  return (
    <div className="space-y-5">
      {/* Cabeçalho com o mascote KAIROS */}
      <div className="rounded-3xl border border-slate-800 bg-[#081833] p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src={mascotImage}
            alt="Mascote KAIROS Assistente"
            className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover border border-[#2bff4d]/50 shrink-0"
          />
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2bff4d]">
              <Sparkles className="h-3.5 w-3.5" />
              Meu Assistente KAIROS
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white">
              Configure tudo conversando com o KAIROS
            </h1>
            <p className="text-xs text-slate-400">
              {onboardingCompleted
                ? "Peça alterações de horários, serviços, mensagens ou regras em linguagem natural."
                : `Configuração guiada rápida · Passo ${Math.min(stepIndex + 1, 5)} de 5`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <GoogleCalendarBanner from="assistente" compact />

          {speaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-200 cursor-pointer"
            >
              <VolumeX className="h-3.5 w-3.5" />
              Parar voz
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !voiceOutputEnabled;
              setVoiceOutputEnabled(next);
              if (!next) stopSpeaking();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
              voiceOutputEnabled
                ? "border-[#2bff4d]/50 bg-[#2bff4d]/10 text-[#2bff4d]"
                : "border-slate-700 bg-[#040d1e] text-slate-300"
            }`}
          >
            {voiceOutputEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {voiceOutputEnabled ? "Voz do KAIROS: Ligada" : "Voz do KAIROS: Desligada"}
          </button>

          <button
            type="button"
            onClick={() => setShowSummary((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#040d1e] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/50 cursor-pointer"
          >
            {showSummary ? "Ocultar resumo" : "Ver resumo salvo"}
            {showSummary ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {voiceNotice && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-100">
          {voiceNotice}
        </div>
      )}

      {showSummary && config && (
        <div className="rounded-2xl border border-cyan-500/30 bg-[#06152c] p-4 grid gap-3 sm:grid-cols-2 text-xs">
          <div>
            <span className="text-slate-400 block">Empresa</span>
            <span className="font-bold text-white">{config.company_name || "Não definido"}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Tom de comunicação</span>
            <span className="font-bold text-white">{config.tone_of_voice}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Serviços</span>
            <span className="text-slate-200">{config.services_summary || "Ainda não informado"}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Horários</span>
            <span className="text-slate-200">
              {config.business_hours?.texto || "Ainda não informado"}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Quando encaminhar ao responsável</span>
            <span className="text-slate-200">
              {config.handoff_rules?.quando_encaminhar || "Ainda não informado"}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Saudação</span>
            <span className="text-slate-200">
              {config.greeting_message ||
                `Olá! Eu sou o KAIROS, assistente virtual da ${config.company_name || "sua empresa"}. Como posso te ajudar hoje? (padrão)`}
            </span>
          </div>
        </div>
      )}

      {/* Área conversacional */}
      <div className="rounded-3xl border border-slate-800 bg-[#081833] overflow-hidden flex flex-col">
        <div className="h-[360px] sm:h-[400px] overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#050f23]">
          {loading ? (
            <p className="text-xs text-slate-400">Iniciando conversa com o KAIROS...</p>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#2bff4d] text-[#040d1e] font-semibold rounded-br-sm"
                      : "bg-[#132645] text-slate-100 border border-slate-700/70 rounded-bl-sm"
                  }`}
                >
                  <p>{m.text}</p>
                  {m.role === "kairos" && (
                    <button
                      type="button"
                      onClick={() => speakText(m.text)}
                      title="Ouvir resposta"
                      className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-300 hover:text-white cursor-pointer"
                    >
                      <Volume2 className="h-3 w-3" />
                      Ouvir
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl bg-[#132645] px-4 py-2.5 text-xs text-[#2bff4d] animate-pulse">
                KAIROS está pensando...
              </div>
            </div>
          )}
        </div>

        {onboardingCompleted && (
          <div className="flex flex-wrap gap-1.5 border-t border-slate-800 bg-[#061229] px-4 py-2.5">
            {QUICK_TOPICS.map((item) => (
              <button
                key={item.topic}
                type="button"
                onClick={() => {
                  setSelectedTopic(item.topic);
                  if (!input.trim()) {
                    setInput(item.hint);
                  }
                }}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  selectedTopic === item.topic
                    ? "bg-[#2bff4d] text-[#040d1e]"
                    : "border border-slate-700 text-slate-300 hover:border-cyan-400"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={handleSend}
          className="flex items-center gap-2 border-t border-slate-800 bg-[#0b1f40] p-3"
        >
          {speechSupported && (
            <button
              type="button"
              disabled={loading || sending}
              onClick={toggleMicrophone}
              title={listening ? "Parar gravação" : "Falar com o KAIROS por voz"}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-3 text-xs font-extrabold cursor-pointer transition shrink-0 ${
                listening
                  ? "bg-rose-500 text-white animate-pulse"
                  : "border border-cyan-400/50 bg-[#040d1e] text-cyan-200 hover:bg-cyan-500/15"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span className="hidden sm:inline">
                {listening ? "Ouvindo você..." : "Falar"}
              </span>
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading || sending}
            placeholder={
              listening
                ? "Ouvindo você... fale agora!"
                : onboardingCompleted
                  ? "Ex.: Alterar horário para seg a sex 08h às 18h..."
                  : "Digite sua resposta para o KAIROS..."
            }
            className="flex-1 rounded-xl border border-slate-700 bg-[#040d1e] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-[#2bff4d] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-3 text-sm font-extrabold text-[#040d1e] hover:bg-[#5cff76] disabled:opacity-40 cursor-pointer transition"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </form>
      </div>
    </div>
  );
}
