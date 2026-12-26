/**
 * Fase 55 — Parsers de extrato bancário (CSV, OFX, CNAB 240/400).
 * Funções puras, sem acesso a banco, usadas pelo servidor e testáveis isoladamente.
 * Nenhum parser inventa dados: campos ausentes ficam vazios e a linha é sinalizada.
 */

import { detectBankFromLines, detectPurpose, splitCnabLines, validateCnabLines } from "./cnab";

export type MovementKind =
  | "pix"
  | "ted"
  | "doc"
  | "boleto"
  | "card"
  | "fee"
  | "transfer"
  | "refund"
  | "interest"
  | "other";

export interface ParsedMovement {
  external_id: string;
  date: string; // YYYY-MM-DD
  amount_cents: number; // sempre positivo
  direction: "credit" | "debit";
  description: string;
  document: string;
  bank_reference: string;
  balance_after_cents: number | null;
  kind: MovementKind;
  raw: Record<string, unknown>;
  /** Etapa 59 — identificadores extraídos do lançamento para conciliação. */
  end_to_end_id?: string;
  nosso_numero?: string;
  barcode?: string;
  charge_reference?: string;
}

/** Extrai identificadores de PIX, boleto e cobrança a partir do texto do lançamento. */
export function extractIdentifiers(text: string): {
  end_to_end_id: string;
  nosso_numero: string;
  barcode: string;
  charge_reference: string;
} {
  const raw = String(text ?? "");
  const e2e = raw.match(/E2E[:\s]*([A-Za-z0-9]{16,32})/i) ?? raw.match(/\b(E\d{8,}[A-Za-z0-9]{8,})\b/);
  const barcode = raw.match(/\b(\d{44,48})\b/);
  const nosso = raw.match(/NOSSO\s*N[ÚU]MERO[:\s]*([0-9A-Za-z./-]{4,25})/i);
  const ref = raw.match(/(?:COBRANCA|COBRANÇA|REF|CHARGE)[:\s#]*([A-Za-z0-9-]{4,30})/i);
  return {
    end_to_end_id: e2e ? e2e[1]!.slice(0, 40) : "",
    nosso_numero: nosso ? nosso[1]!.slice(0, 30) : "",
    barcode: barcode ? barcode[1]!.slice(0, 48) : "",
    charge_reference: ref ? ref[1]!.slice(0, 40) : "",
  };
}

export interface ParseResult {
  format: "csv" | "ofx" | "cnab";
  movements: ParsedMovement[];
  errors: string[];
  layout?: string;
  /** Fase 58 — banco identificado pelo código (CNAB) e finalidade do arquivo. */
  bank_code?: string;
  bank_name?: string;
  purpose?: "extrato" | "cobranca" | "pagamento" | "desconhecido";
  /** Fase 58 — erros estruturados por linha para o relatório de importação. */
  line_errors?: Array<{ line: number; message: string }>;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Converte "1.234,56", "1234.56", "-45,90" em centavos (inteiro). */
export function parseAmountToCents(raw: string): number | null {
  let s = String(raw ?? "").trim().replace(/[R$\s]/g, "");
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  }
  if (s.endsWith("-")) {
    negative = true;
    s = s.slice(0, -1);
  }
  s = s.replace(/^\+/, "");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > lastComma) {
    s = s.replace(/,/g, "");
  }
  if (!/^\d+(\.\d{1,4})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  if (!Number.isFinite(cents)) return null;
  return negative ? -cents : cents;
}

/** Aceita dd/mm/aaaa, dd/mm/aa, aaaa-mm-dd, aaaammdd e ddmmaaaa. */
export function parseDateToIso(raw: string): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return validIso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{2})\/(\d{2})\/(\d{2,4})/.exec(s);
  if (m) {
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return validIso(year, Number(m[2]), Number(m[1]));
  }
  m = /^(\d{2})-(\d{2})-(\d{4})/.exec(s);
  if (m) return validIso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})(\d{2})(\d{2})/.exec(s);
  if (m) return validIso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{2})(\d{2})(\d{4})/.exec(s);
  if (m) return validIso(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

function validIso(y: number, mo: number, d: number): string | null {
  if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d, 12));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** Classifica a natureza da movimentação pela descrição/histórico. */
