import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  MessageSquareText,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
  Zap,
} from "lucide-react";
import { DEFAULT_PLANS_CATALOG } from "@/lib/plans-catalog";
import { SimulatorWidget } from "@/components/landing/SimulatorWidget";

const BENEFITS = [
  {
    icon: Clock,
    title: "Resposta em segundos, 24h por dia",
    description:
      "Seu cliente não fica esperando no vácuo fora do horário comercial ou no meio da correria do dia.",
  },
  {
    icon: Sparkles,
    title: "Sem CRM complicado para aprender",
    description:
      "Esqueça dezenas de menus e telas difíceis. Você configura quase tudo apenas conversando com o KAIROS.",
  },
  {
    icon: UserCheck,
    title: "Filtra e encaminha oportunidades reais",
    description:
      "O assistente tira dúvidas frequentes, coleta o que o cliente precisa e passa pronto para você fechar.",
  },
  {
    icon: Smartphone,
    title: "Feito para acompanhar pelo celular",
    description:
      "Painel leve e direto no navegador com apenas 4 telas essenciais: Início, Conversas, Contatos e Meu Assistente.",
  },
  {
    icon: MessageSquareText,
    title: "Você assume a conversa com 1 toque",
    description:
      "Quer falar pessoalmente com um cliente? Assuma manualmente quando quiser e devolva ao KAIROS depois.",
  },
  {
    icon: ShieldCheck,
    title: "10 dias grátis sem cartão antecipado",
    description:
      "Teste no seu próprio WhatsApp com calma. Você só assina se gostar do atendimento funcionando.",
  },
];

const SEGMENT_EXAMPLES = [
  {
    segment: "Clínicas e Consultórios",
    question: "“Tem horário essa semana e aceita convênio?”",
    answer:
      "Informa especialidades, horários de atendimento, valores particulares ou convênios e já encaminha o paciente pronto para confirmação.",
  },
  {
    segment: "Estética e Beleza",
    question: "“Quanto custa limpeza de pele ou pacote de depilação?”",
    answer:
      "Apresenta os procedimentos, tira dúvidas de preparo, oferece avaliação e envia os interessados direto para sua agenda.",
  },
  {
    segment: "Oficinas e Auto Centers",
    question: "“Quanto fica a revisão e troca de óleo do meu carro?”",
    answer:
      "Pede modelo, ano e serviço desejado antes de passar para o mecânico ou consultor, economizando tempo no balcão.",
  },
  {
    segment: "Serviços e Escritórios",
    question: "“Como funciona o orçamento e qual o prazo?”",
    answer:
      "Explica como a empresa trabalha, coleta escopo inicial e cidade do cliente e encaminha apenas demandas qualificadas.",
  },
  {
    segment: "Comércio Local",
    question: "“Vocês entregam no meu bairro e aceitam Pix?”",
    answer:
      "Responde regras de entrega, formas de pagamento, endereço da loja e envia links de catálogo automaticamente.",
  },
];

const STEPS = [
  {
    step: "1",
    title: "Crie sua conta grátis",
    description:
      "Leva menos de 1 minuto. Sem pedir cartão de crédito ou Pix antecipado para liberar os 10 dias de teste.",
    image: "/mascot/kairos-boas-vindas.webp",
  },
  {
    step: "2",
    title: "Converse com o KAIROS",
    description:
      "Ele faz 5 perguntas simples sobre sua empresa, serviços, horários e quando encaminhar para você.",
    image: "/mascot/kairos-configurando.webp",
  },
  {
    step: "3",
    title: "Conecte o WhatsApp pelo QR Code",
    description:
      "Aponte a câmera no painel e pronto: seus clientes já começam a receber primeiros atendimentos organizados.",
    image: "/mascot/kairos-comemorando.webp",
  },
];

