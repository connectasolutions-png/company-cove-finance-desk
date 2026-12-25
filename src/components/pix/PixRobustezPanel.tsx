import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  Clock,
  FileWarning,
  Gauge,
  RefreshCw,
  Settings2,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api, type PixDashboardPayload, type PixFeeReportPayload, type PixSettingsPayload } from "@/services/api";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

type TabKey = "overview" | "reconciliation" | "fees" | "antifraud" | "disputes" | "settings";

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: "overview", label: "Visão geral", icon: <Gauge className="w-3.5 h-3.5" /> },
  { key: "reconciliation", label: "Conciliação PIX", icon: <RefreshCw className="w-3.5 h-3.5" /> },
  { key: "fees", label: "Taxas", icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { key: "antifraud", label: "Antifraude", icon: <ShieldAlert className="w-3.5 h-3.5" /> },
  { key: "disputes", label: "Disputas", icon: <FileWarning className="w-3.5 h-3.5" /> },
  { key: "settings", label: "Configurações", icon: <Settings2 className="w-3.5 h-3.5" /> },
];

const EXPIRATION_OPTIONS = [15, 30, 60, 120, 1440];

function fmtDateTime(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
}

export const PixRobustezPanel: React.FC = () => {
  const { notify } = useApp();
  const [tab, setTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dashboard, setDashboard] = useState<PixDashboardPayload | null>(null);
  const [settings, setSettings] = useState<PixSettingsPayload | null>(null);
  const [recon, setRecon] = useState<Array<Record<string, unknown>>>([]);
  const [fees, setFees] = useState<PixFeeReportPayload | null>(null);
  const [antifraud, setAntifraud] = useState<{
    blocks: Array<Record<string, unknown>>;
    alerts: Array<Record<string, unknown>>;
  }>({ blocks: [], alerts: [] });
  const [disputes, setDisputes] = useState<{
    disputes: Array<Record<string, unknown>>;
    events: Array<Record<string, unknown>>;
  }>({ disputes: [], events: [] });
  const [blockForm, setBlockForm] = useState({ target_label: "", target_key: "", reason: "" });
  const [disputeForm, setDisputeForm] = useState({ charge_id: "", amount_cents: "", reason: "", due_at: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, cfg, rec, fee, anti, disp] = await Promise.all([
        api.getPixDashboard().catch(() => null),
        api.getPixSettings().catch(() => null),
        api.listPixReconciliation().catch(() => []),
        api.getPixFeeReport().catch(() => null),
        api.getAntifraudData().catch(() => ({ blocks: [], alerts: [] })),
        api.getDisputes().catch(() => ({ disputes: [], events: [] })),
      ]);
      setDashboard(dash);
      setSettings(cfg);
      setRecon(rec);
      setFees(fee);
      setAntifraud(anti);
      setDisputes(disp);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runReconcile(chargeId?: string) {
    setBusy(true);
    try {
      const res = chargeId
        ? await api.reprocessPixReconciliation(chargeId)
        : await api.runPixReconciliation();
      notify(
        res.confirmed > 0
          ? `${res.confirmed} pagamento(s) confirmado(s) pela conciliação (${res.recovered} recuperado(s) sem webhook).`
          : res.checked > 0
            ? `${res.checked} cobrança(s) consultada(s). Nenhum pagamento novo confirmado.`
            : "Nenhuma cobrança pendente para conciliar agora.",
        res.confirmed > 0 ? "good" : "info",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro na conciliação PIX.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings() {
    if (!settings) return;
    setBusy(true);
    try {
      const saved = await api.savePixSettings(settings);
      setSettings(saved);
      notify("Configurações de PIX e antifraude salvas.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar configurações.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function createBlock() {
    if (!blockForm.target_key.trim() || !blockForm.reason.trim()) {
      notify("Informe o identificador e o motivo do bloqueio.", "warn");
      return;
    }
    setBusy(true);
    try {
      await api.createAntifraudBlock({
        scope: "client",
        target_key: blockForm.target_key.trim(),
        target_label: blockForm.target_label.trim(),
        reason: blockForm.reason.trim(),
      });
      setBlockForm({ target_label: "", target_key: "", reason: "" });
      notify("Bloqueio registrado com motivo e responsável.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar bloqueio.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function releaseBlock(id: string) {
    setBusy(true);
    try {
      await api.releaseAntifraudBlock(id, "Liberado manualmente pelo painel");
      notify("Bloqueio liberado.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao liberar bloqueio.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function reviewAlert(id: string, status: string) {
    setBusy(true);
    try {
      await api.reviewAntifraudAlert(id, status, "Revisado no painel");
      notify("Alerta atualizado.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao revisar alerta.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function saveDispute() {
    if (!disputeForm.charge_id.trim() || !disputeForm.reason.trim()) {
      notify("Informe a cobrança e o motivo da disputa.", "warn");
      return;
    }
    setBusy(true);
    try {
      await api.saveDispute({
        charge_id: disputeForm.charge_id.trim(),
        amount_cents: Math.round(Number(disputeForm.amount_cents || 0)),
        reason: disputeForm.reason.trim(),
        due_at: disputeForm.due_at || null,
        status: "open",
      });
      setDisputeForm({ charge_id: "", amount_cents: "", reason: "", due_at: "" });
      notify("Disputa registrada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar disputa.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function syncDisputes() {
    setBusy(true);
    try {
      const res = await api.syncDisputes();
      notify(
        res.imported > 0
          ? `${res.imported} disputa(s) importada(s) do Mercado Pago.`
          : "Nenhuma nova disputa encontrada no Mercado Pago.",
        res.imported > 0 ? "good" : "info",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao consultar disputas no PSP.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const totals = dashboard?.totals;

  return (
    <section className="cf-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">PIX robusto · Fase 52</p>
          <h2 className="font-display text-lg font-bold tracking-tight mt-0.5">
            Conciliação automática, taxas, antifraude e disputas
          </h2>
          <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
            Conciliação independente do webhook, com backoff exponencial, proteção contra concorrência e
            histórico financeiro imutável. Taxas oficiais do PSP separadas de estimativas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runReconcile()}
          disabled={busy}
          className="cf-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
          Conciliar PIX agora
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={tab === t.key ? "cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5" : "cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-40 rounded-xl animate-pulse" style={{ backgroundColor: "var(--card-2)" }} />
      ) : null}

      {!loading && tab === "overview" && totals ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="PIX emitidos (30d)" value={String(totals.pix_issued)} hint={`${totals.paid_count} pago(s)`} />
            <StatCard label="Total recebido" value={formatCurrencyBRL(totals.paid_cents)} tone="good" />
            <StatCard
              label="PIX pendentes"
              value={String(totals.pending_count)}
              hint={`${formatCurrencyBRL(totals.pending_cents)} em aberto`}
              tone={totals.pending_count > 0 ? "warn" : "default"}
            />
            <StatCard
              label="Expirados localmente"
              value={String(totals.expired_local_count)}
              hint="Expiração local ≠ cancelamento bancário"
            />
            <StatCard
              label="Recuperados automaticamente"
              value={String(totals.recovered_automatically)}
              hint="Pagamentos sem webhook confirmados por polling"
              tone="info"
            />
            <StatCard label="Taxas (PSP)" value={formatCurrencyBRL(totals.fees_psp_cents)} />
            <StatCard label="Valor líquido (PSP)" value={formatCurrencyBRL(totals.net_psp_cents)} tone="good" />
            <StatCard
              label="Taxa de sucesso da conciliação"
              value={`${totals.reconciliation_success_rate}%`}
              hint={`${totals.inconsistent_count} inconsistência(s)`}
              tone={totals.inconsistent_count > 0 ? "bad" : "good"}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl border" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
              <p className="font-semibold flex items-center gap-1.5">
                <BadgeCheck className="w-3.5 h-3.5" style={{ color: "var(--good)" }} />
                Confirmações pela conciliação
              </p>
              <p className="mt-1" style={{ color: "var(--ink-2)" }}>
                {totals.confirmed_by_reconciliation} pagamento(s) confirmados pela rotina automática nos últimos 30 dias.
              </p>
            </div>
            <div className="p-3 rounded-xl border" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" style={{ color: "var(--warn)" }} />
                Alertas e disputas abertas
              </p>
              <p className="mt-1" style={{ color: "var(--ink-2)" }}>
                {totals.open_alerts} alerta(s) de antifraude · {totals.open_disputes} disputa(s) em aberto (
                {formatCurrencyBRL(totals.open_disputes_cents)}).
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {!loading && tab === "reconciliation" ? (
        <div className="space-y-3">
          {recon.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhuma cobrança PIX na fila de conciliação. Ao emitir um PIX, a cobrança entra automaticamente na fila.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2">Cobrança</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Tentativas</th>
                    <th className="py-2">Próxima consulta</th>
                    <th className="py-2">Origem</th>
                    <th className="py-2">Divergência</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {recon.slice(0, 60).map((r) => {
                    const charge = (r["cf_charges"] ?? {}) as Record<string, unknown>;
                    const client = (charge["cf_clients"] ?? {}) as Record<string, unknown>;
                    return (
                      <tr key={String(r["id"])} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2">
                          <span className="font-semibold">{String(charge["charge_code"] ?? "—")}</span>
                          <span className="block" style={{ color: "var(--ink-3)" }}>
                            {String(client["name"] ?? charge["title"] ?? "")}
                          </span>
                        </td>
                        <td className="py-2">{String(r["status"] ?? "")}</td>
                        <td className="py-2 font-mono-num">{String(r["attempts"] ?? 0)}</td>
                        <td className="py-2">{fmtDateTime(r["next_check_at"])}</td>
                        <td className="py-2">{String(r["confirmed_source"] || "—")}</td>
                        <td className="py-2" style={{ color: r["divergence_detail"] ? "var(--bad)" : "var(--ink-3)" }}>
                          {String(r["divergence_detail"] || "—")}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runReconcile(String(r["charge_id"]))}
                            className="cf-btn-secondary px-2 py-1 text-[11px]"
                          >
                            Reprocessar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {!loading && tab === "fees" && fees ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Transações pagas" value={String(fees.summary.total_transactions)} />
            <StatCard label="Valor bruto" value={formatCurrencyBRL(fees.summary.gross_cents)} />
            <StatCard
              label="Taxas informadas pelo PSP"
              value={formatCurrencyBRL(fees.summary.fee_cents_psp)}
              hint={`${fees.summary.psp_informed_count} transação(ões) · ${fees.summary.effective_pct_psp}% efetivo`}
              tone="info"
            />
            <StatCard
              label="Taxas estimadas"
              value={formatCurrencyBRL(fees.summary.fee_cents_estimated)}
              hint={`${fees.summary.estimated_count} transação(ões) sem taxa oficial`}
              tone="warn"
            />
          </div>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Taxas informadas pelo Mercado Pago são exibidas separadamente das estimativas. Estimativas nunca são
            apresentadas como valores efetivamente cobrados.
          </p>
          {fees.items.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhum pagamento PIX confirmado no período.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2">Transação</th>
                    <th className="py-2">Empresa / cliente</th>
                    <th className="py-2">Data</th>
                    <th className="py-2">Meio</th>
                    <th className="py-2 text-right">Bruto</th>
                    <th className="py-2 text-right">Taxa</th>
                    <th className="py-2 text-right">Líquido</th>
                    <th className="py-2 text-right">% efetivo</th>
                    <th className="py-2">Liquidação</th>
                    <th className="py-2">Origem</th>
                  </tr>
                </thead>
                <tbody>
                  {fees.items.slice(0, 80).map((f) => (
                    <tr key={f.charge_id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 font-mono-num">{f.mp_payment_id || f.charge_code}</td>
                      <td className="py-2">{f.client_name || f.title}</td>
                      <td className="py-2">{fmtDateTime(f.paid_at)}</td>
                      <td className="py-2">{f.payment_method}</td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(f.gross_cents)}</td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(f.fee_cents)}</td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(f.net_cents)}</td>
                      <td className="py-2 text-right font-mono-num">{f.effective_pct}%</td>
                      <td className="py-2">{f.settlement_date || "—"}</td>
                      <td className="py-2">
                        <span style={{ color: f.source === "psp" ? "var(--good)" : "var(--warn)" }}>
                          {f.source === "psp" ? "PSP" : "Estimativa"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {!loading && tab === "antifraud" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Cliente (nome)</span>
              <input
                value={blockForm.target_label}
                onChange={(e) => setBlockForm({ ...blockForm, target_label: e.target.value })}
                className="cf-input w-full px-3 py-2 text-xs"
                placeholder="Nome do cliente"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>ID do cliente</span>
              <input
                value={blockForm.target_key}
                onChange={(e) => setBlockForm({ ...blockForm, target_key: e.target.value })}
                className="cf-input w-full px-3 py-2 text-xs"
                placeholder="UUID do cliente"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Motivo do bloqueio</span>
              <input
                value={blockForm.reason}
                onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })}
                className="cf-input w-full px-3 py-2 text-xs"
                placeholder="Ex.: suspeita de fraude confirmada"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void createBlock()}
            className="cf-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Ban className="w-3.5 h-3.5" />
            Registrar bloqueio
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h3 className="font-display text-sm font-bold">Lista de bloqueio</h3>
              {antifraud.blocks.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Nenhum bloqueio registrado.
                </p>
              ) : (
                antifraud.blocks.slice(0, 30).map((b) => (
                  <div
                    key={String(b["id"])}
                    className="p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {String(b["target_label"] || b["target_key"])}{" "}
                        <span style={{ color: b["status"] === "active" ? "var(--bad)" : "var(--good)" }}>
                          · {String(b["status"])}
                        </span>
                      </p>
                      <p style={{ color: "var(--ink-3)" }}>
                        {String(b["reason"])} · por {String(b["created_by_name"] || "—")} em {fmtDateTime(b["created_at"])}
                      </p>
                    </div>
                    {b["status"] === "active" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void releaseBlock(String(b["id"]))}
                        className="cf-btn-secondary px-2 py-1 text-[11px]"
                      >
                        Liberar
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
            <div className="space-y-2">
              <h3 className="font-display text-sm font-bold">Alertas de atividade suspeita</h3>
              {antifraud.alerts.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Nenhum alerta registrado.
                </p>
              ) : (
                antifraud.alerts.slice(0, 30).map((a) => (
                  <div
                    key={String(a["id"])}
                    className="p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {String(a["rule_key"])} ·{" "}
                        <span style={{ color: a["severity"] === "critical" ? "var(--bad)" : "var(--warn)" }}>
                          {String(a["severity"])}
                        </span>
                      </p>
                      <p style={{ color: "var(--ink-3)" }}>
                        {String(a["message"])} · {fmtDateTime(a["created_at"])}
                      </p>
                    </div>
                    {a["status"] === "open" ? (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void reviewAlert(String(a["id"]), "reviewed")}
                          className="cf-btn-secondary px-2 py-1 text-[11px]"
                        >
                          Revisar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void reviewAlert(String(a["id"]), "dismissed")}
                          className="cf-btn-secondary px-2 py-1 text-[11px]"
                        >
                          Dispensar
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: "var(--ink-3)" }}>{String(a["status"])}</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {!loading && tab === "disputes" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>ID da cobrança</span>
              <input
                value={disputeForm.charge_id}
                onChange={(e) => setDisputeForm({ ...disputeForm, charge_id: e.target.value })}
                className="cf-input w-full px-3 py-2 text-xs"
                placeholder="UUID da cobrança"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Valor (centavos)</span>
              <input
                value={disputeForm.amount_cents}
                onChange={(e) => setDisputeForm({ ...disputeForm, amount_cents: e.target.value })}
                className="cf-input w-full px-3 py-2 text-xs"
                placeholder="Ex.: 15000"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Motivo</span>
              <input
                value={disputeForm.reason}
                onChange={(e) => setDisputeForm({ ...disputeForm, reason: e.target.value })}
                className="cf-input w-full px-3 py-2 text-xs"
                placeholder="Ex.: contestação do pagador"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Prazo</span>
              <input
                type="date"
                value={disputeForm.due_at}
                onChange={(e) => setDisputeForm({ ...disputeForm, due_at: e.target.value })}
                className="cf-input w-full px-3 py-2 text-xs"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveDispute()}
              className="cf-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <FileWarning className="w-3.5 h-3.5" />
              Registrar disputa
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void syncDisputes()}
              className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
              Consultar Mercado Pago
            </button>
          </div>
          {disputes.disputes.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhuma disputa registrada.
            </p>
          ) : (
            <div className="space-y-2">
              {disputes.disputes.slice(0, 40).map((d) => {
                const charge = (d["cf_charges"] ?? {}) as Record<string, unknown>;
                const client = (d["cf_clients"] ?? {}) as Record<string, unknown>;
                const evs = disputes.events.filter((e) => e["dispute_id"] === d["id"]);
                return (
                  <div
                    key={String(d["id"])}
                    className="p-3 rounded-xl border text-xs space-y-1"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {String(charge["charge_code"] ?? d["mp_payment_id"] ?? "—")} ·{" "}
                        {formatCurrencyBRL(Number(d["amount_cents"] ?? 0))}
                      </span>
                      <span style={{ color: "var(--warn)" }}>{String(d["status"])}</span>
                    </div>
                    <p style={{ color: "var(--ink-2)" }}>
                      {String(client["name"] ?? "")} · {String(d["reason"] ?? "")} · prazo {fmtDateTime(d["due_at"])} ·
                      responsável {String(d["owner_name"] || "—")}
                    </p>
                    {evs.length > 0 ? (
                      <ul className="space-y-0.5" style={{ color: "var(--ink-3)" }}>
                        {evs.slice(0, 5).map((e) => (
                          <li key={String(e["id"])}>
                            {fmtDateTime(e["created_at"])} · {String(e["event_type"])} · {String(e["message"])}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {!loading && tab === "settings" && settings ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <p className="font-semibold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Expiração do PIX
              </p>
              <div className="flex flex-wrap gap-1.5">
                {EXPIRATION_OPTIONS.map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => setSettings({ ...settings, expiration_minutes: min })}
                    className={
                      settings.expiration_minutes === min
                        ? "cf-btn-primary px-2.5 py-1 text-[11px]"
                        : "cf-btn-secondary px-2.5 py-1 text-[11px]"
                    }
                  >
                    {min >= 1440 ? "24 horas" : `${min} min`}
                  </button>
                ))}
              </div>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Personalizado (minutos, 5 a 1440)</span>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={settings.expiration_minutes}
                  onChange={(e) =>
                    setSettings({ ...settings, expiration_minutes: Number(e.target.value) || 30 })
                  }
                  className="cf-input w-full px-3 py-2 text-xs"
                />
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.allow_regeneration}
                  onChange={(e) => setSettings({ ...settings, allow_regeneration: e.target.checked })}
                />
                Permitir regeneração de PIX
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Máximo de regenerações por cobrança</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={settings.max_regenerations}
                  onChange={(e) => setSettings({ ...settings, max_regenerations: Number(e.target.value) || 0 })}
                  className="cf-input w-full px-3 py-2 text-xs"
                />
              </label>
            </div>
            <div className="space-y-2">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Conciliação e antifraude
              </p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.auto_reconcile_enabled}
                  onChange={(e) => setSettings({ ...settings, auto_reconcile_enabled: e.target.checked })}
                />
                Conciliação automática ativa
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                />
                Antifraude ativo
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Máximo de cobranças por cliente/dia</span>
                <input
                  type="number"
                  min={0}
                  value={settings.max_charges_per_client_day}
                  onChange={(e) =>
                    setSettings({ ...settings, max_charges_per_client_day: Number(e.target.value) || 0 })
                  }
                  className="cf-input w-full px-3 py-2 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Limite de valor por cliente/dia (centavos)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.max_amount_cents_per_client_day}
                  onChange={(e) =>
                    setSettings({ ...settings, max_amount_cents_per_client_day: Number(e.target.value) || 0 })
                  }
                  className="cf-input w-full px-3 py-2 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Máximo de emissões de PIX por hora</span>
                <input
                  type="number"
                  min={0}
                  value={settings.max_pix_attempts_per_hour}
                  onChange={(e) =>
                    setSettings({ ...settings, max_pix_attempts_per_hour: Number(e.target.value) || 0 })
                  }
                  className="cf-input w-full px-3 py-2 text-xs"
                />
              </label>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveSettings()}
            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Salvar configurações
          </button>
        </div>
      ) : null}
    </section>
  );
};
