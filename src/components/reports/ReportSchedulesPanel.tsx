import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Download, Eye, Play, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  advancedApi,
  type ReportDeliveryRow,
  type ReportPreview,
  type ReportRunRow,
  type ReportScheduleRow,
  type ReportsAutoMeta,
} from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatDateBR } from "@/utils/validators";

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  sent: "Enviado",
  partial: "Parcial",
  failed: "Falhou",
};

const STATUS_COLOR: Record<string, string> = {
  pending: "var(--ink-3)",
  sent: "var(--good)",
  partial: "var(--warn)",
  failed: "var(--bad)",
};

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

export const ReportSchedulesPanel: React.FC = () => {
  const { notify } = useApp();
  const [meta, setMeta] = useState<ReportsAutoMeta | null>(null);
  const [schedules, setSchedules] = useState<ReportScheduleRow[]>([]);
  const [runs, setRuns] = useState<ReportRunRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [deliveries, setDeliveries] = useState<{ runId: string; rows: ReportDeliveryRow[] } | null>(null);

  const [name, setName] = useState("");
  const [kind, setKind] = useState("daily_summary");
  const [frequency, setFrequency] = useState<"daily" | "weekly" | "monthly">("daily");
  const [weekday, setWeekday] = useState(1);
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [sendTime, setSendTime] = useState("08:00");
  const [periodMode, setPeriodMode] = useState("auto");
  const [format, setFormat] = useState<"pdf" | "csv" | "xlsx">("pdf");
  const [recipientsText, setRecipientsText] = useState("");
  const [indicators, setIndicators] = useState<string[]>(["balance", "receipts", "expenses", "result", "delinquency"]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [m, s, r] = await Promise.all([
        advancedApi.reportsAuto.meta(),
        advancedApi.reportsAuto.schedules(),
        advancedApi.reportsAuto.runs(),
      ]);
      setMeta(m);
      setSchedules(s);
      setRuns(r);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar relatórios automáticos.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setKind("daily_summary");
    setFrequency("daily");
    setWeekday(1);
    setDayOfMonth(1);
    setSendTime("08:00");
    setPeriodMode("auto");
    setFormat("pdf");
    setRecipientsText("");
    setIndicators(["balance", "receipts", "expenses", "result", "delinquency"]);
  }

  function editSchedule(s: ReportScheduleRow) {
    setEditingId(s.id);
    setName(s.name);
    setKind(s.report_kind);
    setFrequency(s.frequency);
    setWeekday(s.weekday);
    setDayOfMonth(s.day_of_month);
    setSendTime(s.send_time);
    setPeriodMode(s.period_mode);
    setFormat(s.format);
    setRecipientsText((s.recipients ?? []).map((r) => r.email).join(", "));
    setIndicators(s.indicators ?? []);
    setShowForm(true);
  }

  async function saveSchedule() {
    setBusy(true);
    try {
      const recipients = recipientsText
        .split(/[,;\n]/)
        .map((e) => e.trim())
        .filter(Boolean)
        .map((email) => ({ email }));
      await advancedApi.reportsAuto.saveSchedule(
        {
          name,
          report_kind: kind,
          frequency,
          weekday,
          day_of_month: dayOfMonth,
          send_time: sendTime,
          period_mode: periodMode,
          format,
          recipients,
          indicators,
          enabled: true,
        },
        editingId ?? undefined,
      );
      notify("Agendamento salvo.", "good");
      setShowForm(false);
      resetForm();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar agendamento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function runNow(id: string) {
    setBusy(true);
    try {
      const res = await advancedApi.reportsAuto.runNow(id);
      notify(`Relatório executado: ${res.sent} enviado(s), ${res.failed} falha(s).`, res.failed > 0 ? "warn" : "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao executar relatório.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(s: ReportScheduleRow) {
    try {
      await advancedApi.reportsAuto.toggleSchedule(s.id, !s.enabled);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao alterar agendamento.", "bad");
    }
  }

  async function remove(id: string) {
    try {
      await advancedApi.reportsAuto.deleteSchedule(id);
      notify("Agendamento excluído.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao excluir agendamento.", "bad");
    }
  }

  async function retry(runId: string) {
    setBusy(true);
    try {
      const res = await advancedApi.reportsAuto.retryRun(runId);
      notify(`Reenvio concluído: ${res.sent} enviado(s), ${res.failed} falha(s).`, res.failed > 0 ? "warn" : "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao reenviar.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function openPreview() {
    setBusy(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
      setPreview(await advancedApi.reportsAuto.preview(kind, from, today));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao gerar prévia.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function openDeliveries(runId: string) {
    try {
      const rows = await advancedApi.reportsAuto.deliveries(runId);
      setDeliveries({ runId, rows });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar entregas.", "bad");
    }
  }

  async function download(run: ReportRunRow) {
    if (!run.artifact_id) return;
    try {
      const ext = run.format === "xlsx" ? "xlsx" : run.format === "csv" ? "csv" : "pdf";
      await advancedApi.reportsAuto.downloadArtifact(run.artifact_id, `relatorio-${run.report_kind}-${run.period_from}_a_${run.period_to}.${ext}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao baixar arquivo.", "bad");
    }
  }

  const activeCount = schedules.filter((s) => s.enabled).length;
  const sentRuns = runs.filter((r) => r.status === "sent").length;
  const failedRuns = runs.filter((r) => r.status === "failed" || r.status === "partial").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Agendamentos ativos" value={String(activeCount)} tone="info" />
        <StatCard label="Execuções enviadas" value={String(sentRuns)} tone="good" />
        <StatCard label="Execuções com falha" value={String(failedRuns)} tone={failedRuns > 0 ? "warn" : "default"} />
        <StatCard label="Modelos disponíveis" value={String(meta?.kinds.length ?? 0)} />
      </div>

      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs" style={{ color: "var(--ink-2)" }}>
          Relatórios gerados com dados reais da empresa e enviados pelos provedores de comunicação configurados. O link de download é protegido e expira em 30 dias.
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm((v) => !v);
            }}
            className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo agendamento
          </button>
        </div>
      </div>

      {showForm ? (
        <div className="cf-card p-5 space-y-3">
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4" />
            {editingId ? "Editar agendamento" : "Novo agendamento de relatório"}
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Nome</span>
              <input value={name} onChange={(e) => setName(e.target.value)} className="cf-input px-3 py-2 w-full" placeholder="Resumo diário para diretoria" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Modelo de relatório</span>
              <select value={kind} onChange={(e) => setKind(e.target.value)} className="cf-input px-3 py-2 w-full">
                {(meta?.kinds ?? []).map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Formato</span>
              <select value={format} onChange={(e) => setFormat(e.target.value as "pdf" | "csv" | "xlsx")} className="cf-input px-3 py-2 w-full">
                <option value="pdf">PDF</option>
                <option value="csv">CSV</option>
                <option value="xlsx">XLSX</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Frequência</span>
              <select value={frequency} onChange={(e) => setFrequency(e.target.value as "daily" | "weekly" | "monthly")} className="cf-input px-3 py-2 w-full">
                <option value="daily">Diário</option>
                <option value="weekly">Semanal</option>
                <option value="monthly">Mensal</option>
              </select>
            </label>
            {frequency === "weekly" ? (
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Dia da semana</span>
                <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} className="cf-input px-3 py-2 w-full">
                  {WEEKDAYS.map((w, i) => (
                    <option key={w} value={i}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {frequency === "monthly" ? (
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Dia do mês</span>
                <input type="number" min={1} max={28} value={dayOfMonth} onChange={(e) => setDayOfMonth(Number(e.target.value))} className="cf-input px-3 py-2 w-full" />
              </label>
            ) : null}
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Horário (Brasília)</span>
              <input type="time" value={sendTime} onChange={(e) => setSendTime(e.target.value)} className="cf-input px-3 py-2 w-full" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Período analisado</span>
              <select value={periodMode} onChange={(e) => setPeriodMode(e.target.value)} className="cf-input px-3 py-2 w-full">
                <option value="auto">Automático (conforme a frequência)</option>
                <option value="last_7_days">Últimos 7 dias</option>
                <option value="last_30_days">Últimos 30 dias</option>
                <option value="current_month">Mês atual</option>
                <option value="previous_month">Mês anterior</option>
              </select>
            </label>
            <label className="block space-y-1 sm:col-span-2 lg:col-span-3">
              <span style={{ color: "var(--ink-2)" }}>Destinatários (e-mails separados por vírgula)</span>
              <input
                value={recipientsText}
                onChange={(e) => setRecipientsText(e.target.value)}
                className="cf-input px-3 py-2 w-full"
                placeholder="diretoria@suaempresa.com.br, financeiro@suaempresa.com.br"
              />
            </label>
          </div>
          <div className="space-y-1">
            <p className="text-xs" style={{ color: "var(--ink-2)" }}>
              Indicadores incluídos
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(meta?.indicators ?? []).map((ind) => {
                const on = indicators.includes(ind.key);
                return (
                  <button
                    key={ind.key}
                    type="button"
                    onClick={() => setIndicators((prev) => (on ? prev.filter((k) => k !== ind.key) : [...prev, ind.key]))}
                    className={on ? "cf-btn-primary px-2.5 py-1 text-[11px]" : "cf-btn-secondary px-2.5 py-1 text-[11px]"}
                  >
                    {ind.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void saveSchedule()} className="cf-btn-primary px-3 py-2 text-xs disabled:opacity-60">
              Salvar agendamento
            </button>
            <button type="button" disabled={busy} onClick={() => void openPreview()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
              <Eye className="w-3.5 h-3.5" />
              Prévia do modelo
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="cf-btn-secondary px-3 py-2 text-xs">
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {preview ? (
        <div className="cf-card p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{preview.title}</p>
            <button type="button" onClick={() => setPreview(null)} className="cf-btn-secondary px-2.5 py-1 text-[11px]">
              Fechar prévia
            </button>
          </div>
          <p className="text-xs" style={{ color: "var(--ink-2)" }}>
            {preview.subtitle} · {preview.summary}
          </p>
          {preview.sections.map((s) => (
            <div key={s.heading} className="text-xs">
              <p className="font-semibold">{s.heading}</p>
              <ul className="list-disc pl-5" style={{ color: "var(--ink-2)" }}>
                {s.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          ))}
          {preview.rows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    {preview.columns.map((c) => (
                      <th key={c} className="py-1.5 pr-3">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 12).map((r, i) => (
                    <tr key={i} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      {preview.columns.map((c) => (
                        <td key={c} className="py-1.5 pr-3">
                          {String(r[c] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="cf-card p-5 space-y-3">
        <p className="text-sm font-semibold">Agendamentos</p>
        {loading ? (
          <div className="h-24 animate-pulse rounded-lg" style={{ backgroundColor: "var(--card-2)" }} />
        ) : schedules.length === 0 ? (
          <EmptyState icon={<CalendarClock className="w-6 h-6" />} title="Nenhum agendamento configurado" hint="Crie um agendamento para receber relatórios automaticamente por e-mail." />
        ) : (
          <div className="space-y-2">
            {schedules.map((s) => (
              <div key={s.id} className="rounded-lg p-3 flex flex-wrap items-center justify-between gap-2" style={{ backgroundColor: "var(--card-2)" }}>
                <div className="min-w-0">
                  <p className="text-xs font-semibold">
                    {s.name} · <span style={{ color: "var(--ink-3)" }}>{meta?.kinds.find((k) => k.key === s.report_kind)?.label ?? s.report_kind}</span>
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                    {s.frequency === "daily" ? "Diário" : s.frequency === "weekly" ? `Semanal (${WEEKDAYS[s.weekday]})` : `Mensal (dia ${s.day_of_month})`} às {s.send_time} · {s.format.toUpperCase()} ·{" "}
                    {(s.recipients ?? []).length} destinatário(s) · próxima: {fmtDateTime(s.next_run_at)}
                    {s.last_status ? ` · última: ${STATUS_LABEL[s.last_status] ?? s.last_status}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" disabled={busy} onClick={() => void runNow(s.id)} className="cf-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60">
                    <Play className="w-3 h-3" />
                    Executar agora
                  </button>
                  <button type="button" onClick={() => editSchedule(s)} className="cf-btn-secondary px-2.5 py-1 text-[11px]">
                    Editar
                  </button>
                  <button type="button" onClick={() => void toggle(s)} className="cf-btn-secondary px-2.5 py-1 text-[11px]">
                    {s.enabled ? "Pausar" : "Ativar"}
                  </button>
                  <button type="button" onClick={() => void remove(s.id)} className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1">
                    <Trash2 className="w-3 h-3" />
                    Excluir
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="cf-card p-5 space-y-3">
        <p className="text-sm font-semibold">Histórico de envios</p>
        {runs.length === 0 ? (
          <EmptyState title="Nenhuma execução registrada" hint="As execuções aparecem aqui com status, destinatários e falhas." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Relatório</th>
                  <th className="py-2 pr-3">Período</th>
                  <th className="py-2 pr-3">Formato</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Envios</th>
                  <th className="py-2 pr-3">Ações</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{fmtDateTime(r.created_at)}</td>
                    <td className="py-2 pr-3">{meta?.kinds.find((k) => k.key === r.report_kind)?.label ?? r.report_kind}</td>
                    <td className="py-2 pr-3">
                      {formatDateBR(r.period_from)} a {formatDateBR(r.period_to)}
                    </td>
                    <td className="py-2 pr-3">{r.format.toUpperCase()}</td>
                    <td className="py-2 pr-3 font-semibold" style={{ color: STATUS_COLOR[r.status] ?? "var(--ink)" }}>
                      {STATUS_LABEL[r.status] ?? r.status}
                    </td>
                    <td className="py-2 pr-3">
                      {r.recipients_sent}/{r.recipients_total}
                      {r.recipients_failed > 0 ? ` · ${r.recipients_failed} falha(s)` : ""}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {r.artifact_id ? (
                          <button type="button" onClick={() => void download(r)} className="cf-btn-secondary px-2 py-0.5 text-[11px] inline-flex items-center gap-1">
                            <Download className="w-3 h-3" />
                            Baixar
                          </button>
                        ) : null}
                        <button type="button" onClick={() => void openDeliveries(r.id)} className="cf-btn-secondary px-2 py-0.5 text-[11px]">
                          Entregas
                        </button>
                        {r.recipients_failed > 0 ? (
                          <button type="button" disabled={busy} onClick={() => void retry(r.id)} className="cf-btn-secondary px-2 py-0.5 text-[11px] inline-flex items-center gap-1 disabled:opacity-60">
                            <RotateCcw className="w-3 h-3" />
                            Reenviar
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {deliveries ? (
          <div className="rounded-lg p-3 space-y-1" style={{ backgroundColor: "var(--card-2)" }}>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold">Entregas da execução</p>
              <button type="button" onClick={() => setDeliveries(null)} className="cf-btn-secondary px-2 py-0.5 text-[11px]">
                Fechar
              </button>
            </div>
            {deliveries.rows.length === 0 ? (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Nenhuma entrega registrada.
              </p>
            ) : (
              deliveries.rows.map((d) => (
                <p key={d.id} className="text-[11px]" style={{ color: "var(--ink-2)" }}>
                  {d.recipient_email} · <span style={{ color: STATUS_COLOR[d.status] ?? "var(--ink)" }}>{STATUS_LABEL[d.status] ?? d.status}</span>
                  {d.last_error ? ` · ${d.last_error}` : ""}
                </p>
              ))
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
