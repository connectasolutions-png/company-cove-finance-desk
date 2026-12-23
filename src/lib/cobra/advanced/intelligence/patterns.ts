/**
 * Etapa 20 — Padrões financeiros (determinísticos, sem IA generativa):
 * - Melhor horário de cobrança com base em mensagens enviadas x pagamentos em até 7 dias.
 * - Variações incomuns de recebimentos por mês (desvio frente à média histórica).
 * Nenhum resultado executa ação: são recomendações para decisão humana.
 */

export interface PatternMessage {
  id: string;
  charge_id: string | null;
  status: string;
  created_at: string;
}

export interface PatternCharge {
  id: string;
  status: string;
  paid_at: string | null;
  amount_cents: number;
  due_date: string;
}

export interface CollectionHourStat {
  hour: number;
  sent: number;
  paid_within_7d: number;
  conversion_pct: number;
}

export interface BestHourResult {
  sample_size: number;
  sufficient_data: boolean;
  best_hour: number | null;
  best_conversion_pct: number;
  hours: CollectionHourStat[];
  note: string;
}

function brlHour(iso: string): number {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 0;
  // Horário de Brasília (UTC-3)
  return new Date(t - 3 * 3600_000).getUTCHours();
}

export function bestCollectionHours(
  messages: PatternMessage[],
  charges: PatternCharge[],
  minSample = 5,
): BestHourResult {
  const paidAt = new Map<string, number>();
  for (const c of charges) {
    if (c.status === "paid" && c.paid_at) {
      const t = new Date(c.paid_at).getTime();
      if (Number.isFinite(t)) paidAt.set(c.id, t);
    }
  }
  const buckets = new Map<number, { sent: number; paid: number }>();
  for (const m of messages) {
    if (m.status !== "sent" || !m.charge_id) continue;
    const sentAt = new Date(m.created_at).getTime();
    if (!Number.isFinite(sentAt)) continue;
    const hour = brlHour(m.created_at);
    const entry = buckets.get(hour) ?? { sent: 0, paid: 0 };
    entry.sent += 1;
    const paid = paidAt.get(m.charge_id);
    if (paid !== undefined && paid >= sentAt && paid - sentAt <= 7 * 86400_000) entry.paid += 1;
    buckets.set(hour, entry);
  }
  const hours: CollectionHourStat[] = [...buckets.entries()]
    .map(([hour, v]) => ({
      hour,
      sent: v.sent,
      paid_within_7d: v.paid,
      conversion_pct: v.sent > 0 ? Math.round((v.paid / v.sent) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.conversion_pct - a.conversion_pct || b.sent - a.sent);

  const totalSent = hours.reduce((s, h) => s + h.sent, 0);
  const eligible = hours.filter((h) => h.sent >= minSample);
  const best = eligible[0] ?? null;
  return {
    sample_size: totalSent,
    sufficient_data: Boolean(best),
    best_hour: best ? best.hour : null,
    best_conversion_pct: best ? best.conversion_pct : 0,
    hours,
    note: best
      ? `Com ${best.sent} envios nesse horário, ${best.conversion_pct}% das cobranças foram pagas em até 7 dias.`
      : `Amostra insuficiente (mínimo de ${minSample} envios por horário). Nenhuma recomendação gerada.`,
  };
}

export interface UnusualReceipt {
  month: string;
  received_cents: number;
  average_cents: number;
  deviation_pct: number;
  direction: "above" | "below";
}

export function unusualReceipts(
  charges: PatternCharge[],
  todayIso: string,
  lookbackMonths = 6,
): { months_analyzed: number; sufficient_data: boolean; items: UnusualReceipt[] } {
  const [y, m] = todayIso.slice(0, 7).split("-").map((v) => Number(v));
  const keys: string[] = [];
  for (let i = lookbackMonths - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1, 12));
    keys.push(d.toISOString().slice(0, 7));
  }
  const totals = keys.map((key) =>
    charges
      .filter((c) => c.status === "paid" && c.paid_at && String(c.paid_at).slice(0, 7) === key)
      .reduce((s, c) => s + Math.max(0, Math.round(Number(c.amount_cents) || 0)), 0),
  );
  const nonZero = totals.filter((v) => v > 0);
  if (nonZero.length < 3) {
    return { months_analyzed: nonZero.length, sufficient_data: false, items: [] };
  }
  const mean = nonZero.reduce((s, v) => s + v, 0) / nonZero.length;
  const variance = nonZero.reduce((s, v) => s + (v - mean) ** 2, 0) / nonZero.length;
  const std = Math.sqrt(variance);
  const threshold = Math.max(std * 1.5, mean * 0.3);
  const items: UnusualReceipt[] = [];
  keys.forEach((key, idx) => {
    const value = totals[idx] ?? 0;
    if (value <= 0) return;
    const diff = value - mean;
    if (Math.abs(diff) < threshold || mean <= 0) return;
    items.push({
      month: key,
      received_cents: value,
      average_cents: Math.round(mean),
      deviation_pct: Math.round((diff / mean) * 1000) / 10,
      direction: diff > 0 ? "above" : "below",
    });
  });
  return { months_analyzed: nonZero.length, sufficient_data: true, items };
}
