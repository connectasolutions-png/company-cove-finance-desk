import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type ReportsPayload } from "@/services/advanced";
import { EmptyState, PageHeader, StatCard, Tabs } from "@/components/advanced/PageHeader";
import { CashflowPanel } from "@/components/advanced/CashflowPanel";
import { ReportSchedulesPanel } from "@/components/reports/ReportSchedulesPanel";
import { downloadPdf, downloadXlsx } from "@/utils/exportFiles";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

const REPORT_TABS = [
  { key: "cashflow", label: "Fluxo de caixa e DRE" },
  { key: "receipts", label: "Recebimentos" },
  { key: "delinquency", label: "Inadimplência" },
  { key: "charges", label: "Cobranças" },
  { key: "clients", label: "Clientes" },
  { key: "contracts", label: "Contratos" },
  { key: "expenses", label: "Despesas" },
  { key: "ruler", label: "Régua de cobrança" },
  { key: "messages", label: "Mensagens enviadas" },
  { key: "subscription", label: "Assinatura e utilização" },
  { key: "auto", label: "Relatórios automáticos" },
];

const EXPORT_KIND: Record<string, string> = {
  cashflow: "cashflow",
  receipts: "receipts",
  delinquency: "delinquency",
  expenses: "expenses",
  charges: "receipts",
  clients: "receipts",
  contracts: "receipts",
  ruler: "cashflow",
  messages: "cashflow",
  subscription: "dre",
};

