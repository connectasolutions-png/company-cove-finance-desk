import { safeCsvText } from "@/utils/csv";
/**
 * Etapa 64 — Regras puras (sem banco) dos relatórios automáticos.
 * Compartilhadas entre servidor, interface e testes.
 */

export type ReportFrequency = "daily" | "weekly" | "monthly";
export type ReportFormat = "pdf" | "csv" | "xlsx";
export type ReportPeriodMode = "auto" | "last_7_days" | "last_30_days" | "current_month" | "previous_month";

export interface ReportKindDef {
  key: string;
  label: string;
  description: string;
  default_period: ReportPeriodMode;
}

export const REPORT_KINDS: ReportKindDef[] = [
  { key: "daily_summary", label: "Resumo financeiro diário", description: "Saldo, recebimentos, despesas e pendências do dia.", default_period: "auto" },
  { key: "weekly_summary", label: "Relatório semanal", description: "Consolidado dos últimos 7 dias com comparativo da semana anterior.", default_period: "last_7_days" },
  { key: "monthly_summary", label: "Relatório mensal", description: "Fechamento gerencial do mês com receitas, despesas e resultado.", default_period: "current_month" },
  { key: "cashflow", label: "Fluxo de caixa", description: "Entradas, saídas e saldo projetado do período.", default_period: "last_30_days" },
  { key: "delinquency", label: "Inadimplência", description: "Cobranças vencidas, clientes em atraso e índice de inadimplência.", default_period: "last_30_days" },
  { key: "receipts", label: "Recebimentos", description: "Cobranças pagas, ticket médio e recebimentos previstos.", default_period: "last_30_days" },
  { key: "expenses", label: "Despesas", description: "Contas a pagar, despesas pagas e categorias mais relevantes.", default_period: "last_30_days" },
  { key: "profitability", label: "Rentabilidade", description: "Receitas, custos, margem e resultado por categoria.", default_period: "last_30_days" },
  { key: "business_performance", label: "Desempenho empresarial", description: "Indicadores executivos, metas e evolução do negócio.", default_period: "current_month" },
  { key: "financial_forecast", label: "Previsões financeiras", description: "Projeção de caixa, recebimentos e riscos com critérios explícitos.", default_period: "last_30_days" },
];

export const REPORT_KIND_KEYS = REPORT_KINDS.map((k) => k.key);

export const REPORT_INDICATORS: Array<{ key: string; label: string }> = [
  { key: "balance", label: "Saldo" },
  { key: "receipts", label: "Recebimentos" },
  { key: "expenses", label: "Despesas" },
  { key: "result", label: "Resultado" },
  { key: "delinquency", label: "Inadimplência" },
  { key: "receivable", label: "A receber" },
  { key: "payable", label: "A pagar" },
  { key: "forecast", label: "Previsão de caixa" },
  { key: "goals", label: "Metas" },
  { key: "top_clients", label: "Principais clientes" },
];

export const REPORT_INDICATOR_KEYS = REPORT_INDICATORS.map((i) => i.key);

export const FREQUENCY_LABEL: Record<ReportFrequency, string> = {
  daily: "Diário",
  weekly: "Semanal",
  monthly: "Mensal",
};

export const FORMAT_LABEL: Record<ReportFormat, string> = {
  pdf: "PDF",
  csv: "CSV",
  xlsx: "XLSX",
};