const FAQS = [
  {
    q: "Preciso entender de tecnologia ou configurar fluxos complexos?",
    a: "Não. Assim que você cria sua conta, o próprio KAIROS inicia uma conversa simples fazendo 5 perguntas sobre seu negócio e transforma suas respostas em atendimento pronto.",
  },
  {
    q: "Os 10 dias grátis exigem cartão de crédito ou Pix?",
    a: "Não. Você testa por 10 dias completos sem cadastrar meio de pagamento. Ao final do teste, se decidir continuar, ativa sua assinatura mensal via Pix Automático ou Cartão pela Cakto.",
  },
  {
    q: "Posso assumir o WhatsApp manualmente quando quiser?",
    a: "Sim. Na aba Conversas você acompanha tudo em tempo real, pode clicar em Assumir atendimento para conversar direto com o cliente e depois devolver para a inteligência artificial.",
  },
  {
    q: "O KAIROS substitui minha equipe ou meu atendimento pessoal?",
    a: "Ele cuida dos primeiros atendimentos, responde dúvidas repetitivas e coleta as informações iniciais para que você e sua equipe foquem no fechamento e no serviço.",
  },
  {
    q: "Posso cancelar a assinatura quando quiser?",
    a: "Sim, o plano é mensal e sem fidelidade. Você acompanha tudo na área Conta e Plano dentro do próprio painel.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#040d1e] text-slate-100 kairos-grid-bg">
      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#040d1e]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/mascot/kairos-avatar.webp"
              alt="KAIROS Assistente"
              className="h-10 w-10 rounded-xl object-cover border border-[#2bff4d]/50"
            />
            <div>
              <span className="block text-base font-extrabold tracking-tight text-white">
                KAIROS <span className="text-[#2bff4d]">Assistente</span>
              </span>
              <span className="hidden sm:block text-[11px] text-slate-400">
                Atendimento inteligente no WhatsApp
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
            <a href="#como-funciona" className="hover:text-white transition">
              Como funciona
            </a>
            <a href="#simulador" className="hover:text-white transition">
              Simulador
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
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition"
            >
              Entrar
            </Link>
            <Link
              href="/cadastro"
              className="rounded-xl bg-[#2bff4d] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-[#040d1e] hover:bg-[#5cff76] transition shadow-lg"
            >
              10 dias grátis
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Hero principal com o mascote */}
        <section className="mx-auto max-w-6xl px-4 pt-10 pb-16 sm:px-6 lg:pt-16 lg:pb-24">
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#2bff4d]/35 bg-[#2bff4d]/10 px-3.5 py-1.5 text-xs font-semibold text-[#2bff4d]">
                <Zap className="h-3.5 w-3.5" />
                Você cuida da sua empresa. O KAIROS cuida dos primeiros atendimentos.
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12]">
                Seu WhatsApp atendendo seus clientes de forma{" "}
                <span className="text-[#2bff4d]">inteligente.</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                Receba contatos, responda dúvidas e encaminhe oportunidades enquanto você cuida do
                seu negócio. Tudo configurado conversando com o próprio KAIROS, sem sistemas
                complicados.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <Link
                  href="/cadastro"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2bff4d] px-6 py-4 text-base font-extrabold text-[#040d1e] hover:bg-[#5cff76] transition kairos-glow-green"
                >
                  Começar 10 dias grátis
                  <ArrowRight className="h-5 w-5" />
                </Link>
                <a
                  href="#simulador"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-[#081833]/80 px-6 py-4 text-base font-semibold text-white hover:border-cyan-400/60 transition"
                >
                  Testar simulador ao vivo
                </a>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#2bff4d]" /> Sem cartão no teste
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#2bff4d]" /> QR Code direto no painel
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#2bff4d]" /> Assuma manual quando quiser
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative overflow-hidden rounded-3xl border border-cyan-400/25 bg-[#081833] shadow-2xl kairos-glow-cyan">
                <img
                  src="/mascot/kairos-landing.webp"
                  alt="Mascote KAIROS Assistente em ambiente tecnológico"
                  className="w-full h-auto object-cover"
                />
                <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 rounded-2xl border border-slate-700/80 bg-[#040d1e]/90 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src="/mascot/kairos-avatar.webp"
                      alt="KAIROS"
                      className="h-10 w-10 rounded-xl object-cover border border-[#2bff4d]/50"
                    />
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-white">
                        “Olá! Eu sou o KAIROS.”
                      </p>
                      <p className="text-[11px] text-slate-300">
                        Me conte sobre sua empresa e eu preparo seu atendimento.
                      </p>
                    </div>
                  </div>
                  <span className="hidden sm:inline-flex rounded-full bg-[#2bff4d]/15 border border-[#2bff4d]/40 px-2.5 py-1 text-[11px] font-semibold text-[#2bff4d]">
                    Pronto em minutos
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Apresentação do produto */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-12 items-center rounded-3xl border border-slate-800 bg-[#081833]/70 p-6 sm:p-10">
            <div className="lg:col-span-4 flex justify-center">
              <img
                src="/mascot/kairos-explicando.webp"
                alt="Mascote KAIROS explicando o funcionamento simples"
                className="w-60 sm:w-72 rounded-2xl border border-[#2bff4d]/25 shadow-xl"
              />
            </div>
            <div className="lg:col-span-8 space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
                Feito para quem toca a empresa na prática
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold text-white leading-tight">
                Você não precisa virar especialista em CRM para atender bem no WhatsApp.
              </h2>
              <p className="text-slate-300 leading-relaxed">
                O pequeno empresário já tem cliente, entrega, equipe e financeiro para resolver. O
                KAIROS Assistente nasce enxuto: em vez de dezenas de menus, você conversa com o
                próprio mascote KAIROS para definir serviços, horários, dúvidas frequentes e regras
                de encaminhamento.
              </p>
              <div className="grid sm:grid-cols-2 gap-3 pt-2 text-sm">
                <div className="rounded-xl border border-slate-800 bg-[#040d1e]/80 p-3.5">
                  <span className="font-bold text-white block">Seu WhatsApp organizado</span>
                  <span className="text-slate-400 text-xs">
                    Veja quem chamou, qual o interesse e retome qualquer conversa em 1 toque.
                  </span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#040d1e]/80 p-3.5">
                  <span className="font-bold text-white block">Controle total da sua regra</span>
                  <span className="text-slate-400 text-xs">
                    Altere preços, horários ou avisos falando com o KAIROS a qualquer hora.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Benefícios para pequenos negócios */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
              Benefícios reais no dia a dia
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold text-white">
              Menos mensagem acumulada, mais oportunidade encaminhada
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-800 bg-[#081833]/75 p-6 space-y-3 hover:border-[#2bff4d]/40 transition"
                >
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#2bff4d]/15 text-[#2bff4d]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-bold text-white">{item.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Simulador interativo de atendimento */}
        <section id="simulador" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <SimulatorWidget />
        </section>

        {/* 5. Exemplos de atendimento para diferentes segmentos */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
              Adaptável ao seu negócio
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold text-white">
              Exemplos de como o KAIROS atua em cada segmento
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {SEGMENT_EXAMPLES.map((ex) => (
              <div
                key={ex.segment}
                className="rounded-2xl border border-slate-800 bg-[#081833]/70 p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <span className="inline-block rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-bold text-cyan-300">
                    {ex.segment}
                  </span>
                  <p className="text-sm font-semibold text-white italic">{ex.question}</p>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{ex.answer}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 6. Como funciona */}
        <section id="como-funciona" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
              Simples do começo ao fim
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold text-white">
              Coloque para funcionar em 3 passos
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map((st) => (
              <div
                key={st.step}
                className="rounded-3xl border border-slate-800 bg-[#081833]/80 p-6 flex flex-col items-center text-center space-y-4"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#2bff4d] text-sm font-extrabold text-[#040d1e]">
                  {st.step}
                </span>
                <img
                  src={st.image}
                  alt={st.title}
                  className="h-44 w-44 rounded-2xl object-cover border border-slate-700/80"
                />
                <h3 className="text-lg font-bold text-white">{st.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{st.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 7. Planos e preços configuráveis */}
        <section id="planos" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#2bff4d]">
              Planos claros e sem surpresas
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold text-white">
              Comece com 10 dias grátis. Assine só depois de testar.
            </h2>
            <p className="text-sm text-slate-300">
              Após o período gratuito, pague mensalmente via Pix Automático ou Cartão de Crédito.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {DEFAULT_PLANS_CATALOG.map((plan) => (
              <div
                key={plan.slug}
                className={`rounded-3xl p-7 flex flex-col justify-between space-y-6 border ${
                  plan.highlight
                    ? "border-[#2bff4d] bg-[#0b1f40] shadow-2xl kairos-glow-green"
                    : "border-slate-800 bg-[#081833]/80"
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-white">{plan.name}</h3>
                    {plan.badge && (
                      <span className="rounded-full bg-[#2bff4d] px-3 py-1 text-[11px] font-extrabold text-[#040d1e]">
                        {plan.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-300">{plan.description}</p>
                  <div className="pt-2">
                    <span className="text-4xl font-extrabold text-white">{plan.priceLabel}</span>
                    <span className="text-sm text-slate-400"> / mês</span>
                  </div>
                  <ul className="space-y-2.5 pt-2 text-sm text-slate-200">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-[#2bff4d] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={`/cadastro?plano=${plan.slug}`}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-extrabold transition ${
                    plan.highlight
                      ? "bg-[#2bff4d] text-[#040d1e] hover:bg-[#5cff76]"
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
            <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
              Perguntas frequentes
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white">Tire suas dúvidas</h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-slate-800 bg-[#081833]/80 p-5"
              >
                <summary className="cursor-pointer list-none font-bold text-white flex items-center justify-between gap-4">
                  <span>{item.q}</span>
                  <span className="text-[#2bff4d] text-xl leading-none group-open:rotate-45 transition">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm text-slate-300 leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 9. Botão de contratação / CTA final */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="rounded-3xl border border-[#2bff4d]/40 bg-gradient-to-br from-[#0a1f42] via-[#071631] to-[#040d1e] p-8 sm:p-12 flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left">
              <img
                src="/mascot/kairos-principal.webp"
                alt="Mascote KAIROS convidando para começar"
                className="h-28 w-28 sm:h-36 sm:w-36 rounded-2xl object-cover border border-[#2bff4d]/40 shadow-xl"
              />
              <div className="space-y-2 max-w-xl">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                  Pronto para ter o KAIROS cuidando dos seus primeiros atendimentos?
                </h2>
                <p className="text-sm sm:text-base text-slate-300">
                  Cadastre sua empresa agora e teste gratuitamente por 10 dias no seu WhatsApp.
                </p>
              </div>
            </div>

            <Link
              href="/cadastro"
              className="shrink-0 inline-flex items-center gap-2 rounded-2xl bg-[#2bff4d] px-7 py-4 text-base font-extrabold text-[#040d1e] hover:bg-[#5cff76] transition kairos-glow-green"
            >
              Começar 10 dias grátis
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </section>
      </main>

      {/* 10. Rodapé com informações da empresa */}
      <footer className="border-t border-slate-800/80 bg-[#030916] py-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-sm text-slate-400">
          <div className="space-y-1">
            <p className="font-bold text-white">KAIROS Assistente</p>
            <p className="text-xs">
              KAIROS Tecnologia · Plataforma independente de atendimento inteligente no WhatsApp.
            </p>
            <p className="text-xs text-slate-500">
              Suporte comercial e operacional: contato@kairostecnologia.cloud
            </p>
          </div>

          <div className="flex flex-wrap gap-5 text-xs sm:text-sm">
            <Link href="/cadastro" className="text-[#2bff4d] font-semibold hover:underline">
              Começar 10 dias grátis
            </Link>
            <Link href="/entrar" className="hover:text-white transition">
              Acessar painel
            </Link>
            <a href="#planos" className="hover:text-white transition">
              Planos
            </a>
            <a href="#simulador" className="hover:text-white transition">
              Simulador
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
