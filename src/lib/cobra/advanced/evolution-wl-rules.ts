/**
 * Etapa 67 — Regras puras (sem banco) da Evolution API White Label.
 * Compartilhadas entre servidor, UI e testes.
 */

export type EvolutionMode = "platform" | "own";

export type InstanceStatus =
  | "not_connected"
  | "creating"
  | "qr_pending"
  | "awaiting_scan"
  | "connecting"
  | "connected"
  | "disconnected"
  | "session_expired"
  | "error";

export const INSTANCE_STATUS_LABEL: Record<InstanceStatus, string> = {
  not_connected: "Não conectado",
  creating: "Criando instância",
  qr_pending: "Gerando QR Code",
  awaiting_scan: "Aguardando leitura",
  connecting: "Conectando",
  connected: "Conectado",
  disconnected: "Desconectado",
  session_expired: "Sessão expirada",
  error: "Erro de conexão",
};

export function normalizeEvolutionMode(raw: unknown): EvolutionMode {
  return raw === "own" ? "own" : "platform";
}

/** Traduz o estado bruto da Evolution API para o estado de interface. */
export function mapEvolutionState(raw: unknown): InstanceStatus {
  const value = String(raw ?? "").toLowerCase();
  if (value === "open" || value === "connected") return "connected";
  if (value === "connecting") return "connecting";
  if (value === "close" || value === "closed" || value === "disconnected") return "disconnected";
  if (value === "qr" || value === "qrcode") return "awaiting_scan";
  if (value === "error" || value === "failed") return "error";
  return "not_connected";
}

/** Nome de instância exclusivo e estável por empresa (isola tenants no mesmo servidor). */
export function buildInstanceName(partnerSlug: string, workspaceSlug: string, suffix: string): string {
  const clean = (v: string) =>
    String(v ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28) || "empresa";
  const tail = String(suffix ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8) || "inst";
  return `cf-${clean(partnerSlug)}-${clean(workspaceSlug)}-${tail}`.slice(0, 80);
}

export interface EvolutionLimits {
  maxInstances: number;
  maxMessagesMonth: number;
  allowOwnEvolution: boolean;
}

/** Limite 0 significa "sem teto artificial" (respeita a capacidade da infraestrutura do comprador). */
export function withinInstanceLimit(current: number, maxInstances: number): boolean {
  if (!Number.isFinite(maxInstances) || maxInstances <= 0) return true;
  return current < maxInstances;
}

export function withinMessageLimit(sentThisMonth: number, maxMessagesMonth: number): boolean {
  if (!Number.isFinite(maxMessagesMonth) || maxMessagesMonth <= 0) return true;
  return sentThisMonth < maxMessagesMonth;
}

export function canUseOwnEvolution(params: {
  mode: EvolutionMode;
  planAllowsOwn: boolean;
  licenseAllowsOwn: boolean;
}): { allowed: boolean; reason: string } {
  if (params.mode !== "own") return { allowed: true, reason: "Modo plataforma." };
  if (!params.planAllowsOwn && !params.licenseAllowsOwn) {
    return {
      allowed: false,
      reason: "A infraestrutura Evolution API própria não está incluída no plano/licença atual.",
    };
  }
  return { allowed: true, reason: "Infraestrutura própria autorizada." };
}

/** Valida URL HTTPS pública da Evolution API (sem credenciais embutidas). */
export function validateEvolutionBaseUrl(raw: unknown): { valid: boolean; normalized: string; error?: string } {
  const value = String(raw ?? "").trim();
  if (!value) return { valid: false, normalized: "", error: "Informe a URL da Evolution API." };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { valid: false, normalized: "", error: "URL inválida." };
  }
  if (url.protocol !== "https:") {
    return { valid: false, normalized: "", error: "Use uma URL HTTPS pública." };
  }
  if (url.username || url.password || url.search || url.hash) {
    return { valid: false, normalized: "", error: "A URL não pode conter credenciais ou parâmetros." };
  }
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local") ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    return { valid: false, normalized: "", error: "Informe um endereço público, não um IP privado." };
  }
  url.pathname = url.pathname.replace(/\/manager\/?$/i, "").replace(/\/+$/, "");
  return { valid: true, normalized: url.toString().replace(/\/+$/, "") };
}

/** Extrai o QR Code real retornado pela Evolution API (base64 ou código de pareamento). */
export function extractQrCode(payload: unknown): string | null {
  const obj = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const nested = (obj["qrcode"] ?? obj["qr"] ?? {}) as Record<string, unknown>;
  const candidates = [
    nested["base64"],
    nested["code"],
    obj["base64"],
    obj["code"],
    obj["pairingCode"],
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0 && c.length <= 8192) return c.trim();
  }
  return null;
}

/** Extrai o número conectado (ownerJid) quando disponível. */
export function extractPhoneNumber(payload: unknown): string {
  const obj = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const inst = (obj["instance"] ?? obj) as Record<string, unknown>;
  const raw = String(inst["owner"] ?? inst["ownerJid"] ?? inst["wuid"] ?? obj["owner"] ?? "");
  return raw.replace(/@.*$/, "").replace(/\D/g, "").slice(0, 20);
}