export const FORMAT_MIME: Record<ReportFormat, string> = {
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const PERIOD_MODE_LABEL: Record<ReportPeriodMode, string> = {
  auto: "Automático (conforme a frequência)",
  last_7_days: "Últimos 7 dias",
  last_30_days: "Últimos 30 dias",
  current_month: "Mês atual",
  previous_month: "Mês anterior",
};

export interface ReportRecipient {
  email: string;
  name: string;
}

export interface ReportScheduleInput {
  name: string;
  report_kind: string;
  frequency: ReportFrequency;
  weekday: number;
  day_of_month: number;
  send_time: string;
  timezone: string;
  period_mode: ReportPeriodMode;
  format: ReportFormat;
  recipients: ReportRecipient[];
  indicators: string[];
  enabled: boolean;
  template_id: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export function normalizeRecipients(raw: unknown): ReportRecipient[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: ReportRecipient[] = [];
  for (const item of list) {
    let email = "";
    let name = "";
    if (typeof item === "string") email = item;
    else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      email = String(rec["email"] ?? "");
      name = String(rec["name"] ?? "");
    }
    email = email.trim().toLowerCase();
    if (!isValidEmail(email) || seen.has(email)) continue;
    seen.add(email);
    out.push({ email, name: name.trim().slice(0, 120) });
  }
  return out.slice(0, 30);
}

export function normalizeTime(value: unknown): string {
  const raw = String(value ?? "").trim();
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!m) return "08:00";
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function normalizeScheduleInput(raw: Record<string, unknown>): ReportScheduleInput {
  const kind = REPORT_KIND_KEYS.includes(String(raw["report_kind"])) ? String(raw["report_kind"]) : "daily_summary";
  const frequency = (["daily", "weekly", "monthly"] as const).includes(raw["frequency"] as ReportFrequency)
    ? (raw["frequency"] as ReportFrequency)
    : "daily";
  const format = (["pdf", "csv", "xlsx"] as const).includes(raw["format"] as ReportFormat)
    ? (raw["format"] as ReportFormat)
    : "pdf";
  const periodMode = (["auto", "last_7_days", "last_30_days", "current_month", "previous_month"] as const).includes(
    raw["period_mode"] as ReportPeriodMode,
  )
    ? (raw["period_mode"] as ReportPeriodMode)
    : "auto";
  const indicatorsRaw = Array.isArray(raw["indicators"]) ? (raw["indicators"] as unknown[]) : [];
  const indicators = indicatorsRaw
    .map((i) => String(i))
    .filter((i, idx, arr) => REPORT_INDICATOR_KEYS.includes(i) && arr.indexOf(i) === idx);
  return {
    name: String(raw["name"] ?? "").trim().slice(0, 140),
    report_kind: kind,
    frequency,
    weekday: Math.max(0, Math.min(6, Number(raw["weekday"] ?? 1) || 0)),
    day_of_month: Math.max(1, Math.min(28, Number(raw["day_of_month"] ?? 1) || 1)),
    send_time: normalizeTime(raw["send_time"]),
    timezone: String(raw["timezone"] ?? "America/Sao_Paulo").slice(0, 60) || "America/Sao_Paulo",
    period_mode: periodMode,
    format,
    recipients: normalizeRecipients(raw["recipients"]),
    indicators: indicators.length > 0 ? indicators : ["balance", "receipts", "expenses", "result", "delinquency"],
    enabled: raw["enabled"] !== false,
    template_id: raw["template_id"] ? String(raw["template_id"]) : null,
  };
}

export function validateScheduleInput(input: ReportScheduleInput): string[] {
  const errors: string[] = [];
  if (input.name.length < 3) errors.push("Informe um nome para o agendamento (mínimo 3 caracteres).");
  if (input.recipients.length === 0) errors.push("Informe ao menos um destinatário com e-mail válido.");
  if (input.frequency === "weekly" && (input.weekday < 0 || input.weekday > 6)) errors.push("Dia da semana inválido.");
  if (input.frequency === "monthly" && (input.day_of_month < 1 || input.day_of_month > 28))
    errors.push("Dia do mês deve estar entre 1 e 28.");
  return errors;
}

/** Converte "HH:MM" no fuso informado para um instante UTC (offset fixo de Brasília quando aplicável). */
function zonedTimeToUtc(year: number, month: number, day: number, time: string, timezone: string): Date {
  const [h, m] = time.split(":").map((v) => Number(v));
  // Offset fixo: America/Sao_Paulo = UTC-3 (sem horário de verão desde 2019). Demais fusos usam UTC.
  const offsetHours = timezone === "America/Sao_Paulo" ? -3 : 0;
  return new Date(Date.UTC(year, month, day, (h || 0) - offsetHours, m || 0, 0));
}

/** Próxima execução do agendamento a partir de um instante de referência. */
export function computeNextRun(schedule: Pick<ReportScheduleInput, "frequency" | "weekday" | "day_of_month" | "send_time" | "timezone">, from: Date = new Date()): Date {
  const tz = schedule.timezone || "America/Sao_Paulo";
  const offsetHours = tz === "America/Sao_Paulo" ? -3 : 0;
  const local = new Date(from.getTime() + offsetHours * 3600_000);
  const y = local.getUTCFullYear();
  const mo = local.getUTCMonth();
  const d = local.getUTCDate();

  if (schedule.frequency === "daily") {
    let candidate = zonedTimeToUtc(y, mo, d, schedule.send_time, tz);
    if (candidate.getTime() <= from.getTime()) candidate = zonedTimeToUtc(y, mo, d + 1, schedule.send_time, tz);
    return candidate;
  }
  if (schedule.frequency === "weekly") {
    const currentDow = local.getUTCDay();
    let delta = (schedule.weekday - currentDow + 7) % 7;
    let candidate = zonedTimeToUtc(y, mo, d + delta, schedule.send_time, tz);
    if (candidate.getTime() <= from.getTime()) candidate = zonedTimeToUtc(y, mo, d + delta + 7, schedule.send_time, tz);
    return candidate;
  }
  // monthly
  let candidate = zonedTimeToUtc(y, mo, schedule.day_of_month, schedule.send_time, tz);
  if (candidate.getTime() <= from.getTime()) candidate = zonedTimeToUtc(y, mo + 1, schedule.day_of_month, schedule.send_time, tz);
  return candidate;
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Resolve o período (from/to) de um relatório conforme o modo escolhido. */
export function resolveReportPeriod(
  mode: ReportPeriodMode,
  frequency: ReportFrequency,
  today: string,
): { from: string; to: string } {
  const effective: ReportPeriodMode = mode === "auto" ? (frequency === "weekly" ? "last_7_days" : frequency === "monthly" ? "previous_month" : "auto") : mode;
  if (effective === "last_7_days") return { from: addDaysIso(today, -6), to: today };
  if (effective === "last_30_days") return { from: addDaysIso(today, -29), to: today };
  if (effective === "current_month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (effective === "previous_month") {
    const firstCurrent = `${today.slice(0, 7)}-01`;
    const lastPrev = addDaysIso(firstCurrent, -1);
    return { from: `${lastPrev.slice(0, 7)}-01`, to: lastPrev };
  }
  return { from: today, to: today };
}

/** Escapa um campo CSV (RFC 4180). */
export function csvEscape(value: unknown): string {
  const s = safeCsvText(value);
  if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildCsv(columns: string[], rows: Array<Record<string, string | number>>): string {
  const header = columns.map(csvEscape).join(";");
  const body = rows.map((r) => columns.map((c) => csvEscape(r[c] ?? "")).join(";"));
  return `﻿${[header, ...body].join("\r\n")}`;
}

/** Sanitiza nome de arquivo (sem caminho, sem caracteres especiais). */
export function safeFilename(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[.\-]+/, "")
      .replace(/[.\-]+$/, "")
      .slice(0, 90) || "relatorio"
  );
}

/** Valida que o destinatário pertence à lista autorizada do agendamento (nunca envia a terceiros). */
export function isAuthorizedRecipient(email: string, authorized: ReportRecipient[]): boolean {
  const target = email.trim().toLowerCase();
  return authorized.some((r) => r.email.toLowerCase() === target);
}
