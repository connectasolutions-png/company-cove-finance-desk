const VALID_BR_DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43,
  44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77,
  79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export interface PhoneSanitizeResult {
  valid: boolean;
  sanitized: string | null;
  error?: string;
}

export function sanitizePhoneNumber(input: string | null | undefined): PhoneSanitizeResult {
  if (!input || typeof input !== "string") {
    return { valid: false, sanitized: null, error: "Número de telefone não informado." };
  }
  const digits = input.replace(/\D/g, "");
  if (!digits) {
    return {
      valid: false,
      sanitized: null,
      error: "Número inválido: informe dígitos no formato brasileiro.",
    };
  }
  let normalized = digits;
  if (normalized.length === 10 || normalized.length === 11) {
    normalized = `55${normalized}`;
  }
  if (normalized.length !== 12 && normalized.length !== 13) {
    return {
      valid: false,
      sanitized: null,
      error: "Formato inválido. Use DDD + número (10 ou 11 dígitos) ou +55 + DDD + número.",
    };
  }
  if (!normalized.startsWith("55")) {
    return {
      valid: false,
      sanitized: null,
      error: "Apenas números brasileiros (DDI +55) são aceitos.",
    };
  }
  const ddd = Number(normalized.slice(2, 4));
  if (!VALID_BR_DDDS.has(ddd)) {
    return {
      valid: false,
      sanitized: null,
      error: `DDD ${normalized.slice(2, 4)} inválido no padrão brasileiro.`,
    };
  }
  const subscriber = normalized.slice(4);
  if (subscriber.length === 9 && !subscriber.startsWith("9")) {
    return { valid: false, sanitized: null, error: "Celulares de 9 dígitos devem iniciar com 9." };
  }
  if (/^(\d)\1+$/.test(subscriber)) {
    return { valid: false, sanitized: null, error: "Número inválido (sequência repetida)." };
  }
  return { valid: true, sanitized: normalized };
}

export function formatPhoneBR(sanitized: string | null | undefined): string {
  if (!sanitized) return "—";
  const d = sanitized.replace(/\D/g, "");
  if (d.length === 13 && d.startsWith("55")) {
    return `+55 (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
  }
  if (d.length === 12 && d.startsWith("55")) {
    return `+55 (${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`;
  }
  return sanitized;
}

export function isValidCpf(input: string): boolean {
  const digits = (input ?? "").replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  if (rev !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  return rev === Number(digits[10]);
}

/** Validação de CNPJ (14 dígitos, módulo 11) — Etapa 20. */
export function isValidCnpj(input: string): boolean {
  const digits = (input ?? "").replace(/\D/g, "");
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (len: number): number => {
    let weight = len - 7;
    let sum = 0;
    for (let i = 0; i < len; i++) {
      sum += Number(digits[i]) * weight;
      weight -= 1;
      if (weight < 2) weight = 9;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return calc(12) === Number(digits[12]) && calc(13) === Number(digits[13]);
}

export function formatCnpjInput(input: string): string {
  const d = (input ?? "").replace(/\D/g, "").slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export function formatCpfInput(input: string): string {
  const d = input.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function splitFullName(fullName: string): {
  firstName: string;
  lastName: string;
  valid: boolean;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    return { firstName: parts[0] ?? "", lastName: "", valid: false };
  }
  return { firstName: parts[0], lastName: parts.slice(1).join(" "), valid: true };
}

export function formatCurrencyBRL(cents: number): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export function parseCurrencyToCents(input: string): number {
  const clean = (input ?? "").replace(/[^\d,.-]/g, "").trim();
  if (!clean) return 0;
  // Suporta "1.250,50" e "1250.50"
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function isSafeBase64Image(b64: string | null | undefined): boolean {
  if (!b64 || typeof b64 !== "string") return false;
  const clean = b64.replace(/^data:image\/[a-z]+;base64,/i, "").trim();
  return clean.length >= 64 && /^[A-Za-z0-9+/=\r\n]+$/.test(clean);
}

export function toSafePngDataUrl(b64: string | null | undefined): string | null {
  if (!isSafeBase64Image(b64)) return null;
  const clean = (b64 as string).replace(/^data:image\/[a-z]+;base64,/i, "").trim();
  return `data:image/png;base64,${clean}`;
}

export function isSafeHttpsUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

export function formatCountdown(
  expiresAtIso: string | null | undefined,
  nowMs = Date.now(),
): {
  expired: boolean;
  label: string;
  remainingSec: number;
} {
  if (!expiresAtIso) return { expired: false, label: "30:00", remainingSec: 1800 };
  const target = new Date(expiresAtIso).getTime();
  if (Number.isNaN(target)) return { expired: false, label: "—", remainingSec: 0 };
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return { expired: true, label: "Expirado", remainingSec: 0 };
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    expired: false,
    label: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
    remainingSec: diffSec,
  };
}

export function translateMpStatusDetail(detail: string | null | undefined): string {
  const map: Record<string, string> = {
    pending_waiting_transfer: "Aguardando transferência PIX do pagador",
    pending_waiting_payment: "Aguardando pagamento PIX",
    accredited: "Pagamento PIX confirmado e creditado",
    expired: "QR Code PIX expirado",
    by_collector: "Cancelado pelo recebedor",
    refunded: "Pagamento estornado",
  };
  return (detail && map[detail]) || "Aguardando confirmação bancária";
}

export interface PixPayerValidationResult {
  valid: boolean;
  nameValid: boolean;
  emailValid: boolean;
  cpfValid: boolean;
  usingSavedCpf: boolean;
  cpfDigits: string;
  error?: string;
}

export function validatePixPayerInput(params: {
  payerName: string;
  payerEmail: string;
  payerCpf: string;
  hasSavedClientCpf: boolean;
  overrideSavedCpf?: boolean;
}): PixPayerValidationResult {
  const nameValid = splitFullName(params.payerName).valid;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.payerEmail.trim());
  const cpfDigits = params.payerCpf.replace(/\D/g, "");
  const shouldUseSaved =
    params.hasSavedClientCpf && !params.overrideSavedCpf && cpfDigits.length === 0;
  const cpfValid = shouldUseSaved ? true : cpfDigits.length === 11 && isValidCpf(cpfDigits);

  let error: string | undefined;
  if (!nameValid) {
    error = "Informe nome e sobrenome completos do pagador.";
  } else if (!emailValid) {
    error = "Informe um e-mail válido do pagador.";
  } else if (!cpfValid) {
    error =
      cpfDigits.length === 0
        ? "CPF do pagador é obrigatório para gerar cobrança PIX no Mercado Pago."
        : "CPF inválido. Verifique os 11 dígitos informados.";
  }

  return {
    valid: nameValid && emailValid && cpfValid,
    nameValid,
    emailValid,
    cpfValid,
    usingSavedCpf: shouldUseSaved,
    cpfDigits,
    error,
  };
}