export function classifyMovement(description: string, direction: "credit" | "debit"): MovementKind {
  const t = normalizeText(description);
  if (/\b(tarifa|taxa|cesta|manutencao|anuidade|iof|ted tarif|pix tarif)\b/.test(t)) return "fee";
  if (/\b(estorno|devolucao|chargeback|reembolso)\b/.test(t)) return "refund";
  if (/\b(juros|multa|encargos|rendimento|remuneracao)\b/.test(t)) return "interest";
  if (/\b(pix)\b/.test(t)) return "pix";
  if (/\b(ted|doc|transferencia|transf)\b/.test(t)) return "transfer";
  if (/\b(boleto|titulo|pagamento de titulo|liq\.?\s*cobranca)\b/.test(t)) return "boleto";
  if (/\b(cartao|compra|debito automatico|pos)\b/.test(t)) return "card";
  return direction === "credit" ? "other" : "other";
}

/** Impressão digital determinística para evitar duplicidade na reimportação. */
export function movementFingerprint(accountId: string, m: ParsedMovement): string {
  const base = [
    accountId,
    m.date,
    m.amount_cents,
    m.direction,
    m.external_id || "",
    normalizeText(m.description).slice(0, 80),
    m.bank_reference || "",
  ].join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < base.length; i++) {
    const c = base.charCodeAt(i);
    h1 = (h1 ^ c) * 0x01000193;
    h2 = (h2 + c * (i + 1)) >>> 0;
    h1 >>>= 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (ch === delimiter && !quoted) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

function detectDelimiter(header: string): string {
  const candidates = [";", ",", "\t", "|"];
  let best = ";";
  let bestCount = -1;
  for (const d of candidates) {
    const count = header.split(d).length;
    if (count > bestCount) {
      bestCount = count;
      best = d;
    }
  }
  return best;
}

const HEADER_ALIASES: Record<string, string[]> = {
  date: ["data", "date", "data lancamento", "data mov", "data movimento", "dt", "data transacao", "data da compra"],
  amount: ["valor", "amount", "valor (r$)", "valor r$", "valor lancamento", "montante", "value"],
  credit: ["credito", "creditos", "entrada", "entradas", "credit"],
  debit: ["debito", "debitos", "saida", "saidas", "debit"],
  description: ["descricao", "historico", "lancamento", "memo", "detalhe", "estabelecimento", "description", "titulo"],
  document: ["documento", "cpf", "cnpj", "cpf/cnpj", "doc", "document"],
  external_id: ["identificador", "id", "id transacao", "identificador bancario", "fitid", "numero documento", "num doc", "autenticacao"],
  reference: ["referencia", "referencia bancaria", "nosso numero", "numero", "lote", "bank_reference"],
  balance: ["saldo", "saldo apos", "saldo final", "balance"],
  type: ["tipo", "natureza", "d/c", "dc", "type", "debito/credito"],
};

function mapHeader(header: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  header.forEach((cell, idx) => {
    const norm = normalizeText(cell).replace(/\s+/g, " ");
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      if (map[key] !== undefined) continue;
      if (aliases.includes(norm)) map[key] = idx;
    }
  });
  return map;
}

