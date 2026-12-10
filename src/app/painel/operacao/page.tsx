"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GoogleCalendarBanner } from "@/components/GoogleCalendarBanner";
import {
  ArrowRight,
  Bell,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  FileBarChart2,
  Plus,
  Send,
  XCircle,
} from "lucide-react";

type TabId = "agenda" | "lembretes" | "tarefas" | "relatorios";

interface AppointmentRow {
  id: string;
  title: string;
  service_name: string;
  starts_at: string;
  ends_at: string;
  status: "scheduled" | "confirmed" | "completed" | "canceled" | "no_show";
  notes: string;
  contact_name: string | null;
  contact_phone: string | null;
  conversation_id: string | null;
}

interface ReminderRow {
  id: string;
  target_phone: string;
  message: string;
  send_at: string;
  status: "pending" | "sent" | "failed" | "canceled";
  attempts: number;
  last_error: string | null;
  contact_name: string | null;
}

interface TaskRow {
  id: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high";
  status: "open" | "in_progress" | "done" | "canceled";
  due_at: string | null;
  created_by: "ai" | "human";
  conversation_id: string | null;
  contact_name: string | null;
}

interface ReportRow {
  id: string;
  conversation_id: string;
  summary: string;
  customer_intent: string;
  sentiment: "positivo" | "neutro" | "negativo";
  outcome: string;
  next_action: string;
  message_count: number;
  updated_at: string;
  contact_name: string | null;
  contact_phone: string | null;
}

const APPT_STATUS_LABEL: Record<string, string> = {
  scheduled: "Agendado",
  confirmed: "Confirmado",
  completed: "Concluído",
  canceled: "Cancelado",
  no_show: "Não compareceu",
};

const OUTCOME_LABEL: Record<string, string> = {
  em_andamento: "Em andamento",
  qualificado: "Qualificado",
  agendado: "Agendado",
  venda: "Venda",
  suporte: "Suporte",
  encaminhado_humano: "Encaminhado humano",
  perdido: "Perdido",
};