function ReportsPage() {
  const { notify } = useApp();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 89);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [tab, setTab] = useState("cashflow");
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.reports.get(from, to);
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar relatórios.", "bad");
    } finally {
      setLoading(false);
    }
  }, [from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function exportReport(format: "pdf" | "xlsx") {
    setExporting(true);
    try {
      const kind = EXPORT_KIND[tab] ?? "receipts";
      const res = await advancedApi.reports.exportRows(kind, from, to);
      const label = REPORT_TABS.find((t) => t.key === tab)?.label ?? "Relatório";
      const filename = `connect-finance-${kind}-${from}_a_${to}`;
      if (format === "xlsx") {
        downloadXlsx(filename, label, res.rows);
      } else {
        downloadPdf(filename, `Connect Finance · ${label}`, `Período: ${from} a ${to}`, res.rows);
      }
      notify(`Relatório exportado em ${format.toUpperCase()}.`, "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao exportar relatório.", "bad");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Relatórios gerenciais"
        title="Relatórios, fluxo de caixa e DRE"
        description="Relatórios com dados reais da empresa no período selecionado, com exportação em PDF e XLSX. A DRE exibida é gerencial e não substitui as demonstrações contábeis oficiais."
        actions={
          <>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void exportReport("pdf")}
              className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar PDF
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void exportReport("xlsx")}
              className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Exportar XLSX
            </button>
          </>
        }
      />

      <div className="cf-card p-4 flex flex-wrap items-end gap-3 text-xs">
        <label className="block space-y-1">
          <span style={{ color: "var(--ink-2)" }}>De</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="cf-input px-3 py-2" />
        </label>
        <label className="block space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Até</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="cf-input px-3 py-2" />
        </label>
        <button
          type="button"
          onClick={() => void load()}
          className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Atualizar
        </button>
      </div>

      <Tabs tabs={REPORT_TABS} active={tab} onChange={setTab} />

      {tab === "auto" ? (
        <ReportSchedulesPanel />
      ) : loading || !data ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          {tab === "cashflow" ? (
            <CashflowPanel data={{ cashflow: data.cashflow, dre: data.dre }} />
          ) : null}

          {tab === "receipts" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <StatCard label="Cobranças recebidas" value={String(data.receipts.count)} tone="good" />
                <StatCard label="Total recebido" value={formatCurrencyBRL(data.receipts.total_cents)} tone="good" />
                <StatCard label="Ticket médio" value={formatCurrencyBRL(data.receipts.count > 0 ? Math.round(data.receipts.total_cents / data.receipts.count) : 0)} />
              </div>
              <div className="cf-card p-5 overflow-x-auto">
                {data.receipts.items.length === 0 ? (
                  <EmptyState
                    title="Nenhum recebimento no período"
                    hint="Amplie o período ou registre cobranças pagas para ver os recebimentos aqui."
                    action={
                      <Link to="/cobrancas" className="cf-btn-primary px-4 py-2 text-xs">
                        Ir para cobranças
                      </Link>
                    }
                  />
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                        <th className="py-2">Cobrança</th>
                        <th className="py-2">Cliente</th>
                        <th className="py-2">Vencimento</th>
                        <th className="py-2">Pago em</th>
                        <th className="py-2 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.receipts.items.map((r) => (
                        <tr key={r.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                          <td className="py-2 font-semibold">{r.charge_code}</td>
                          <td className="py-2">{r.client_name || "—"}</td>
                          <td className="py-2">{formatDateBR(r.due_date)}</td>
                          <td className="py-2">{r.paid_at ? formatDateBR(r.paid_at) : "—"}</td>
                          <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(r.amount_cents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : null}

          {tab === "delinquency" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <StatCard label="Cobranças vencidas" value={String(data.delinquency.overdue_count)} tone="bad" />
                <StatCard label="Valor vencido" value={formatCurrencyBRL(data.delinquency.overdue_cents)} tone="bad" />
                <StatCard label="Índice de inadimplência" value={`${data.delinquency.delinquency_rate_pct}%`} tone="warn" />
              </div>
              <div className="cf-card p-5 overflow-x-auto">
                {data.delinquency.items.length === 0 ? (
                  <EmptyState
                    title="Nenhuma cobrança vencida"
                    hint="Ótimo sinal: não há cobranças em atraso no período selecionado."
                    action={
                      <Link to="/cobrancas" className="cf-btn-secondary px-4 py-2 text-xs">
                        Ver cobranças
                      </Link>
                    }
                  />
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                        <th className="py-2">Cobrança</th>
                        <th className="py-2">Cliente</th>
                        <th className="py-2">Vencimento</th>
                        <th className="py-2 text-right">Valor</th>
                        <th className="py-2 text-right">Em aberto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.delinquency.items.map((r) => (
                        <tr key={r.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                          <td className="py-2 font-semibold">{r.charge_code}</td>
                          <td className="py-2">{r.client_name || "—"}</td>
                          <td className="py-2">{formatDateBR(r.due_date)}</td>
                          <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(r.amount_cents)}</td>
                          <td className="py-2 text-right font-mono-num" style={{ color: "var(--bad)" }}>
                            {formatCurrencyBRL(Math.max(0, r.amount_cents - r.paid_amount_cents))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : null}

          {tab === "charges" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="Total de cobranças" value={String(data.charges.total)} />
                <StatCard label="Em aberto" value={formatCurrencyBRL(data.charges.open_cents)} tone="warn" />
                <StatCard label="Pagas" value={String(data.charges.paid_count)} tone="good" />
                <StatCard label="Canceladas" value={String(data.charges.cancelled_count)} />
              </div>
              <div className="cf-card p-5">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Situação</th>
                      <th className="py-2 text-right">Quantidade</th>
                      <th className="py-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.charges.by_status.map((s) => (
                      <tr key={s.status} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 font-semibold">{s.status}</td>
                        <td className="py-2 text-right font-mono-num">{s.count}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(s.amount_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === "clients" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="Clientes cadastrados" value={String(data.clients.total)} />
                <StatCard label="Ativos" value={String(data.clients.active)} tone="good" />
                <StatCard label="Inadimplentes" value={String(data.clients.delinquent)} tone="bad" />
                <StatCard label="Inativos" value={String(data.clients.inactive)} />
              </div>
              <div className="cf-card p-5 overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Cliente</th>
                      <th className="py-2">Situação</th>
                      <th className="py-2 text-right">Cobrado</th>
                      <th className="py-2 text-right">Pago</th>
                      <th className="py-2 text-right">Em aberto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.clients.items.map((c) => (
                      <tr key={c.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 font-semibold">{c.name}</td>
                        <td className="py-2">{c.status}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(c.total_billed_cents)}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(c.total_paid_cents)}</td>
                        <td className="py-2 text-right font-mono-num" style={{ color: "var(--warn)" }}>
                          {formatCurrencyBRL(Math.max(0, c.total_billed_cents - c.total_paid_cents))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === "contracts" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <StatCard label="Contratos" value={String(data.contracts.total)} />
                <StatCard label="Ativos" value={String(data.contracts.active)} tone="good" />
                <StatCard label="Receita recorrente média (MRR)" value={formatCurrencyBRL(data.contracts.mrr_cents)} tone="info" />
              </div>
              <div className="cf-card p-5 overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Contrato</th>
                      <th className="py-2">Cliente</th>
                      <th className="py-2">Periodicidade</th>
                      <th className="py-2">Próxima cobrança</th>
                      <th className="py-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.contracts.items.map((c) => (
                      <tr key={c.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 font-semibold">{c.name}</td>
                        <td className="py-2">{c.client_name || "—"}</td>
                        <td className="py-2">{c.periodicity}</td>
                        <td className="py-2">{c.next_billing_date ? formatDateBR(c.next_billing_date) : "—"}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(c.amount_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === "expenses" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <StatCard label="Despesas pagas no período" value={formatCurrencyBRL(data.expenses.total_cents)} tone="bad" />
                <StatCard label="Despesas pendentes" value={formatCurrencyBRL(data.expenses.pending_cents)} tone="warn" />
                <StatCard label="Lançamentos" value={String(data.expenses.items.length)} />
              </div>
              <div className="cf-card p-5 overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Descrição</th>
                      <th className="py-2">Fornecedor</th>
                      <th className="py-2">Categoria</th>
                      <th className="py-2">Vencimento</th>
                      <th className="py-2 text-right">Valor</th>
                      <th className="py-2">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.expenses.items.map((p) => (
                      <tr key={p.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 font-semibold">{p.description}</td>
                        <td className="py-2">{p.supplier_name || "—"}</td>
                        <td className="py-2">{p.category}</td>
                        <td className="py-2">{formatDateBR(p.due_date)}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(p.amount_cents)}</td>
                        <td className="py-2">{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === "ruler" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <StatCard label="Mensagens enviadas" value={String(data.collection_ruler.sent)} tone="good" />
                <StatCard label="Falhas" value={String(data.collection_ruler.failed)} tone="bad" />
                <StatCard label="Taxa de sucesso" value={`${data.collection_ruler.success_rate_pct}%`} tone="info" />
              </div>
              <div className="cf-card p-5 overflow-x-auto">
                {data.collection_ruler.by_template.length === 0 ? (
                  <EmptyState
                    title="Nenhum agendamento da régua ainda"
                    hint="Ative a régua automática em Mensagens para que os lembretes sejam agendados."
                    action={
                      <Link to="/mensagens" className="cf-btn-primary px-4 py-2 text-xs">
                        Configurar régua
                      </Link>
                    }
                  />
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                        <th className="py-2">Modelo</th>
                        <th className="py-2 text-right">Enviadas</th>
                        <th className="py-2 text-right">Falhas</th>
                        <th className="py-2 text-right">Pendentes</th>
                        <th className="py-2 text-right">Canceladas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.collection_ruler.by_template.map((t) => (
                        <tr key={t.template_key} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                          <td className="py-2 font-semibold">{t.template_key}</td>
                          <td className="py-2 text-right font-mono-num">{t.sent}</td>
                          <td className="py-2 text-right font-mono-num">{t.failed}</td>
                          <td className="py-2 text-right font-mono-num">{t.pending}</td>
                          <td className="py-2 text-right font-mono-num">{t.cancelled}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : null}

          {tab === "messages" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <StatCard label="Mensagens no período" value={String(data.messages.total)} />
                <StatCard label="Enviadas" value={String(data.messages.sent)} tone="good" />
                <StatCard label="Falhas" value={String(data.messages.failed)} tone="bad" />
              </div>
              <div className="cf-card p-5">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Evento</th>
                      <th className="py-2 text-right">Quantidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.messages.by_event.map((e) => (
                      <tr key={e.event_type} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 font-semibold">{e.event_type}</td>
                        <td className="py-2 text-right font-mono-num">{e.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === "subscription" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="Plano atual" value={data.subscription.plan_name} tone="info" />
                <StatCard label="Situação" value={data.subscription.status} />
                <StatCard label="Membros na empresa" value={String(data.subscription.members)} />
                <StatCard
                  label="Vigência"
                  value={data.subscription.ends_at ? formatDateBR(data.subscription.ends_at) : "Sem vencimento"}
                  hint={data.subscription.starts_at ? `Início ${formatDateBR(data.subscription.starts_at)}` : undefined}
                />
              </div>
              <div className="cf-card p-5 text-xs space-y-1" style={{ color: "var(--ink-2)" }}>
                <p className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--ink)" }}>
                  <BarChart3 className="w-4 h-4" />
                  Utilização dos planos
                </p>
                <p>
                  Cobranças em aberto: {data.charges.open_count} · Clientes ativos: {data.clients.active} ·
                  Contratos ativos: {data.contracts.active} · Mensagens enviadas no período: {data.messages.sent}
                </p>
                <p>
                  Consulte os limites contratados e o histórico de pagamentos em Minha Assinatura.
                </p>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export const Route = createFileRoute("/relatorios")({
  component: () => (
    <FeatureGate featureKey="fin_reports_advanced">
      <ReportsPage />
    </FeatureGate>
  ),
});
