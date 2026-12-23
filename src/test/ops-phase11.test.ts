import { describe, it, expect } from "vitest";
import { summarizeOpsEvents } from "@/lib/cobra/advanced/ops-summary";

describe("Fase 11 — observabilidade operacional", () => {
  it("classifica operação normal sem eventos nem sinais", () => {
    const s = summarizeOpsEvents([]);
    expect(s.availability.status).toBe("ok");
    expect(s.counts_by_category).toEqual({});
    expect(s.slow_events).toEqual([]);
  });

  it("conta eventos por categoria e severidade", () => {
    const s = summarizeOpsEvents([
      { category: "webhook", severity: "warn", duration_ms: 120 },
      { category: "webhook", severity: "error", duration_ms: 200 },
      { category: "ai", severity: "info", duration_ms: 50 },
    ]);
    expect(s.counts_by_category["webhook"]).toBe(2);
    expect(s.counts_by_category["ai"]).toBe(1);
    expect(s.counts_by_severity["error"]).toBe(1);
    expect(s.availability.status).toBe("degraded");
  });

  it("marca crítico quando existe evento crítico", () => {
    const s = summarizeOpsEvents([{ category: "security", severity: "critical" }]);
    expect(s.availability.status).toBe("critical");
  });

  it("degrada com falhas de webhook ou mensagens vencidas mesmo sem eventos", () => {
    expect(summarizeOpsEvents([], { webhookFailures: 2 }).availability.status).toBe("degraded");
    expect(summarizeOpsEvents([], { overdueMessages: 1 }).availability.status).toBe("degraded");
  });

  it("lista apenas operações lentas (>= 1500ms) em ordem decrescente", () => {
    const s = summarizeOpsEvents([
      { category: "performance", severity: "info", duration_ms: 900 },
      { category: "performance", severity: "info", duration_ms: 3200 },
      { category: "performance", severity: "info", duration_ms: 1800 },
    ]);
    expect(s.slow_events.length).toBe(2);
    expect(Number(s.slow_events[0]?.duration_ms)).toBe(3200);
    expect(Number(s.slow_events[1]?.duration_ms)).toBe(1800);
  });
});