export default function OperacaoPage() {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("agenda");
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Form states
  const [apptTitle, setApptTitle] = useState("");
  const [apptPhone, setApptPhone] = useState("");
  const [apptContactName, setApptContactName] = useState("");
  const [apptStart, setApptStart] = useState("");
  const [apptAutoReminder, setApptAutoReminder] = useState(true);
  const [apptReminderOffsets, setApptReminderOffsets] = useState("1 dia antes, 3 horas antes");

  const [remPhone, setRemPhone] = useState("");
  const [remMessage, setRemMessage] = useState("");
  const [remSendAt, setRemSendAt] = useState("");

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState<"low" | "medium" | "high">("medium");

  async function loadAll() {
    try {
      const res = await fetch("/api/painel/operacao");
      if (res.status === 401) {
        router.push("/entrar");
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setAppointments(data.appointments ?? []);
        setReminders(data.reminders ?? []);
        setTasks(data.tasks ?? []);
        setReports(data.reports ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function postOperation(body: Record<string, unknown>, successMsg?: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/painel/operacao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        sent?: number;
        processed?: number;
        skipped?: number;
      };
      if (!res.ok) {
        setNotice(json.message || "Não foi possível salvar a operação.");
        return false;
      }
      if (successMsg) {
        setNotice(successMsg);
      } else if (body.action === "dispatch_my_reminders") {
        setNotice(
          `Processados ${json.processed ?? 0}: ${json.sent ?? 0} enviado(s), ${json.skipped ?? 0} ignorado(s).`,
        );
      }
      await loadAll();
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!apptTitle.trim() || !apptStart) return;
    const isoStart = new Date(apptStart).toISOString();
    const ok = await postOperation(
      {
        action: "create_appointment",
        title: apptTitle.trim(),
        phone: apptPhone.trim() || undefined,
        contactName: apptContactName.trim() || undefined,
        startsAt: isoStart,
        autoReminder: apptAutoReminder,
        reminderOffsetsText: apptReminderOffsets,
      },
      "Agendamento criado com sucesso!",
    );
    if (ok) {
      setApptTitle("");
      setApptPhone("");
      setApptContactName("");
      setApptStart("");
    }
  }

  async function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!remPhone.trim() || !remMessage.trim() || !remSendAt) return;
    const ok = await postOperation(
      {
        action: "create_reminder",
        phone: remPhone.trim(),
        message: remMessage.trim(),
        sendAt: new Date(remSendAt).toISOString(),
      },
      "Lembrete programado!",
    );
    if (ok) {
      setRemPhone("");
      setRemMessage("");
      setRemSendAt("");
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const ok = await postOperation(
      {
        action: "create_task",
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        priority: taskPriority,
      },
      "Tarefa criada!",
    );
    if (ok) {
      setTaskTitle("");
      setTaskDesc("");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-white">Agenda, Lembretes, Tarefas e Relatórios</h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Tudo o que o KAIROS agenda, lembra, executa e resume automaticamente a partir do WhatsApp.
        </p>
      </div>

      <GoogleCalendarBanner from="operacao" />

      {/* Abas */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "agenda", label: `Agenda (${appointments.length})`, icon: CalendarCheck2 },
            { id: "lembretes", label: `Lembretes (${reminders.length})`, icon: Bell },
            { id: "tarefas", label: `Tarefas (${tasks.length})`, icon: ClipboardList },
            { id: "relatorios", label: `Relatórios (${reports.length})`, icon: FileBarChart2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setNotice(null);
              }}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition cursor-pointer border ${
                active
                  ? "bg-[#2bff4d] text-[#040d1e] border-[#2bff4d]"
                  : "bg-[#081833] text-slate-300 border-slate-800 hover:border-slate-600"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-8 text-center text-sm text-slate-300">
          Carregando operações...
        </div>
      ) : tab === "agenda" ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateAppointment}
            className="rounded-3xl border border-slate-800 bg-[#081833] p-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Serviço / Título
              </label>
              <input
                type="text"
                required
                value={apptTitle}
                onChange={(e) => setApptTitle(e.target.value)}
                placeholder="Ex: Avaliação odontológica"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                WhatsApp (opcional)
              </label>
              <input
                type="text"
                value={apptPhone}
                onChange={(e) => setApptPhone(e.target.value)}
                placeholder="15991710080"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Cliente (opcional)
              </label>
              <input
                type="text"
                value={apptContactName}
                onChange={(e) => setApptContactName(e.target.value)}
                placeholder="Nome do cliente"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Data e hora
              </label>
              <input
                type="datetime-local"
                required
                value={apptStart}
                onChange={(e) => setApptStart(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 sm:col-span-2 lg:col-span-3">
              <input
                type="checkbox"
                checked={apptAutoReminder}
                onChange={(e) => setApptAutoReminder(e.target.checked)}
                className="accent-[#2bff4d]"
              />
              Criar lembrete automático pelo WhatsApp (quando houver telefone)
            </label>
            {apptAutoReminder && (
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Antecedências dos lembretes
                </label>
                <input
                  type="text"
                  value={apptReminderOffsets}
                  onChange={(e) => setApptReminderOffsets(e.target.value)}
                  placeholder="Ex.: 1 dia antes, 3 horas antes"
                  className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Separe por vírgula. Ex.: &quot;1 dia antes, 3 horas antes&quot; cria 2 lembretes.
                  Aceita também &quot;30 minutos antes&quot;, &quot;1 hora antes&quot;, &quot;2 dias antes&quot;.
                </p>
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-2.5 text-xs font-extrabold text-[#040d1e] cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Novo agendamento
            </button>
          </form>

          <div className="rounded-3xl border border-slate-800 bg-[#081833] p-5 space-y-3">
            {appointments.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                Nenhum agendamento registrado ainda. Quando um cliente marcar pelo WhatsApp ou você
                adicionar acima, aparecerá aqui.
              </p>
            ) : (
              appointments.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#040d1e]/70 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-white">{a.title}</span>
                      <span className="rounded-full bg-[#2bff4d]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#2bff4d]">
                        {APPT_STATUS_LABEL[a.status] ?? a.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      {new Date(a.starts_at).toLocaleString("pt-BR")}
                      {a.contact_name || a.contact_phone
                        ? ` · ${a.contact_name || a.contact_phone}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {a.status === "scheduled" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postOperation({
                            action: "update_appointment_status",
                            appointmentId: a.id,
                            status: "confirmed",
                          })
                        }
                        className="rounded-xl border border-[#2bff4d]/40 px-3 py-1.5 text-[11px] font-bold text-[#2bff4d] cursor-pointer"
                      >
                        Confirmar
                      </button>
                    )}
                    {(a.status === "scheduled" || a.status === "confirmed") && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void postOperation({
                              action: "update_appointment_status",
                              appointmentId: a.id,
                              status: "completed",
                            })
                          }
                          className="rounded-xl border border-cyan-500/40 px-3 py-1.5 text-[11px] font-bold text-cyan-300 cursor-pointer"
                        >
                          Concluir
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void postOperation({
                              action: "update_appointment_status",
                              appointmentId: a.id,
                              status: "canceled",
                            })
                          }
                          className="rounded-xl border border-rose-500/40 px-3 py-1.5 text-[11px] font-bold text-rose-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : tab === "lembretes" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2bff4d]/40 bg-[#2bff4d]/10 px-3 py-1 text-[11px] font-semibold text-[#2bff4d]">
              <Bell className="h-3.5 w-3.5" />
              Envio automático ativo (verifica a cada 1 min)
            </span>

            <button
              type="button"
              disabled={busy}
              onClick={() => void postOperation({ action: "dispatch_my_reminders" })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2bff4d]/50 bg-[#2bff4d]/10 px-4 py-2 text-xs font-bold text-[#2bff4d] cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Disparar lembretes pendentes agora
            </button>
          </div>

          <form
            onSubmit={handleCreateReminder}
            className="rounded-3xl border border-slate-800 bg-[#081833] p-5 grid gap-3 sm:grid-cols-4 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                WhatsApp
              </label>
              <input
                type="text"
                required
                value={remPhone}
                onChange={(e) => setRemPhone(e.target.value)}
                placeholder="15991710080"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Enviar em
              </label>
              <input
                type="datetime-local"
                required
                value={remSendAt}
                onChange={(e) => setRemSendAt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Mensagem do lembrete
              </label>
              <input
                type="text"
                required
                value={remMessage}
                onChange={(e) => setRemMessage(e.target.value)}
                placeholder="Olá! Lembrando do nosso horário..."
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-2 text-xs font-extrabold text-[#040d1e] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Programar lembrete
            </button>
          </form>

          <div className="rounded-3xl border border-slate-800 bg-[#081833] p-5 space-y-3">
            {reminders.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                Nenhum lembrete programado ainda.
              </p>
            ) : (
              reminders.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#040d1e]/70 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-white">
                        {r.contact_name || r.target_phone}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          r.status === "sent"
                            ? "bg-[#2bff4d]/15 text-[#2bff4d]"
                            : r.status === "failed"
                              ? "bg-rose-500/20 text-rose-300"
                              : r.status === "canceled"
                                ? "bg-slate-700 text-slate-300"
                                : "bg-amber-400/20 text-amber-300"
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{r.message}</p>
                    <p className="text-[11px] text-slate-400">
                      Programado: {new Date(r.send_at).toLocaleString("pt-BR")}
                      {r.last_error ? ` · Erro: ${r.last_error}` : ""}
                    </p>
                  </div>
                  {r.status === "pending" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void postOperation({ action: "cancel_reminder", reminderId: r.id })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 px-3 py-1.5 text-[11px] font-bold text-rose-300 cursor-pointer self-start"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancelar
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : tab === "tarefas" ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTask}
            className="rounded-3xl border border-slate-800 bg-[#081833] p-5 grid gap-3 sm:grid-cols-4 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Título da tarefa
              </label>
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Ex: Enviar orçamento PDF"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Detalhes (opcional)
              </label>
              <input
                type="text"
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Contexto para sua equipe"
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Prioridade
              </label>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as "low" | "medium" | "high")}
                className="w-full rounded-xl border border-slate-700 bg-[#040d1e] px-3 py-2 text-xs text-white"
              >
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2bff4d] px-4 py-2 text-xs font-extrabold text-[#040d1e] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Criar tarefa
            </button>
          </form>

          <div className="rounded-3xl border border-slate-800 bg-[#081833] p-5 space-y-3">
            {tasks.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                Nenhuma tarefa criada ainda. Quando o KAIROS precisar de ação humana ou você criar
                uma pendência, ela aparece aqui.
              </p>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#040d1e]/70 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-bold text-sm ${
                          t.status === "done" ? "line-through text-slate-500" : "text-white"
                        }`}
                      >
                        {t.title}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          t.priority === "high"
                            ? "bg-rose-500/20 text-rose-300"
                            : t.priority === "medium"
                              ? "bg-amber-400/20 text-amber-300"
                              : "bg-slate-700 text-slate-300"
                        }`}
                      >
                        {t.priority === "high" ? "Alta" : t.priority === "medium" ? "Média" : "Baixa"}
                      </span>
                      <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                        {t.created_by === "ai" ? "KAIROS IA" : "Manual"}
                      </span>
                    </div>
                    {t.description && <p className="text-xs text-slate-300">{t.description}</p>}
                  </div>

                  <div className="flex items-center gap-2">
                    {t.conversation_id && (
                      <Link
                        href={`/painel/conversas?id=${t.conversation_id}`}
                        className="rounded-xl border border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-cyan-400"
                      >
                        Ver chat
                      </Link>
                    )}
                    {t.status !== "done" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postOperation({
                            action: "update_task_status",
                            taskId: t.id,
                            status: "done",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-[#2bff4d] px-3 py-1.5 text-[11px] font-extrabold text-[#040d1e] cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Concluir
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-slate-800 bg-[#081833] p-5 space-y-3">
          {reports.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">
              Nenhum relatório por conversa ainda. Eles são gerados automaticamente conforme seus
              clientes conversam no WhatsApp.
            </p>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-2xl border border-slate-800 bg-[#040d1e]/70 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-white">
                      {rep.contact_name || rep.contact_phone || "Cliente"}
                    </span>
                    <span className="rounded-full bg-[#2bff4d]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#2bff4d]">
                      {OUTCOME_LABEL[rep.outcome] ?? rep.outcome}
                    </span>
                    <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                      Sentimento: {rep.sentiment}
                    </span>
                  </div>
                  <Link
                    href={`/painel/conversas?id=${rep.conversation_id}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#2bff4d] hover:underline"
                  >
                    Abrir conversa <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                <p className="text-xs text-slate-200">{rep.summary}</p>
                <div className="flex flex-wrap gap-4 text-[11px] text-slate-400">
                  <span>
                    <strong className="text-slate-300">Intenção:</strong> {rep.customer_intent}
                  </span>
                  {rep.next_action && (
                    <span>
                      <strong className="text-slate-300">Próximo passo:</strong> {rep.next_action}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
