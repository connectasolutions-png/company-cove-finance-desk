/**
 * Fase 55 — Regras puras de conciliação bancária.
 * Uma movimentação bancária isolada NUNCA confirma pagamento de cobrança:
 * o vínculo automático só é sugerido com correspondência confiável (valor + data + indício)
 * e mesmo assim fica como "conciliado automaticamente" para conferência humana.
 */

export interface MovementForMatch {
  id: string;
  movement_date: string;
  amount_cents: number;
  direction: "credit" | "debit";
  description: string;
  document: string;
  kind: string;
  /** Etapa 59 — identificadores para correspondência exata. */
  end_to_end_id?: string;
  nosso_numero?: string;
  barcode?: string;
  charge_reference?: string;
  bank_reference?: string;
}

export interface ChargeForMatch {
  id: string;
  charge_code: string;
  title: string;
  amount_cents: number;
  paid_amount_cents: number;
  due_date: string;
  status: string;
  client_name: string;
  client_document: string;
}

export interface MatchSuggestion {
  movement_id: string;
  charge_id: string;
  confidence: number;
  reason: string;
}

const AUTO_THRESHOLD = 70;

function norm(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

function onlyDigits(value: string): string {
  return String(value ?? "").replace(/\D/g, "");
}

function daysDiff(a: string, b: string): number {
  const ta = Date.parse(`${a.slice(0, 10)}T12:00:00Z`);
  const tb = Date.parse(`${b.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 999;
  return Math.abs(Math.round((ta - tb) / 86400000));
}

function nameTokens(name: string): string[] {
  return norm(name)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4);
}

/** Calcula a confiança (0–100) de uma movimentação de crédito corresponder a uma cobrança. */
export function scoreMatch(m: MovementForMatch, c: ChargeForMatch): { confidence: number; reason: string } {
  if (m.direction !== "credit") return { confidence: 0, reason: "Movimentação de débito não quita cobrança." };
  if (["cancelled", "paid", "refunded"].includes(c.status)) {
    return { confidence: 0, reason: "Cobrança já encerrada." };
  }
  const open = Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0));
  if (open <= 0) return { confidence: 0, reason: "Cobrança sem saldo em aberto." };
  const reasons: string[] = [];
  let score = 0;
  const diff = Math.abs(Number(m.amount_cents) - open);
  if (diff === 0) {
    score += 50;
    reasons.push("valor exato");
  } else if (diff <= 100) {
    score += 20;
    reasons.push("valor com diferença de centavos");
  } else {
    return { confidence: 0, reason: "Valor divergente do saldo em aberto." };
  }
  const dDays = daysDiff(m.movement_date, c.due_date);
  if (dDays <= 3) {
    score += 25;
    reasons.push("data próxima do vencimento");
  } else if (dDays <= 10) {
    score += 12;
    reasons.push("data dentro de 10 dias do vencimento");
  }
  const desc = norm(m.description);
  if (c.charge_code && desc.includes(norm(c.charge_code))) {
    score += 30;
    reasons.push("código da cobrança na descrição");
  }
  const tokens = nameTokens(c.client_name);
  if (tokens.some((t) => desc.includes(t))) {
    score += 20;
    reasons.push("nome do cliente na descrição");
  }
  const mDoc = onlyDigits(m.document);
  const cDoc = onlyDigits(c.client_document);
  if (mDoc.length >= 11 && cDoc.length >= 11 && (mDoc.includes(cDoc) || cDoc.includes(mDoc))) {
    score += 25;
    reasons.push("documento do cliente confere");
  }
  // Etapa 59 — identificadores exatos (end-to-end PIX, nosso número, código de barras, referência).
  const refs = [m.end_to_end_id, m.nosso_numero, m.barcode, m.charge_reference, m.bank_reference]
    .map((v) => String(v ?? "").trim())
    .filter((v) => v.length >= 4);
  const codeNorm = norm(c.charge_code);
  if (codeNorm && refs.some((r) => norm(r).includes(codeNorm) || codeNorm.includes(norm(r)))) {
    score += 40;
    reasons.push("identificador da cobrança confere");
  }
  return { confidence: Math.min(100, score), reason: reasons.join(", ") || "correspondência parcial" };
}

/** Classifica o tipo de correspondência: exata (identificador forte) ou provável. */
export function matchKind(m: MovementForMatch, c: ChargeForMatch): "exact" | "probable" | "none" {
  const { confidence } = scoreMatch(m, c);
  if (confidence < AUTO_THRESHOLD) return "none";
  const refs = [m.end_to_end_id, m.nosso_numero, m.barcode, m.charge_reference]
    .map((v) => String(v ?? "").trim())
    .filter((v) => v.length >= 4);
  const codeNorm = norm(c.charge_code);
  const strong = codeNorm && refs.some((r) => norm(r).includes(codeNorm) || codeNorm.includes(norm(r)));
  return strong || confidence >= 90 ? "exact" : "probable";
}

/** Gera sugestões ordenadas por confiança, sem reutilizar a mesma cobrança duas vezes.
 *  Etapa 59 — registros ambíguos (duas cobranças com a mesma confiança máxima) NÃO são
 *  conciliados automaticamente: ficam para revisão manual. */
export function suggestMatches(
  movements: MovementForMatch[],
  charges: ChargeForMatch[],
): MatchSuggestion[] {
  const candidates: MatchSuggestion[] = [];
  for (const m of movements) {
    if (m.direction !== "credit") continue;
    for (const c of charges) {
      const { confidence, reason } = scoreMatch(m, c);
      if (confidence >= AUTO_THRESHOLD) {
        candidates.push({ movement_id: m.id, charge_id: c.id, confidence, reason });
      }
    }
  }
  candidates.sort((a, b) => b.confidence - a.confidence);
  const usedMovements = new Set<string>();
  const usedCharges = new Set<string>();
  const out: MatchSuggestion[] = [];
  for (const cand of candidates) {
    if (usedMovements.has(cand.movement_id) || usedCharges.has(cand.charge_id)) continue;
    // Ambiguidade: outra cobrança livre com a mesma pontuação para a mesma movimentação.
    const ambiguous = candidates.some(
      (other) =>
        other.movement_id === cand.movement_id &&
        other.charge_id !== cand.charge_id &&
        other.confidence === cand.confidence &&
        !usedCharges.has(other.charge_id),
    );
    if (ambiguous) continue;
    usedMovements.add(cand.movement_id);
    usedCharges.add(cand.charge_id);
    out.push(cand);
  }
  return out;
}

export interface DivergenceSummary {
  unmatched_payments: number;
  duplicate_receipts: number;
  divergent_values: number;
  partial_payments: number;
  refunds: number;
  fees: number;
  unidentified: number;
  already_reconciled: number;
}

/** Etapa 59 — agrupa as divergências encontradas para o painel de revisão. */
export function summarizeDivergences(
  movements: Array<{ id: string; status: string; direction: string; kind: string; amount_cents: number }>,
  charges: Array<{ id: string; amount_cents: number; paid_amount_cents: number; status: string }>,
): DivergenceSummary {
  const out: DivergenceSummary = {
    unmatched_payments: 0,
    duplicate_receipts: 0,
    divergent_values: 0,
    partial_payments: 0,
    refunds: 0,
    fees: 0,
    unidentified: 0,
    already_reconciled: 0,
  };
  for (const m of movements) {
    if (m.status === "duplicate") out.duplicate_receipts += 1;
    if (m.status === "divergent") out.divergent_values += 1;
    if (m.status === "unidentified") out.unidentified += 1;
    if (m.status === "auto_matched" || m.status === "manual_matched") out.already_reconciled += 1;
    if (m.status === "pending" && m.direction === "credit") out.unmatched_payments += 1;
    if (m.kind === "refund") out.refunds += 1;
    if (m.kind === "fee") out.fees += 1;
  }
  for (const c of charges) {
    const paid = Number(c.paid_amount_cents ?? 0);
    if (paid > 0 && paid < Number(c.amount_cents ?? 0) && c.status !== "paid") out.partial_payments += 1;
  }
  return out;
}

/** Detecta possíveis duplicidades dentro do próprio extrato (mesmo valor, data e descrição). */
export function detectDuplicates(
  movements: Array<{ id: string; movement_date: string; amount_cents: number; direction: string; description: string }>,
): string[] {
  const seen = new Map<string, string>();
  const dupes: string[] = [];
  for (const m of movements) {
    const key = `${m.movement_date}|${m.amount_cents}|${m.direction}|${norm(m.description).slice(0, 60)}`;
    if (seen.has(key)) dupes.push(m.id);
    else seen.set(key, m.id);
  }
  return dupes;
}

export const MOVEMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  auto_matched: "Conciliado automaticamente",
  manual_matched: "Conciliado manualmente",
  divergent: "Divergente",
  duplicate: "Duplicado",
  unidentified: "Não identificado",
  ignored: "Ignorado",
};

export const MOVEMENT_KIND_LABEL: Record<string, string> = {
  pix: "PIX",
  ted: "TED",
  doc: "DOC",
  boleto: "Boleto",
  card: "Cartão",
  fee: "Tarifa",
  transfer: "Transferência",
  refund: "Estorno",
  interest: "Juros/Rendimento",
  other: "Outro",
};
