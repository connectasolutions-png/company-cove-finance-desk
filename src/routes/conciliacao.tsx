import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { lazy, useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Link2, RefreshCw, Scale, Unlink } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type ReconciliationPayload } from "@/services/advanced";
import { EmptyState, PageHeader, StatCard } from "@/components/advanced/PageHeader";
import { LazyBoundary } from "@/components/LazyPanel";

// Etapa 76 — painéis pesados carregados sob demanda para acelerar a primeira pintura.
const PixRobustezPanel = lazy(() =>
  import("@/components/pix/PixRobustezPanel").then((m) => ({ default: m.PixRobustezPanel })),
);
const PspCenterPanel = lazy(() =>
  import("@/components/psp/PspCenterPanel").then((m) => ({ default: m.PspCenterPanel })),
);
const BankReconciliationPanel = lazy(() =>
  import("@/components/bank/BankReconciliationPanel").then((m) => ({
    default: m.BankReconciliationPanel,
  })),
);
const FiscalPanel = lazy(() =>
  import("@/components/fiscal/FiscalPanel").then((m) => ({ default: m.FiscalPanel })),
);
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

function ReconciliationPage() {
  const { notify } = useApp();
  const [data, setData] = useState<ReconciliationPayload | null>(null);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedTx, setSelectedTx] = useState<string>("");
  const [targetCharge, setTargetCharge] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [payload, hist] = await Promise.all([
        advancedApi.reconciliation.get(),
        advancedApi.reconciliation.history(),
      ]);
      setData(payload);
      setHistory(hist);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar conciliação.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAuto() {
    setBusy(true);
    try {
      const res = await advancedApi.reconciliation.auto();
      notify(
        res.linked > 0
          ? `${res.linked} transação(ões) conciliada(s) automaticamente.`
          : "Nenhuma nova conciliação automática encontrada.",
        res.linked > 0 ? "good" : "info",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro na conciliação automática.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function linkManual() {
    if (!selectedTx || !targetCharge) {
      notify("Selecione a transação e a cobrança para conciliar.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await advancedApi.reconciliation.link(selectedTx, targetCharge, "Conciliação manual");
      notify(
        res.divergence_cents === 0
          ? "Transação conciliada sem divergência."
          : `Conciliada com divergência de ${formatCurrencyBRL(Math.abs(res.divergence_cents))}.`,
        res.divergence_cents === 0 ? "good" : "warn",
      );
      setSelectedTx("");
      setTargetCharge("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao conciliar.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function unlink(txId: string) {
    setBusy(true);
    try {
      await advancedApi.reconciliation.unlink(txId);
      notify("Vínculo removido.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao desvincular.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function markReconciled(txId: string) {
    setBusy(true);
    try {
      await advancedApi.reconciliation.markReconciled(txId, "Conferido manualmente");
      notify("Transação marcada como conferida.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao marcar conciliação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const transactions = data?.transactions ?? [];
  const charges = data?.charges ?? [];
  const unlinked = transactions.filter((t) => !t["charge_id"] && t["status"] !== "cancelled");
  const linked = transactions.filter((t) => t["charge_id"] && t["status"] !== "cancelled");

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Conciliação financeira"
        title="Conciliação de recebimentos"
        description="Associe entradas do caixa às cobranças, confira valores, identifique divergências, pagamentos parciais e duplicidades. A conciliação automática só vincula quando há forte correspondência de valor, cliente e data."
        actions={
          <button
            type="button"
            onClick={() => void runAuto()}
            disabled={busy}
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`} />
            Conciliação automática
          </button>
        }
      />

      {loading || !data ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          {/* Fase 52 — PIX robusto: conciliação automática, taxas, antifraude, disputas e configurações. */}
          <LazyBoundary label="Carregando PIX robusto...">
            <PixRobustezPanel />
          </LazyBoundary>

          {/* Fase 54 — Multi-PSP: provedores, dashboard, PIX Automático e split. */}
          <LazyBoundary label="Carregando multi-PSP...">
            <PspCenterPanel />
          </LazyBoundary>

          {/* Fase 55 — Conciliação bancária (CSV/OFX/CNAB), contas e movimentações. */}
          <LazyBoundary label="Carregando conciliação bancária...">
            <BankReconciliationPanel />
          </LazyBoundary>

          {/* Fase 55 — Emissão fiscal (Focus NFe, PlugNotas, eNotas). */}
          <LazyBoundary label="Carregando emissão fiscal...">
            <FiscalPanel />
          </LazyBoundary>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="Entradas vinculadas"
              value={String(data.summary.linked_count)}
              hint={`${data.summary.reconciled_count} conferida(s) · ${data.summary.pending_reconciliation} pendente(s)`}
            />
            <StatCard
              label="Total conciliado"
              value={formatCurrencyBRL(data.summary.total_linked_cents)}
              tone="good"
            />
            <StatCard
              label="Divergências"
              value={String(data.summary.divergence_count)}
              hint={`${data.summary.critical_count} crítica(s)`}
              tone={data.summary.critical_count > 0 ? "bad" : "default"}
            />
            <StatCard
              label="Valor divergente"
              value={formatCurrencyBRL(data.summary.divergent_cents)}
              tone={data.summary.divergent_cents > 0 ? "warn" : "default"}
            />
          </div>

          {data.divergences.length > 0 ? (
            <section className="cf-card p-5 space-y-3">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" style={{ color: "var(--warn)" }} />
                Divergências identificadas
              </h2>
              <div className="space-y-2">
                {data.divergences.map((d, i) => (
                  <div
                    key={`${d.kind}-${d.charge_id ?? d.transaction_id ?? i}`}
                    className="p-3 rounded-xl border text-xs flex flex-wrap items-start justify-between gap-2"
                    style={{
                      borderColor:
                        d.severity === "critical"
                          ? "var(--bad)"
                          : d.severity === "warn"
                            ? "var(--warn)"
                            : "var(--line)",
                      backgroundColor: "var(--card-2)",
                    }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">{d.message}</p>
                      <p className="mt-0.5" style={{ color: "var(--ink-3)" }}>
                        {d.charge_code ? `Cobrança ${d.charge_code} · ` : ""}
                        {d.client_name ? `${d.client_name} · ` : ""}
                        {d.expected_cents !== undefined
                          ? `Esperado ${formatCurrencyBRL(d.expected_cents)} · `
                          : ""}
                        {d.actual_cents !== undefined
                          ? `Encontrado ${formatCurrencyBRL(d.actual_cents)}`
                          : ""}
                      </p>
                    </div>
                    {d.transaction_id ? (
                      <button
                        type="button"
                        onClick={() => setSelectedTx(String(d.transaction_id))}
                        className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        Selecionar transação
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <div
              className="cf-card p-4 flex items-center gap-2 text-sm"
              style={{ color: "var(--good)" }}
            >
              <CheckCircle2 className="w-4 h-4" />
              Nenhuma divergência encontrada nas cobranças e entradas analisadas.
            </div>
          )}

          {data.suggestions.length > 0 ? (
            <section className="cf-card p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Sugestões de vínculo</h2>
              <div className="space-y-2">
                {data.suggestions.slice(0, 12).map((s) => (
                  <div
                    key={`${s.transaction_id}-${s.charge_id}`}
                    className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <span>
                      Cobrança <strong>{s.charge_code}</strong> · confiança {s.confidence}% ({s.reason})
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setSelectedTx(s.transaction_id);
                        setTargetCharge(s.charge_id);
                      }}
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      Usar sugestão
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Scale className="w-4 h-4" />
              Conciliação manual
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="block text-xs space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Transação de entrada</span>
                <select
                  value={selectedTx}
                  onChange={(e) => setSelectedTx(e.target.value)}
                  className="cf-input w-full px-3 py-2 text-xs"
                >
                  <option value="">Selecione…</option>
                  {unlinked.map((t) => (
                    <option key={String(t["id"])} value={String(t["id"])}>
                      {String(t["description"])} · {formatCurrencyBRL(Number(t["amount_cents"]))} ·{" "}
                      {formatDateBR(String(t["occurred_at"]))}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Cobrança</span>
                <select
                  value={targetCharge}
                  onChange={(e) => setTargetCharge(e.target.value)}
                  className="cf-input w-full px-3 py-2 text-xs"
                >
                  <option value="">Selecione…</option>
                  {charges
                    .filter((c) => c["status"] !== "cancelled")
                    .map((c) => (
                      <option key={String(c["id"])} value={String(c["id"])}>
                        {String(c["charge_code"])} · {String(c["title"])} ·{" "}
                        {formatCurrencyBRL(Number(c["amount_cents"]))}
                      </option>
                    ))}
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void linkManual()}
                  className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Conciliar
                </button>
              </div>
            </div>
          </section>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Entradas vinculadas</h2>
            {linked.length === 0 ? (
              <EmptyState title="Nenhuma entrada vinculada ainda" hint="Use a conciliação automática ou manual acima." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Descrição</th>
                      <th className="py-2">Data</th>
                      <th className="py-2 text-right">Valor</th>
                      <th className="py-2">Cobrança</th>
                      <th className="py-2">Conferência</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {linked.slice(0, 60).map((t) => {
                      const charge = charges.find((c) => c["id"] === t["charge_id"]);
                      const diff = Number(t["amount_cents"]) - Number(charge?.["amount_cents"] ?? 0);
                      return (
                        <tr key={String(t["id"])} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                          <td className="py-2">{String(t["description"])}</td>
                          <td className="py-2">{formatDateBR(String(t["occurred_at"]))}</td>
                          <td className="py-2 text-right font-mono-num">
                            {formatCurrencyBRL(Number(t["amount_cents"]))}
                          </td>
                          <td className="py-2">
                            {charge ? String(charge["charge_code"]) : "—"}
                            {charge && diff !== 0 ? (
                              <span className="ml-1" style={{ color: "var(--bad)" }}>
                                ({diff > 0 ? "+" : ""}
                                {formatCurrencyBRL(diff)})
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2">
                            {t["reconciled_at"] ? (
                              <span style={{ color: "var(--good)" }}>Conferida</span>
                            ) : (
                              <span style={{ color: "var(--warn)" }}>Pendente</span>
                            )}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            {!t["reconciled_at"] ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void markReconciled(String(t["id"]))}
                                className="cf-btn-secondary px-2 py-1 text-[11px] mr-1"
                              >
                                Conferir
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void unlink(String(t["id"]))}
                              className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                            >
                              <Unlink className="w-3 h-3" />
                              Desvincular
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Histórico de conciliação</h2>
            {history.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhum evento registrado ainda.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {history.slice(0, 30).map((h) => (
                  <li key={String(h["id"])} className="flex flex-wrap justify-between gap-2">
                    <span>
                      <strong>{String(h["action"])}</strong> ·{" "}
                      {formatCurrencyBRL(Number(h["amount_cents"] ?? 0))}
                      {Number(h["divergence_cents"] ?? 0) !== 0
                        ? ` · divergência ${formatCurrencyBRL(Number(h["divergence_cents"]))}`
                        : ""}
                    </span>
                    <span style={{ color: "var(--ink-3)" }}>
                      {new Date(String(h["created_at"])).toLocaleString("pt-BR")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export const Route = createFileRoute("/conciliacao")({
  component: () => (
    <FeatureGate featureKey="fin_reconciliation">
      <ReconciliationPage />
    </FeatureGate>
  ),
});
