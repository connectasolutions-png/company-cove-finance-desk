export type OpsAvailabilityStatus = "ok" | "degraded" | "critical";

export interface OpsEventLike {
  category?: unknown;
  severity?: unknown;
  duration_ms?: unknown;
}

export interface OpsSummary {
  counts_by_category: Record<string, number>;
  counts_by_severity: Record<string, number>;
  slow_events: OpsEventLike[];
  availability: { status: OpsAvailabilityStatus; reason: string };
}

/**
 * Consolida contagens e classifica a disponibilidade operacional a partir dos
 * eventos da janela. Função pura — usada pela observabilidade da empresa e da
 * plataforma para manter o mesmo critério de classificação.
 */
export function summarizeOpsEvents(
  events: OpsEventLike[],
  signals: { webhookFailures?: number; overdueMessages?: number } = {},
): OpsSummary {
  const countsByCategory: Record<string, number> = {};
  const countsBySeverity: Record<string, number> = {};
  for (const e of events) {
    const cat = String(e.category ?? "system");
    const sev = String(e.severity ?? "info");
    countsByCategory[cat] = (countsByCategory[cat] ?? 0) + 1;
    countsBySeverity[sev] = (countsBySeverity[sev] ?? 0) + 1;
  }
  const slow = events
    .filter((e) => Number(e.duration_ms ?? 0) >= 1500)
    .sort((a, b) => Number(b.duration_ms ?? 0) - Number(a.duration_ms ?? 0))
    .slice(0, 10);

  const critical = countsBySeverity["critical"] ?? 0;
  const errors = countsBySeverity["error"] ?? 0;
  const webhookFailures = Math.max(0, Number(signals.webhookFailures ?? 0));
  const overdueMessages = Math.max(0, Number(signals.overdueMessages ?? 0));

  const status: OpsAvailabilityStatus =
    critical > 0 ? "critical" : errors > 0 || webhookFailures > 0 || overdueMessages > 0 ? "degraded" : "ok";
  const reason =
    status === "ok"
      ? "Nenhum incidente relevante na janela analisada."
      : status === "critical"
        ? `${critical} evento(s) crítico(s) registrado(s) na janela.`
        : "Há falhas de webhook, mensagens vencidas ou erros registrados na janela.";

  return {
    counts_by_category: countsByCategory,
    counts_by_severity: countsBySeverity,
    slow_events: slow,
    availability: { status, reason },
  };
}
