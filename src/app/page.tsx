import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  Brain,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Mic,
  QrCode,
  ScanEye,
  Smartphone,
  Sparkles,
  XCircle,
  Zap,
} from "lucide-react";
import { DEFAULT_PLANS_CATALOG } from "@/lib/plans-catalog";
import { SimulatorWidget } from "@/components/landing/SimulatorWidget";
import { SegmentShowcase } from "@/components/landing/SegmentShowcase";

const MARQUEE_SEGMENTS = [
  "Clínicas e Consultórios",
  "Estética e Beleza",
  "Oficinas Mecânicas",
  "Escritórios e Serviços",
  "Imobiliárias",
  "Comércio Local",
  "Salões e Barbearias",
  "Lojas e Delivery",
];

const TOOLS_SHOWCASE = [
  {
    icon: CalendarCheck,
    badge: "Agenda",
    title: "Agenda inteligente sem conflitos",
    description:
      "Marca, consulta e cancela horários direto no WhatsApp verificando disponibilidade para nunca duplicar horários.",
    featured: true,
  },
  {
    icon: BellRing,
    badge: "Automação 24h",
    title: "Lembretes automáticos",
    description:
      "Dispara lembretes sozinhos (incluindo aviso automático 2h antes de cada atendimento) para reduzir faltas.",
    featured: true,
  },
  {
    icon: ScanEye,
    badge: "Visão IA",
    title: "Leitura de fotos e comprovantes PIX",
    description:
      "Interpreta imagens enviadas no WhatsApp (peças, receitas, produtos e comprovantes PIX) e cria automaticamente tarefa prioritária de conferência.",
  },
  {
    icon: Mic,
    badge: "Voz & Áudio",
    title: "Áudio no WhatsApp e voz no painel",
    description:
      "Transcreve áudios dos clientes no WhatsApp, responde em voz quando o cliente pede e conversa por voz direto no navegador em Meu Assistente.",
  },
  {
    icon: Brain,
    badge: "Memória",
    title: "Memória contínua por cliente",
    description:
      "Lembra nome, preferências, histórico, convênio ou veículo de cada contato para atender de forma natural e personalizada.",
  },
  {
    icon: ClipboardList,
    badge: "Operação",
    title: "Tarefas e relatórios automáticos",
    description:
      "Resume cada conversa com intenção e urgência e organiza Agenda, Lembretes, Tarefas e Relatórios no hub Operação.",
  },
  {
    icon: Smartphone,
    badge: "Controle total",
    title: "Pausa automática pelo celular",
    description:
      "Respondeu o cliente no WhatsApp do seu telefone? O KAIROS pausa sozinho por 60 minutos para não atrapalhar, e você devolve em 1 clique.",
  },
  {
    icon: Zap,
    badge: "IA resiliente",
    title: "Agrupamento natural + alta disponibilidade",
    description:
      "Reúne rajadas de mensagens seguidas do cliente em uma resposta coerente (sem responder picado) com failover inteligente entre provedores de IA.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Crie sua conta gratuita",
    description:
      "Cadastro em 1 minuto, liberando 10 dias completos de teste sem pedir cartão de crédito ou Pix adiantado.",
    image: "/mascot/kairos-boas-vindas.webp",
  },
  {
    step: "02",
    title: "Converse com o KAIROS",
    description:
      "Ele faz 5 perguntas simples sobre sua empresa, serviços, horários e regras de encaminhamento.",
    image: "/mascot/kairos-configurando.webp",
  },
  {
    step: "03",
    title: "Leia o QR Code do WhatsApp",
    description:
      "Conecte seu número no próprio painel e acompanhe seus primeiros atendimentos acontecendo no automático.",
    image: "/mascot/kairos-comemorando.webp",
  },
];

