import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

export const metadata: Metadata = {
  title: "Política de Privacidade (LGPD) — KAIROS Assistente",
  description:
    "Política de Privacidade e tratamento de dados pessoais em conformidade com a LGPD (Lei nº 13.709/2018).",
};

export default function PrivacidadePage() {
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
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-400">
              <Lock className="h-4 w-4" />
              Conformidade LGPD · Lei nº 13.709/2018
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Política de Privacidade — KAIROS Assistente
            </h1>
            <p className="text-xs text-slate-400">
              Última atualização: 04 de dezembro de 2026 · Encarregado (DPO): contato@kairostecnologia.cloud
            </p>
          </div>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">1. Papéis no tratamento de dados</h2>
            <p>
              A <strong>KAIROS Tecnologia</strong> atua como <strong>Controladora</strong> dos dados
              cadastrais dos usuários e empresas assinantes do KAIROS Assistente. Quanto às mensagens,
              telefones e agendamentos de clientes finais atendidos via WhatsApp pela empresa usuária, a
              empresa assinante é a <strong>Controladora</strong> e a KAIROS Tecnologia atua como{" "}
              <strong>Operadora</strong>, processando os dados estritamente para executar o atendimento
              contratado.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">2. Quais dados coletamos</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Dados cadastrais da conta:</strong> nome completo, nome da empresa, e-mail e
                senha armazenada com hash criptográfico irreversível.
              </li>
              <li>
                <strong>Dados de cobrança:</strong> identificadores de assinatura, plano e status
                processados pela <strong>Cakto</strong>. Não armazenamos números completos de cartão
                de crédito nem códigos CVV em nossos servidores.
              </li>
              <li>
                <strong>Dados operacionais do WhatsApp:</strong> sessão conectada, contatos, histórico
                de conversas, notas de voz transcritas, memórias comerciais, agendamentos, lembretes,
                tarefas e relatórios por atendimento.
              </li>
              <li>
                <strong>Cookies e registros técnicos:</strong> cookie de sessão essencial{" "}
                <code className="text-xs text-cyan-300">HttpOnly</code> para manter o usuário
                autenticado no painel, além de logs de segurança e proteção contra abuso.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">3. Finalidades e bases legais</h2>
            <p>
              Tratamos os dados pessoais para execução do contrato de prestação de serviços (art. 7º,
              V da LGPD), cumprimento de obrigações legais e fiscais (art. 7º, II), proteção ao
              crédito e prevenção a fraudes (art. 7º, X e IX) e mediante consentimento quando aplicável
              (art. 7º, I).
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">4. Compartilhamento com suboperadores</h2>
            <p>
              A KAIROS Tecnologia <strong>nunca vende nem comercializa dados pessoais</strong>. Os dados
              podem trafegar apenas por suboperadores técnicos essenciais à operação: infraestrutura em
              nuvem, processadora de pagamentos (Cakto) e provedores de Inteligência Artificial e áudio
              (MiniMax, OpenRouter, OpenAI ou Google Gemini, conforme configuração) exclusivamente para
              gerar respostas e transcrições solicitadas pelo atendimento.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">5. Isolamento, segurança e retenção</h2>
            <p>
              Cada empresa opera em ambiente lógico isolado por <code className="text-xs text-cyan-300">tenant_id</code>,
              com tráfego criptografado via HTTPS/TLS, validação de assinaturas HMAC em webhooks e
              autenticação por sessão assinada. Os dados são mantidos enquanto a conta estiver ativa ou
              pelo prazo necessário ao cumprimento de obrigações legais, podendo o titular solicitar a
              exclusão da conta a qualquer momento.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <h2 className="text-lg font-bold text-white">6. Direitos do titular (art. 18 da LGPD)</h2>
            <p>
              Você pode solicitar confirmação de tratamento, acesso, correção de dados incompletos ou
              desatualizados, portabilidade, eliminação de dados desnecessários ou revogação de
              consentimento pelo e-mail oficial do Encarregado (DPO):{" "}
              <strong>contato@kairostecnologia.cloud</strong>.
            </p>
          </section>

          <div className="border-t border-slate-800 pt-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
            <span>Encarregado (DPO): contato@kairostecnologia.cloud</span>
            <Link href="/termos" className="font-bold text-[#2bff4d] hover:underline">
              Ler Termos de Uso →
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
