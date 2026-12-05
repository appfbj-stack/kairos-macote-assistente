import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Termos de Uso — KAIROS Assistente",
  description:
    "Termos de Uso e condições comerciais da plataforma KAIROS Assistente para atendimento inteligente no WhatsApp.",
};

export default function TermosPage() {
  return (
    <div className="min-h-screen bg-[#030916] text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#051026]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/mascot/kairos-avatar.webp"
              alt="KAIROS Assistente"
              className="h-9 w-9 rounded-xl border border-[#2bff4d]/50 object-cover"
            />
            <span className="text-sm font-extrabold text-white">
              KAIROS <span className="text-[#2bff4d]">Assistente</span>
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao início
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-6 sm:p-10 space-y-8">
          <div className="space-y-2 border-b border-slate-800 pb-6">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2bff4d]">
              <ShieldCheck className="h-4 w-4" />
              Documento Legal
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Termos de Uso — KAIROS Assistente
            </h1>
            <p className="text-xs text-slate-400">
              Última atualização: 04 de dezembro de 2026 · Responsável: KAIROS Tecnologia (
              contato@kairostecnologia.cloud)
            </p>
          </div>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">1. Objeto e funcionamento do serviço</h2>
            <p>
              O <strong>KAIROS Assistente</strong> é uma plataforma SaaS operada pela{" "}
              <strong>KAIROS Tecnologia</strong> para automação de atendimento via WhatsApp com
              Inteligência Artificial, incluindo configuração conversacional por texto e voz no painel,
              qualificação de clientes, memória comercial por contato, agenda de horários, lembretes
              automáticos, tarefas operacionais e relatórios por conversa.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">2. Cadastro e responsabilidade pela conta</h2>
            <p>
              Para utilizar a plataforma, o contratante deve fornecer nome completo, nome da empresa,
              e-mail válido e senha pessoal. O acesso é estritamente isolado por empresa (tenant),
              sendo o usuário titular integralmente responsável pela guarda de suas credenciais e pelas
              informações comerciais cadastradas no assistente.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">3. Teste gratuito de 10 dias</h2>
            <p>
              Novas contas recebem acesso gratuito por <strong>10 (dez) dias corridos</strong> sem
              exigência de cartão de crédito ou Pix antecipado. Encerrado o período gratuito sem
              assinatura ativa, o atendimento automático de IA e a conexão de WhatsApp são
              automaticamente bloqueados, mantendo seus contatos, conversas e configurações salvos
              para reativação imediata mediante contratação de um plano na aba{" "}
              <strong>Conta e Plano</strong>.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">4. Planos, cobrança recorrente e cancelamento</h2>
            <p>
              As assinaturas mensais (Básico, Essencial, Profissional e Escala) são processadas via{" "}
              <strong>Cakto</strong> por Cartão de Crédito ou Pix, com renovação mensal e limites de
              mensagens, tokens e conexões conforme o plano contratado. Em caso de inadimplência,
              pausa, cancelamento ou reembolso notificado pela processadora, o acesso operacional é
              suspenso automaticamente até regularização. O cancelamento pode ser solicitado a qualquer
              momento antes da próxima renovação diretamente junto à Cakto ou pelo suporte.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">5. Uso adequado do WhatsApp e anti-spam</h2>
            <p>
              O contratante declara utilizar um número de WhatsApp próprio e legítimo, comprometendo-se
              a respeitar os Termos de Serviço do WhatsApp e a legislação brasileira (incluindo a LGPD).
              É expressamente proibido utilizar a plataforma para envio de spam em massa, mensagens não
              solicitadas, fraudes, conteúdo ilícito ou assédio. A KAIROS Tecnologia não se
              responsabiliza por eventuais restrições ou banimentos aplicados pelo WhatsApp decorrentes
              do uso inadequado pelo contratante.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">6. Uso de Inteligência Artificial e supervisão humana</h2>
            <p>
              As respostas automáticas e os agendamentos são gerados por modelos de Inteligência
              Artificial com base nas regras fornecidas pelo contratante. Embora a plataforma conte com
              mecanismos de proteção, pausa automática ao responder pelo celular e modo de atendimento
              manual, o contratante reconhece que a IA pode ocasionalmente interpretar solicitações de
              forma imprecisa e compromete-se a revisar informações críticas, preços e agendamentos.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">7. Propriedade intelectual, disponibilidade e foro</h2>
            <p>
              Todo o software, marca, interface e identidade visual do KAIROS Assistente pertencem à
              KAIROS Tecnologia. Envidamos os melhores esforços para manter alta disponibilidade do
              serviço, podendo realizar manutenções programadas quando necessário. Fica eleito o foro
              da comarca do domicílio da sede da contratada no Brasil, nos termos da legislação vigente.
            </p>
          </section>

          <div className="border-t border-slate-800 pt-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
            <span>Dúvidas: contato@kairostecnologia.cloud</span>
            <Link href="/privacidade" className="font-bold text-[#2bff4d] hover:underline">
              Ler Política de Privacidade (LGPD) →
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