const FAQS = [
  {
    q: "Preciso saber mexer em sistemas complexos ou automações?",
    a: "Não. Assim que você cria sua conta, o próprio mascote KAIROS inicia um bate-papo guiado com 5 perguntas simples sobre a sua empresa e deixa tudo configurado.",
  },
  {
    q: "Os 10 dias grátis pedem cartão de crédito ou Pix?",
    a: "Não pedem. Você entra, configura com o KAIROS e testa conectado no seu WhatsApp por 10 dias. Só escolhe Pix Automático ou Cartão se decidir continuar.",
  },
  {
    q: "Posso assumir uma conversa manualmente a qualquer momento?",
    a: "Sim. Na aba Conversas você assume e devolve em 1 clique, e se responder diretamente pelo WhatsApp do seu celular, o KAIROS detecta e pausa automaticamente por 60 minutos para não atrapalhar.",
  },
  {
    q: "O KAIROS entende áudios e fotos (como comprovantes PIX) no WhatsApp?",
    a: "Sim. O KAIROS transcreve mensagens de voz dos clientes e lê fotos enviadas (peças, receitas, produtos e comprovantes PIX), criando automaticamente uma tarefa prioritária de conferência quando recebe um comprovante.",
  },
  {
    q: "Ele responde por voz no WhatsApp?",
    a: "Ele atende normalmente em texto. Se o cliente pedir (por exemplo, \"me responda falando\"), ele responde em áudio na hora.",
  },
  {
    q: "Ele consegue agendar horários e enviar lembretes sozinho?",
    a: "Sim. Ele verifica a disponibilidade na Agenda para evitar conflitos de horário, cria lembretes automáticos (como o aviso 2h antes da consulta/serviço) e registra tudo no painel de Operação.",
  },
  {
    q: "Como mudo um preço, serviço ou horário depois de pronto?",
    a: "É só abrir a aba Meu Assistente e mandar uma mensagem normal (ou falar por voz) para o KAIROS, como 'Mudar horário de sábado para 08h às 13h'.",
  },
  {
    q: "Posso cancelar a assinatura quando quiser?",
    a: "Sim. Os planos são mensais e sem fidelidade. Você acompanha tudo direto na área Conta, WhatsApp e Plano.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#030916] text-slate-100 kairos-hero-mesh pb-20 sm:pb-0">
      {/* Header fixo translúcido */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#030916]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="relative">
              <div className="absolute -inset-1 rounded-xl bg-[#2bff4d]/30 blur opacity-60 group-hover:opacity-100 transition" />
              <img
                src="/mascot/kairos-avatar.webp"
                alt="KAIROS Assistente"
                className="relative h-10 w-10 rounded-xl object-cover border border-[#2bff4d]/60"
              />
            </div>
            <div>
              <span className="block text-base font-extrabold tracking-tight text-white">
                KAIROS <span className="text-[#2bff4d]">Assistente</span>
              </span>
              <span className="hidden sm:block text-[11px] text-slate-400">
                Primeiro atendimento inteligente no WhatsApp
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#ferramentas" className="hover:text-white transition">
              Ferramentas
            </a>
            <a href="#como-funciona" className="hover:text-white transition">
              Como funciona
            </a>
            <a href="#simulador" className="hover:text-white transition">
              Simulador
            </a>
            <a href="#segmentos" className="hover:text-white transition">
              Segmentos
            </a>
            <a href="#planos" className="hover:text-white transition">
              Planos
            </a>
            <a href="#faq" className="hover:text-white transition">
              Dúvidas
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/entrar"
              className="rounded-xl border border-slate-700/80 bg-[#081630]/80 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-400/60 hover:text-white transition"
            >
              Entrar
            </Link>
            <Link
              href="/cadastro"
              className="rounded-xl bg-[#2bff4d] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-extrabold text-[#030916] hover:bg-[#5cff76] transition shadow-lg kairos-glow-green"
            >
              Começar grátis
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Hero principal cinemático com o mascote oficial */}
        <section className="relative overflow-hidden mx-auto max-w-6xl px-4 pt-10 pb-14 sm:px-6 lg:pt-16 lg:pb-20">
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#2bff4d]/40 bg-[#2bff4d]/10 px-4 py-1.5 text-xs font-bold text-[#2bff4d] shadow-sm">
                <Zap className="h-3.5 w-3.5 shrink-0" />
                Você cuida da sua empresa. O KAIROS cuida dos primeiros atendimentos.
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[3.35rem] font-extrabold tracking-tight text-white leading-[1.08]">
                Seu WhatsApp atendendo seus clientes de forma{" "}
                <span className="bg-gradient-to-r from-[#2bff4d] via-emerald-300 to-cyan-400 bg-clip-text text-transparent">
                  inteligente.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                Atenda 24h por texto, áudio e foto/PIX, agende horários sem conflitos, dispare
                lembretes automáticos e gere tarefas, relatórios e memória contínua por cliente —
                tudo configurado conversando com o KAIROS por texto ou voz.
              </p>

              <div className="flex flex-col sm:flex-row gap-3.5 pt-1">
                <Link
                  href="/cadastro"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2bff4d] px-7 py-4 text-base font-extrabold text-[#030916] hover:bg-[#5cff76] hover:-translate-y-0.5 transition kairos-glow-green"
                >
                  Começar 10 dias grátis
                  <ArrowRight className="h-5 w-5" />
                </Link>
                <a
                  href="#simulador"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-[#081630]/90 px-6 py-4 text-base font-semibold text-white hover:border-cyan-400/60 hover:-translate-y-0.5 transition"
                >
                  Testar simulador ao vivo
                </a>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-800/80 max-w-lg">
                <div>
                  <p className="text-lg sm:text-xl font-extrabold text-white">10 dias</p>
                  <p className="text-[11px] text-slate-400">grátis sem cartão</p>
                </div>
                <div>
                  <p className="text-lg sm:text-xl font-extrabold text-[#2bff4d]">5 perguntas</p>
                  <p className="text-[11px] text-slate-400">para configurar</p>
                </div>
                <div>
                  <p className="text-lg sm:text-xl font-extrabold text-cyan-300">QR Code</p>
                  <p className="text-[11px] text-slate-400">direto no painel</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 relative">
              {/* Halo luminoso */}
              <div className="absolute -inset-4 rounded-[2.5rem] bg-gradient-to-tr from-[#2bff4d]/25 via-cyan-500/20 to-transparent blur-2xl kairos-animate-ring pointer-events-none" />

              <div className="relative overflow-hidden rounded-[2rem] border border-cyan-400/35 bg-[#06142c] shadow-2xl kairos-glow-cyan">
                <img
                  src="/mascot/kairos-landing.webp"
                  alt="Mascote KAIROS Assistente em palco tecnológico"
                  className="w-full h-auto object-cover"
                />

                {/* Card flutuante superior */}
                <div className="hidden sm:flex absolute top-4 left-4 items-center gap-2.5 rounded-2xl border border-[#2bff4d]/35 bg-[#030916]/88 backdrop-blur-md px-3.5 py-2.5 shadow-xl kairos-animate-float">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#2bff4d] animate-pulse" />
                  <div className="text-xs">
                    <p className="font-bold text-white">WhatsApp atendido na hora</p>
                    <p className="text-[10px] text-slate-300">24h por dia · 7 dias por semana</p>
                  </div>
                </div>

                {/* Card flutuante inferior */}
                <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 rounded-2xl border border-slate-700/80 bg-[#030916]/90 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3 kairos-animate-float-delayed">
                  <div className="flex items-center gap-3">
                    <img
                      src="/mascot/kairos-avatar.webp"
                      alt="KAIROS"
                      className="h-10 w-10 rounded-xl object-cover border border-[#2bff4d]/60 shrink-0"
                    />
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-white">
                        “Olá! Eu sou o KAIROS.”
                      </p>
                      <p className="text-[11px] text-slate-300">
                        Me conte o que sua empresa faz e eu preparo seu atendimento.
                      </p>
                    </div>
                  </div>
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#2bff4d]/15 border border-[#2bff4d]/40 px-3 py-1 text-[11px] font-bold text-[#2bff4d] shrink-0">
                    <QrCode className="h-3 w-3" /> Pronto em 3 min
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Faixa contínua de segmentos */}
        <div className="border-y border-slate-800/80 bg-[#051024]/90 py-3.5 overflow-hidden">
          <div className="kairos-marquee-track gap-8 text-xs sm:text-sm font-semibold text-slate-300">
            {[...MARQUEE_SEGMENTS, ...MARQUEE_SEGMENTS].map((seg, idx) => (
              <span key={idx} className="inline-flex items-center gap-2.5 whitespace-nowrap px-4">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2bff4d]" />
                {seg}
              </span>
            ))}
          </div>
        </div>

        {/* 2. Apresentação do produto — Antes vs Depois */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="rounded-[2rem] kairos-glass-card p-6 sm:p-10 space-y-8">
            <div className="grid gap-8 lg:grid-cols-12 items-center">
              <div className="lg:col-span-4 flex justify-center">
                <div className="relative">
                  <div className="absolute -inset-2 rounded-3xl bg-[#2bff4d]/20 blur-xl" />
                  <img
                    src="/mascot/kairos-explicando.webp"
                    alt="Mascote KAIROS explicando a simplicidade do produto"
                    className="relative w-56 sm:w-68 rounded-2xl border border-[#2bff4d]/35 shadow-2xl"
                  />
                </div>
              </div>
              <div className="lg:col-span-8 space-y-4">
                <span className="inline-block rounded-full bg-[#2bff4d]/10 border border-[#2bff4d]/30 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#2bff4d]">
                  Zero complexidade para o dono
                </span>
                <h2 className="text-2xl sm:text-4xl font-extrabold text-white leading-tight">
                  Esqueça sistemas cheios de telas que ninguém tem tempo de aprender.
                </h2>
                <p className="text-slate-300 leading-relaxed">
                  Quem toca uma pequena empresa não quer montar fluxogramas nem preencher dezenas de
                  cadastros. Com o KAIROS Assistente, você apenas conversa com o KAIROS — ele entende
                  suas regras, responde seus clientes no WhatsApp e entrega as oportunidades prontas.
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-rose-500/25 bg-rose-950/15 p-5 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-rose-300">
                  Sem o KAIROS
                </p>
                <ul className="space-y-2.5 text-sm text-slate-300">
                  <li className="flex items-start gap-2">
                    <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>Cliente manda mensagem e espera horas até alguém responder.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>Você perde tempo respondendo sempre preço, endereço e horário.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>Oportunidades esfriam fora do horário comercial ou no fim de semana.</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[#2bff4d]/35 bg-[#2bff4d]/[0.06] p-5 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[#2bff4d]">
                  Com o KAIROS Assistente
                </p>
                <ul className="space-y-2.5 text-sm text-slate-200">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0 mt-0.5" />
                    <span>
                      Atendimento em segundos no WhatsApp com texto, transcrição de áudio e leitura
                      de fotos/comprovantes PIX.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0 mt-0.5" />
                    <span>
                      Agenda sem conflitos, lembretes automáticos 2h antes, tarefas e relatórios
                      prontos no painel de Operação.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0 mt-0.5" />
                    <span>
                      Configuração e ajustes conversando por texto ou voz em{" "}
                      <strong className="text-white">Meu Assistente</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0 mt-0.5" />
                    <span>
                      Pausa automática por 60 min quando você responde pelo celular, com botão de
                      devolver ao KAIROS em 1 toque.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Vitrine de novas ferramentas em Bento Grid */}
        <section id="ferramentas" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
              Ferramentas inteligentes incluídas
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Tudo que o KAIROS já faz no automático pelo seu WhatsApp
            </h2>
            <p className="text-sm sm:text-base text-slate-300">
              Agenda, lembretes, tarefas, relatórios, memória contínua, voz, leitura de fotos/PIX e
              controle total no seu celular.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-6">
            {TOOLS_SHOWCASE.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className={`rounded-3xl kairos-glass-card p-6 sm:p-7 space-y-3.5 hover:border-[#2bff4d]/45 transition ${
                    item.featured ? "md:col-span-3" : "md:col-span-3 lg:col-span-2"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2bff4d]/15 border border-[#2bff4d]/30 text-[#2bff4d]">
                      <Icon className="h-6 w-6" />
                    </div>
                    <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold text-white">{item.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Simulador interativo ao vivo */}
        <section id="simulador" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <SimulatorWidget />
        </section>

        {/* 5. Exemplos interativos para diferentes segmentos */}
        <section id="segmentos" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-cyan-400">
              Adaptado ao seu negócio
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Veja na prática como o KAIROS atende cada ramo
            </h2>
            <p className="text-sm sm:text-base text-slate-300">
              Selecione um segmento abaixo para ver o atendimento e o resumo entregue para você.
            </p>
          </div>

          <SegmentShowcase />
        </section>

        {/* 6. Como funciona em 3 passos */}
        <section id="como-funciona" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
              Rápido de colocar no ar
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Do cadastro ao primeiro atendimento em 3 passos
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map((st) => (
              <div
                key={st.step}
                className="rounded-3xl kairos-glass-card p-6 sm:p-7 flex flex-col items-center text-center space-y-4 hover:border-cyan-400/45 transition"
              >
                <span className="inline-flex h-9 px-3.5 items-center justify-center rounded-full bg-[#2bff4d] text-xs font-extrabold tracking-wider text-[#030916]">
                  PASSO {st.step}
                </span>
                <img
                  src={st.image}
                  alt={st.title}
                  className="h-44 w-44 rounded-2xl object-cover border border-slate-700/80 shadow-lg"
                />
                <h3 className="text-lg font-bold text-white">{st.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{st.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 7. Planos e preços configuráveis */}
        <section id="planos" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
              Planos transparentes
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Comece 10 dias grátis. Assine só depois de ver funcionando.
            </h2>
            <p className="text-sm sm:text-base text-slate-300">
              Sem cartão ou Pix adiantado no teste. Quando aprovar, pague mensalmente via{" "}
              <strong className="text-white">Pix Automático</strong> ou{" "}
              <strong className="text-white">Cartão de Crédito</strong>.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
            {DEFAULT_PLANS_CATALOG.map((plan) => (
              <div
                key={plan.slug}
                className={`rounded-3xl p-7 flex flex-col justify-between space-y-6 border transition ${
                  plan.highlight
                    ? "border-[#2bff4d] bg-gradient-to-b from-[#0b2349] to-[#06142c] shadow-2xl kairos-glow-green lg:-translate-y-2"
                    : "border-slate-800 kairos-glass-card"
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xl font-extrabold text-white">{plan.name}</h3>
                    {plan.badge && (
                      <span className="rounded-full bg-[#2bff4d] px-3 py-1 text-[11px] font-extrabold text-[#030916]">
                        {plan.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{plan.description}</p>
                  <div className="pt-2 pb-1 border-b border-slate-800/80">
                    <span className="text-4xl font-extrabold text-white">{plan.priceLabel}</span>
                    <span className="text-sm text-slate-400"> / mês após os 10 dias</span>
                  </div>
                  <ul className="space-y-3 pt-1 text-sm text-slate-200">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={`/cadastro?plano=${plan.slug}`}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-4 text-sm font-extrabold transition ${
                    plan.highlight
                      ? "bg-[#2bff4d] text-[#030916] hover:bg-[#5cff76]"
                      : "border border-slate-700 bg-[#040d1e] text-white hover:border-[#2bff4d]"
                  }`}
                >
                  Começar 10 dias grátis
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* 8. Perguntas frequentes */}
        <section id="faq" className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
          <div className="text-center mb-10 space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-cyan-400">
              Dúvidas comuns
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white">
              Perguntas frequentes
            </h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl kairos-glass-card p-5 open:border-[#2bff4d]/40 transition"
              >
                <summary className="cursor-pointer list-none font-bold text-white flex items-center justify-between gap-4">
                  <span>{item.q}</span>
                  <span className="h-7 w-7 rounded-full border border-slate-700 flex items-center justify-center text-[#2bff4d] text-lg leading-none group-open:rotate-45 group-open:border-[#2bff4d] transition shrink-0">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm text-slate-300 leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 9. CTA final com destaque */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="relative overflow-hidden rounded-[2rem] border border-[#2bff4d]/45 bg-gradient-to-br from-[#0b2349] via-[#06142c] to-[#030916] p-8 sm:p-12 shadow-2xl kairos-glow-green">
            <div className="relative flex flex-col md:flex-row items-center justify-between gap-8">
              <div className="flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left">
                <img
                  src="/mascot/kairos-principal.webp"
                  alt="Mascote KAIROS pronto para começar"
                  className="h-32 w-32 sm:h-40 sm:w-40 rounded-2xl object-cover border border-[#2bff4d]/50 shadow-2xl shrink-0"
                />
                <div className="space-y-2.5 max-w-xl">
                  <span className="inline-block text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
                    Teste sem risco agora mesmo
                  </span>
                  <h2 className="text-2xl sm:text-4xl font-extrabold text-white leading-tight">
                    Coloque o KAIROS para atender seu WhatsApp hoje.
                  </h2>
                  <p className="text-sm sm:text-base text-slate-300">
                    10 dias grátis, configuração em minutos conversando com o mascote e controle
                    total no seu celular.
                  </p>
                </div>
              </div>

              <Link
                href="/cadastro"
                className="shrink-0 w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2bff4d] px-8 py-4 text-base font-extrabold text-[#030916] hover:bg-[#5cff76] hover:-translate-y-0.5 transition kairos-glow-green"
              >
                Começar 10 dias grátis
                <ArrowRight className="h-5 w-5" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* 10. Rodapé institucional */}
      <footer className="border-t border-slate-800/80 bg-[#020611] py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-sm text-slate-400">
          <div className="flex items-center gap-3.5">
            <img
              src="/mascot/kairos-avatar.webp"
              alt="KAIROS"
              className="h-10 w-10 rounded-xl border border-[#2bff4d]/40 object-cover"
            />
            <div className="space-y-0.5">
              <p className="font-extrabold text-white">KAIROS Assistente</p>
              <p className="text-xs">
                KAIROS Tecnologia · Atendimento inteligente no WhatsApp para pequenas empresas.
              </p>
              <p className="text-xs text-slate-500">
                Suporte comercial e operacional: contato@kairostecnologia.cloud
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs sm:text-sm font-medium">
            <Link href="/cadastro" className="text-[#2bff4d] font-bold hover:underline">
              Começar 10 dias grátis
            </Link>
            <Link href="/entrar" className="hover:text-white transition">
              Acessar painel
            </Link>
            <a href="#ferramentas" className="hover:text-white transition">
              Ferramentas
            </a>
            <a href="#planos" className="hover:text-white transition">
              Planos
            </a>
            <a href="#simulador" className="hover:text-white transition">
              Simulador
            </a>
            <Link href="/termos" className="hover:text-white transition">
              Termos de Uso
            </Link>
            <Link href="/privacidade" className="hover:text-white transition">
              Política de Privacidade
            </Link>
          </div>
        </div>
      </footer>

      {/* Barra CTA fixa no celular para aumentar conversão */}
      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-[#030916]/95 p-3 backdrop-blur-lg sm:hidden">
        <Link
          href="/cadastro"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2bff4d] py-3 text-sm font-extrabold text-[#030916] shadow-lg"
        >
          <Sparkles className="h-4 w-4" />
          Começar 10 dias grátis
        </Link>
      </div>
    </div>
  );
}