/** CSV flexível: aceita ; , tab ou |, com ou sem cabeçalho reconhecível. */
export function parseCsv(content: string): ParseResult {
  const errors: string[] = [];
  const lines = content
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { format: "csv", movements: [], errors: ["Arquivo CSV vazio."] };
  const delimiter = detectDelimiter(lines[0]);
  const firstCells = splitCsvLine(lines[0], delimiter);
  let map = mapHeader(firstCells);
  let start = 1;
  if (map.date === undefined || (map.amount === undefined && map.credit === undefined && map.debit === undefined)) {
    // Sem cabeçalho reconhecível: tenta layout posicional data;valor;descrição;documento
    map = { date: 0, amount: 1, description: 2, document: 3, external_id: 4, reference: 5, balance: 6 };
    start = 0;
    errors.push("Cabeçalho não reconhecido: usando layout posicional (data;valor;descrição;documento;id;referência;saldo).");
  }
  const movements: ParsedMovement[] = [];
  for (let i = start; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    const date = parseDateToIso(cells[map.date ?? 0] ?? "");
    if (!date) {
      errors.push(`Linha ${i + 1}: data inválida.`);
      continue;
    }
    let signed: number | null = null;
    if (map.amount !== undefined && cells[map.amount] !== undefined && cells[map.amount] !== "") {
      signed = parseAmountToCents(cells[map.amount]);
    } else if (map.credit !== undefined || map.debit !== undefined) {
      const credit = map.credit !== undefined ? parseAmountToCents(cells[map.credit] ?? "") : null;
      const debit = map.debit !== undefined ? parseAmountToCents(cells[map.debit] ?? "") : null;
      if (credit && credit > 0) signed = Math.abs(credit);
      else if (debit && debit !== 0) signed = -Math.abs(debit);
    }
    if (signed === null || signed === 0) {
      errors.push(`Linha ${i + 1}: valor inválido ou zero.`);
      continue;
    }
    let direction: "credit" | "debit" = signed > 0 ? "credit" : "debit";
    if (map.type !== undefined) {
      const t = normalizeText(cells[map.type] ?? "");
      if (t === "d" || t === "debito" || t === "debit" || t === "saida") direction = "debit";
      if (t === "c" || t === "credito" || t === "credit" || t === "entrada") direction = "credit";
    }
    const description = String(cells[map.description ?? 2] ?? "").slice(0, 300);
    const balanceRaw = map.balance !== undefined ? parseAmountToCents(cells[map.balance] ?? "") : null;
    movements.push({
      external_id: String(cells[map.external_id ?? -1] ?? "").slice(0, 80),
      date,
      amount_cents: Math.abs(signed),
      direction,
      description,
      document: String(cells[map.document ?? -1] ?? "").replace(/\D/g, "").slice(0, 20),
      bank_reference: String(cells[map.reference ?? -1] ?? "").slice(0, 80),
      balance_after_cents: balanceRaw,
      kind: classifyMovement(description, direction),
      raw: { line: i + 1 },
    });
  }
  return { format: "csv", movements, errors };
}

function ofxTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i");
  const m = re.exec(block);
  return m ? m[1].trim() : "";
}

/** OFX (SGML/XML) — blocos STMTTRN. */
export function parseOfx(content: string): ParseResult {
  const errors: string[] = [];
  const movements: ParsedMovement[] = [];
  const blocks = content.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) ?? [];
  if (blocks.length === 0) return { format: "ofx", movements: [], errors: ["Nenhuma transação <STMTTRN> encontrada no OFX."] };
  for (const block of blocks) {
    const date = parseDateToIso(ofxTag(block, "DTPOSTED"));
    const amount = parseAmountToCents(ofxTag(block, "TRNAMT"));
    if (!date || amount === null || amount === 0) {
      errors.push("Transação OFX ignorada: data ou valor inválido.");
      continue;
    }
    const trnType = ofxTag(block, "TRNTYPE").toUpperCase();
    const memo = ofxTag(block, "MEMO");
    const name = ofxTag(block, "NAME");
    const description = [name, memo].filter(Boolean).join(" - ").slice(0, 300) || trnType;
    const direction: "credit" | "debit" = amount > 0 ? "credit" : "debit";
    let kind = classifyMovement(description, direction);
    if (kind === "other") {
      if (trnType === "FEE" || trnType === "SRVCHG") kind = "fee";
      else if (trnType === "INT" || trnType === "DIV") kind = "interest";
      else if (trnType === "XFER") kind = "transfer";
      else if (trnType === "CHECK") kind = "boleto";
    }
    movements.push({
      external_id: ofxTag(block, "FITID").slice(0, 80),
      date,
      amount_cents: Math.abs(amount),
      direction,
      description,
      document: ofxTag(block, "CHECKNUM").replace(/\D/g, "").slice(0, 20),
      bank_reference: ofxTag(block, "REFNUM").slice(0, 80),
      balance_after_cents: null,
      kind,
      raw: { trntype: trnType },
    });
  }
  return { format: "ofx", movements, errors };
}

/**
 * CNAB — suporta os layouts de extrato mais usados:
 *  - CNAB 240, segmento E (registro de detalhe de extrato): posições 1-based
 *    tipo=4 ('E'), data=144..151 (DDMMAAAA), valor=153..167 (15 dígitos, 2 decimais),
 *    documento=168..175, histórico=188..217, saldo=218..230.
 *  - CNAB 400, registro tipo 1: data=111..116 (DDMMAA), valor=153..165 (13 dígitos, 2 decimais),
 *    histórico=147..152 + complemento 153..164, documento=166..170.
 * Layouts diferentes devem ser convertidos para CSV/OFX antes da importação.
 */
