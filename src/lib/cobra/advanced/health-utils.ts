/**
 * Etapa 36 — Central de saúde das integrações.
 * Utilitários puros (sem acesso a banco) compartilhados entre servidor e interface.
 */

export type HealthStatus =
  | "operational"
  | "attention"
  | "failure"
  | "not_configured"
  | "unverified";

export type HealthSeverity = "info" | "warn" | "error" | "critical";

export interface HealthComponent {
  key: string;
  label: string;
  group: string;
  status: HealthStatus;
  detail: string;
  evidence: Record<string, unknown>;
  checked_at: string;
  latency_ms?: number | null;
}

export interface HealthAlert {
  key: string;
  component: string;
  severity: HealthSeverity;
  title: string;
  detail: string;
  link: string;
}

export const HEALTH_STATUS_LABEL: Record<HealthStatus, string> = {
  operational: "Operacional",
  attention: "Atenção",
  failure: "Falha",
  not_configured: "Não configurado",
  unverified: "Não verificado",
};

const STATUS_WEIGHT: Record<HealthStatus, number> = {
  operational: 0,
  unverified: 1,
  not_configured: 1,
  attention: 2,
  failure: 3,
};

/** Retorna o estado mais grave de uma lista (falha > atenção > não verificado > operacional). */
export function worstStatus(list: HealthStatus[]): HealthStatus {
  let worst: HealthStatus = "operational";
  for (const s of list) {
    if (STATUS_WEIGHT[s] > STATUS_WEIGHT[worst]) worst = s;
  }
  return worst;
}

/**
 * Remove segredos e credenciais de mensagens de erro antes de exibir ou registrar.
 * Nunca devolve tokens, senhas, chaves de API, assinaturas ou Authorization.
 */
export function sanitizeErrorText(raw: unknown, max = 240): string {
  let text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  text = text
    .replace(/(bearer\s+)[A-Za-z0-9._\-]+/gi, "$1[oculto]")
    .replace(
      /(access[_-]?token|refresh[_-]?token|token|secret|client[_-]?secret|password|senha|api[_-]?key|apikey|authorization|x-signature)(\s*["']?\s*[:=]\s*["']?)[^\s"',&}]+/gi,
      "$1$2[oculto]",
    )
    .replace(/\b(APP_USR|TEST)-[A-Za-z0-9._\-]+/g, "[oculto]")
    .replace(/\b[A-Za-z0-9_\-]{32,}\b/g, "[oculto]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[email oculto]");
  if (text.length > max) text = `${text.slice(0, max - 1)}…`;
  return text;
}

export function minutesSince(iso: unknown, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(String(iso));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((now - t) / 60000));
}

export function daysUntilIso(iso: unknown, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(String(iso));
  if (!Number.isFinite(t)) return null;
  return Math.ceil((t - now) / 86400000);
}
