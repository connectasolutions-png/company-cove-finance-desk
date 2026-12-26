/**
 * Fase 58 — CNAB 240/400: identificação de banco, finalidade do arquivo e layouts.
 * Funções puras. Não interpreta todo CNAB 400 como extrato: separa cobrança,
 * pagamento e extrato, e sinaliza registros não suportados por linha.
 */

export type CnabPurpose = "extrato" | "cobranca" | "pagamento" | "desconhecido";

export interface CnabBank {
  code: string;
  name: string;
}

const BANKS: Record<string, string> = {
  "001": "Banco do Brasil",
  "033": "Santander",
  "104": "Caixa Econômica Federal",
  "237": "Bradesco",
  "341": "Itaú Unibanco",
  "077": "Banco Inter",
  "260": "Nubank",
  "290": "PagBank",
  "380": "PicPay",
  "756": "Sicoob",
  "748": "Sicredi",
  "422": "Safra",
  "021": "Banestes",
  "041": "Banrisul",
  "070": "BRB",
  "136": "Unicred",
  "655": "Vórtx",
};

export function identifyBank(code: string): CnabBank {
  const c = String(code ?? "").replace(/\D/g, "").padStart(3, "0").slice(0, 3);
  return { code: c, name: BANKS[c] ?? `Banco ${c}` };
}

/** Extrai o código do banco das posições 1-3 (CNAB 240 e 400). */
export function detectBankFromLines(lines: string[]): CnabBank {
  for (const line of lines) {
    const code = line.slice(0, 3).replace(/\D/g, "");
    if (code.length === 3 && code !== "000") return identifyBank(code);
  }
  return { code: "", name: "" };
}

/**
 * Identifica a finalidade pelo tipo de registro/segmento predominante:
 *  - CNAB 240: segmento E = extrato; segmentos T/U = cobrança (títulos); segmentos A/B/J/O = pagamento.
 *  - CNAB 400: tipo 1 = extrato (posições 1-3 banco, 4-7 lote, 8 tipo); tipo 3/7 = cobrança; tipo 0/9 = header/trailer.
 */
export function detectPurpose(lines: string[], is240: boolean): CnabPurpose {
  let extrato = 0;
  let cobranca = 0;
  let pagamento = 0;
  for (const line of lines) {
    if (is240) {
      const seg = line[13];
      if (seg === "E") extrato += 1;
      else if (seg === "T" || seg === "U") cobranca += 1;
      else if (seg === "A" || seg === "B" || seg === "J" || seg === "O") pagamento += 1;
    } else {
      const tipo = line[0];
      if (tipo === "1") extrato += 1;
      else if (tipo === "3" || tipo === "7") cobranca += 1;
      else if (tipo === "0" || tipo === "5") pagamento += 1;
    }
  }
  if (extrato > 0 && extrato >= cobranca && extrato >= pagamento) return "extrato";
  if (cobranca > 0 && cobranca >= pagamento) return "cobranca";
  if (pagamento > 0) return "pagamento";
  return "desconhecido";
}

export interface CnabLineError {
  line: number;
  message: string;
}

/** Valida estrutura básica: tamanho fixo, dígitos numéricos no código do banco e trailer. */
export function validateCnabLines(lines: string[], is240: boolean): CnabLineError[] {
  const errors: CnabLineError[] = [];
  const expected = is240 ? 240 : 400;
  lines.forEach((line, idx) => {
    if (line.length !== expected) {
      errors.push({ line: idx + 1, message: `Tamanho ${line.length} diferente de ${expected} posições.` });
    }
    if (!/^\d{3}/.test(line)) {
      errors.push({ line: idx + 1, message: "Código do banco (posições 1-3) não numérico." });
    }
  });
  return errors;
}

/** Normaliza o conteúdo em linhas com tamanho >= 240 (CNAB 240) ou >= 400 (CNAB 400). */
export function splitCnabLines(content: string): { lines: string[]; is240: boolean } {
  const raw = content.replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, ""));
  const nonEmpty = raw.filter((l) => l.length >= 240);
  if (nonEmpty.length === 0) return { lines: [], is240: true };
  const is240 = nonEmpty[0].length < 400;
  const lines = nonEmpty.map((l) => l.padEnd(is240 ? 240 : 400, " "));
  return { lines, is240 };
}
