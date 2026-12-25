import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, TrendingUp } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { pspApi, type PspDashboard } from "@/services/psp";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

function fmtDateTime(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
}

export const PspDashboardTab: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<PspDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await pspApi.dashboard());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar dashboard multi-PSP.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sync(recordId: string) {
    setBusy(true);
    try {
      const res = await pspApi.sync(recordId);
      notify(`Consulta ao PSP concluída: status ${String(res["status"] ?? "")}.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao consultar PSP.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading || !data) return <div className="cf-card p-6 h-64 animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Valor bruto recebido" value={formatCurrencyBRL(data.totals.gross_cents)} tone="good" />
        <StatCard label="Taxas" value={formatCurrencyBRL(data.totals.fee_cents)} hint={data.totals.fee_estimated_cents > 0 ? `${formatCurrencyBRL(data.totals.fee_estimated_cents)} estimados` : "Informadas pelo PSP"} />
        <StatCard label="Valor líquido" value={formatCurrencyBRL(data.totals.net_cents)} />
        <StatCard label="Aprovações / falhas" value={`${data.totals.paid_count} / ${data.totals.failed_count}`} hint={`${data.totals.pending_count} pendente(s)`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="cf-card p-5">
          <h3 className="font-display font-bold text-base flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4" /> Recebimentos por PSP
          </h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="pb-2 pr-3">PSP</th>
                <th className="pb-2 pr-3">Bruto</th>
                <th className="pb-2 pr-3">Taxas</th>
                <th className="pb-2 pr-3">Líquido</th>
                <th className="pb-2 pr-3">Aprovação</th>
              </tr>
            </thead>
            <tbody>
              {data.by_psp.map((p) => (
                <tr key={p.psp_key} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 pr-3 font-semibold">{p.psp_key}</td>
                  <td className="py-2 pr-3 font-mono-num">{formatCurrencyBRL(p.gross_cents)}</td>
                  <td className="py-2 pr-3 font-mono-num">{formatCurrencyBRL(p.fee_cents)}</td>
                  <td className="py-2 pr-3 font-mono-num">{formatCurrencyBRL(p.net_cents)}</td>
                  <td className="py-2 font-mono-num">{p.approval_rate_pct !== null ? `${p.approval_rate_pct}%` : "—"}</td>
                </tr>
              ))}
              {data.by_psp.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-3" style={{ color: "var(--ink-3)" }}>
                    Nenhuma cobrança multi-PSP registrada ainda.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>

        <section className="cf-card p-5">
          <h3 className="font-display font-bold text-base mb-3">Por meio de pagamento</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="pb-2 pr-3">Meio</th>
                <th className="pb-2 pr-3">Cobranças</th>
                <th className="pb-2 pr-3">Pagas</th>
                <th className="pb-2">Valor</th>
              </tr>
            </thead>
            <tbody>
              {data.by_method.map((m) => (
                <tr key={m.method} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 pr-3 font-semibold">{m.method}</td>
                  <td className="py-2 pr-3 font-mono-num">{m.count}</td>
                  <td className="py-2 pr-3 font-mono-num">{m.paid_count}</td>
                  <td className="py-2 font-mono-num">{formatCurrencyBRL(m.gross_cents)}</td>
                </tr>
              ))}
              {data.by_method.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-3" style={{ color: "var(--ink-3)" }}>
                    Sem dados.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>
      </div>

      <section className="cf-card p-5 overflow-x-auto">
        <h3 className="font-display font-bold text-base mb-3">Cobranças recentes</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left" style={{ color: "var(--ink-3)" }}>
              <th className="pb-2 pr-3">Data</th>
              <th className="pb-2 pr-3">PSP</th>
              <th className="pb-2 pr-3">Meio</th>
              <th className="pb-2 pr-3">Status</th>
              <th className="pb-2 pr-3">Valor</th>
              <th className="pb-2 pr-3">Taxa</th>
              <th className="pb-2 pr-3">Líquido</th>
              <th className="pb-2">Ação</th>
            </tr>
          </thead>
          <tbody>
            {data.recent.map((r) => (
              <tr key={String(r["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(r["created_at"])}</td>
                <td className="py-1.5 pr-3">{String(r["psp_key"] ?? "")}</td>
                <td className="py-1.5 pr-3">{String(r["method"] ?? "")}</td>
                <td className="py-1.5 pr-3">{String(r["status"] ?? "")}</td>
                <td className="py-1.5 pr-3 font-mono-num">{formatCurrencyBRL(Number(r["amount_cents"] ?? 0))}</td>
                <td className="py-1.5 pr-3 font-mono-num">
                  {r["fee_cents"] !== null && r["fee_cents"] !== undefined ? formatCurrencyBRL(Number(r["fee_cents"])) : "—"}
                </td>
                <td className="py-1.5 pr-3 font-mono-num">
                  {r["net_amount_cents"] !== null && r["net_amount_cents"] !== undefined
                    ? formatCurrencyBRL(Number(r["net_amount_cents"]))
                    : "—"}
                </td>
                <td className="py-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void sync(String(r["id"]))}
                    className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                  >
                    <RefreshCw className="w-3 h-3" /> Consultar
                  </button>
                </td>
              </tr>
            ))}
            {data.recent.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-3" style={{ color: "var(--ink-3)" }}>
                  Nenhuma cobrança multi-PSP registrada.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </div>
  );
};
