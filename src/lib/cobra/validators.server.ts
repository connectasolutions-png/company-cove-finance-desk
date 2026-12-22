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

export function maskCpfDisplay(input: string): string {
  const d = (input ?? "").replace(/\D/g, "");
  if (d.length !== 11) return "";
  return `${d.slice(0, 3)}.***.***-${d.slice(9)}`;
}

export function validateSafeExternalUrl(rawUrl: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = (rawUrl ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) {
    return { valid: false, normalized: "", error: "Informe a URL da Evolution API." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalized: "",
      error: "URL inválida. Use https://seu-servidor-evolution.com",
    };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      normalized: "",
      error: "Apenas protocolos http:// ou https:// são permitidos.",
    };
  }
  const host = parsed.hostname.toLowerCase();
  const isPrivateHost =
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^fc00:/i.test(host) ||
    /^fe80:/i.test(host);

  if (isPrivateHost) {
    return {
      valid: false,
      normalized: "",
      error: "Endereços locais ou redes privadas não são permitidos na URL externa.",
    };
  }
  return { valid: true, normalized: parsed.toString().replace(/\/+$/, "") };
}

export function formatCurrencyBRL(cents: number): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function normalizeTemplateNewlines(template: string): string {
  return (template ?? "").replace(/\\r\\n|\\n/g, "\n");
}

export function renderTemplate(template: string, vars: Record<string, string>): string {
  return normalizeTemplateNewlines(template).replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? "");
}

export interface AntiBanSettings {
  antiban_enabled: boolean;
  delay_min_sec: number;
  delay_max_sec: number;
  batch_size: number;
  batch_pause_sec: number;
  hourly_limit: number;
  daily_limit: number;
  quiet_hours_enabled: boolean;
  quiet_start_hour: number;
  quiet_end_hour: number;
  simulate_typing: boolean;
  spintax_enabled: boolean;
  dedup_window_hours: number;
}

export function clampAntiBanSettings(raw: Partial<AntiBanSettings>): AntiBanSettings {
  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  const delayMin = clamp(raw.delay_min_sec, 2, 60, 8);
  const delayMax = clamp(raw.delay_max_sec, delayMin, 120, Math.max(delayMin, 18));
  const hourly = clamp(raw.hourly_limit, 5, 200, 35);
  const daily = clamp(raw.daily_limit, hourly, 1000, Math.max(hourly, 120));

  return {
    antiban_enabled: raw.antiban_enabled !== false,
    delay_min_sec: delayMin,
    delay_max_sec: delayMax,
    batch_size: clamp(raw.batch_size, 3, 50, 10),
    batch_pause_sec: clamp(raw.batch_pause_sec, 10, 300, 45),
    hourly_limit: hourly,
    daily_limit: daily,
    quiet_hours_enabled: raw.quiet_hours_enabled !== false,
    quiet_start_hour: clamp(raw.quiet_start_hour, 0, 23, 22),
    quiet_end_hour: clamp(raw.quiet_end_hour, 0, 23, 8),
    simulate_typing: raw.simulate_typing !== false,
    spintax_enabled: raw.spintax_enabled !== false,
    dedup_window_hours: clamp(raw.dedup_window_hours, 0, 168, 24),
  };
}

export function computeTypingDelayMs(text: string): number {
  return Math.min(4500, Math.max(1200, Math.round(1000 + text.trim().length * 28)));
}

export function resolveSpintax(template: string): string {
  let result = template;
  const rx = /\{([^{}]+)\}/g;
  let guard = 0;
  while (rx.test(result) && guard < 8) {
    guard += 1;
    result = result.replace(rx, (full, inner: string) => {
      if (!inner.includes("|")) return full;
      const options = inner
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      if (!options.length) return "";
      return options[Math.min(options.length - 1, Math.floor(Math.random() * options.length))];
    });
  }
  return result;
}

export function isWithinQuietHours(
  currentHour: number,
  startHour: number,
  endHour: number,
): boolean {
  if (startHour === endHour) return false;
  return startHour > endHour
    ? currentHour >= startHour || currentHour < endHour
    : currentHour >= startHour && currentHour < endHour;
}

export function getBrasiliaHour(now = new Date()): number {
  const utcHour = now.getUTCHours();
  return (utcHour + 24 - 3) % 24;
}

export function evaluateAntiBanGuard(params: {
  settings: AntiBanSettings;
  isBulk: boolean;
  sentLastHour: number;
  sentToday: number;
  alreadySentRecently: boolean;
  currentHourBrt?: number;
}): { allowed: boolean; reason?: string } {
  const { settings } = params;
  if (!settings.antiban_enabled) return { allowed: true };

  if (params.sentLastHour >= settings.hourly_limit) {
    return {
      allowed: false,
      reason: `Limite por hora atingido (${params.sentLastHour}/${settings.hourly_limit}). Aguarde a próxima janela.`,
    };
  }
  if (params.sentToday >= settings.daily_limit) {
    return {
      allowed: false,
      reason: `Limite diário atingido (${params.sentToday}/${settings.daily_limit}). Retome após 24h.`,
    };
  }
  if (params.isBulk && settings.quiet_hours_enabled) {
    const hour = params.currentHourBrt ?? getBrasiliaHour();
    if (isWithinQuietHours(hour, settings.quiet_start_hour, settings.quiet_end_hour)) {
      return {
        allowed: false,
        reason: `Horário de descanso ativo (${settings.quiet_start_hour}h às ${settings.quiet_end_hour}h BRT). Disparos em massa pausados.`,
      };
    }
  }
  if (params.isBulk && settings.dedup_window_hours > 0 && params.alreadySentRecently) {
    return {
      allowed: false,
      reason: `Contato já recebeu disparo em massa nas últimas ${settings.dedup_window_hours}h (deduplicação Anti-Ban).`,
    };
  }
  return { allowed: true };
}