export function parseCnab(content: string): ParseResult {
  const errors: string[] = [];
  const lineErrors: Array<{ line: number; message: string }> = [];
  const movements: ParsedMovement[] = [];
  const { lines, is240 } = splitCnabLines(content);
  if (lines.length === 0) return { format: "cnab", movements: [], errors: ["Nenhuma linha CNAB 240/400 válida encontrada."] };
  const layout = is240 ? "cnab240" : "cnab400";
  const bank = detectBankFromLines(lines);
  const purpose = detectPurpose(lines, is240);
  for (const ve of validateCnabLines(lines, is240)) {
    lineErrors.push(ve);
    errors.push(`Linha ${ve.line}: ${ve.message}`);
  }
  if (purpose === "cobranca" || purpose === "pagamento") {
    return {
      format: "cnab",
      movements: [],
      errors: [
        `Arquivo CNAB identificado como ${purpose === "cobranca" ? "cobrança (títulos)" : "pagamento"}${bank.name ? ` — ${bank.name}` : ""}. Este importador aceita apenas arquivos de extrato; use o layout de extrato do banco.`,
      ],
      layout,
      bank_code: bank.code,
      bank_name: bank.name,
      purpose,
      line_errors: lineErrors,
    };
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].padEnd(is240 ? 240 : 400, " ");
    if (is240) {
      const segment = line[13];
      if (segment !== "E") continue;
      const date = parseDateToIso(line.slice(143, 151));
      const valueRaw = line.slice(152, 167);
      const cents = Number(valueRaw);
      if (!date || !Number.isFinite(cents) || cents === 0) {
        errors.push(`Linha ${i + 1}: registro E com data/valor inválido.`);
        continue;
      }
      const description = line.slice(187, 217).trim() || "Movimento CNAB 240";
      const direction: "credit" | "debit" = line[151] === "D" ? "debit" : "credit";
      const balance = Number(line.slice(217, 230));
      const ids = extractIdentifiers(`${description} ${line.slice(167, 187)}`);
      movements.push({
        external_id: line.slice(167, 175).trim(),
        date,
        amount_cents: Math.abs(cents),
        direction,
        description: description.slice(0, 300),
        document: line.slice(167, 175).replace(/\D/g, "").slice(0, 20),
        bank_reference: line.slice(175, 187).trim().slice(0, 80),
        balance_after_cents: Number.isFinite(balance) ? balance : null,
        kind: classifyMovement(description, direction),
        raw: { layout, line: i + 1 },
        ...ids,
      });
    } else {
      if (line[0] !== "1") continue;
      const date = parseDateToIso(line.slice(110, 116));
      const cents = Number(line.slice(152, 165));
      if (!date || !Number.isFinite(cents) || cents === 0) {
        errors.push(`Linha ${i + 1}: registro tipo 1 com data/valor inválido.`);
        continue;
      }
      const description = `${line.slice(146, 152)} ${line.slice(152, 164)}`.trim() || "Movimento CNAB 400";
      const direction: "credit" | "debit" = line[0] === "1" && line[108] === "D" ? "debit" : cents < 0 ? "debit" : "credit";
      const ids = extractIdentifiers(`${description} ${line.slice(165, 180)}`);
      movements.push({
        external_id: line.slice(165, 170).trim(),
        date,
        amount_cents: Math.abs(cents),
        direction,
        description: description.slice(0, 300),
        document: line.slice(165, 170).replace(/\D/g, "").slice(0, 20),
        bank_reference: line.slice(170, 180).trim().slice(0, 80),
        balance_after_cents: null,
        kind: classifyMovement(description, direction),
        raw: { layout, line: i + 1 },
        ...ids,
      });
    }
  }
  return {
    format: "cnab",
    movements,
    errors,
    layout,
    bank_code: bank.code,
    bank_name: bank.name,
    purpose,
    line_errors: lineErrors,
  };
}

/** Detecta o formato pelo conteúdo e delega ao parser correto. */
export function parseStatement(content: string, hint?: string): ParseResult {
  const head = content.slice(0, 4000).toUpperCase();
  const h = String(hint ?? "").toLowerCase();
  if (h === "ofx" || head.includes("<OFX") || head.includes("<STMTTRN>")) return parseOfx(content);
  if (h === "cnab" || /^\s*[0-9]{240,}/m.test(content)) return parseCnab(content);
  return parseCsv(content);
}
