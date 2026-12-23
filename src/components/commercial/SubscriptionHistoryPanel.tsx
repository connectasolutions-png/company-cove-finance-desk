import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, History, RefreshCw, ShoppingCart } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commercialApi, type CommercialOverview } from "@/services/commercial";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

const EVENT_LABEL: Record<string, string> = {
  purchase: "Compra",
  upgrade: "Upgrade",
  downgrade: "Downgrade",
  renewal: "Renovação",
  cancellation: "Cancelamento",
  reactivation: "Reativação",
  checkout_abandoned: "Checkout abandonado",
  checkout_recovered: "Checkout recuperado",
  payment_failed: "Falha de pagamento",
  payment_approved: "Pagamento aprovado",
  limit_warning: "Aviso de limite",
};

const PURCHASE_STATUS: Record<string, string> = {
  pending: "Pendente",
  approved: "Aprovado",
  rejected: "Recusado",
  cancelled: "Cancelado",
  refunded: "Estornado",
  in_process: "Em análise",
};

export const SubscriptionHistoryPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<CommercialOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await commercialApi.overview());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar o histórico comercial.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function recover(purchaseId: string) {
    setBusy(purchaseId);
    try {
      const res = await commercialApi.recoverCheckout(purchaseId);
      notify(`Checkout recuperado. Continue a contratação do plano ${res.plan_slug} na tela de planos.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível recuperar o checkout.", "bad");
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Carregando histórico comercial...</p>;
  }
  if (!data) return null;

  const warnings = data.usage_warnings.filter((w) => w.warning);

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-3 gap-3">
        <StatCard label="Compras registradas" value={String(data.purchases.length)} hint="Histórico de contratações de plano" />
        <StatCard label="Checkouts abandonados" value={String(data.abandoned_checkouts.length)} tone={data.abandoned_checkouts.length > 0 ? "warn" : "default"} hint="Pendentes há mais de 30 minutos" />
        <StatCard label="Eventos de assinatura" value={String(data.subscription_events.length)} tone="info" hint="Upgrade, downgrade, renovação e cancelamento" />
      </div>

      {warnings.length > 0 && (
        <section className="cf-card p-4 space-y-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" style={{ color: "var(--warn)" }} /> Avisos de limite de utilização
          </h2>
          <div className="grid sm:grid-cols-2 gap-2">
            {warnings.map((w) => (
              <div key={w.key} className="rounded-lg p-3 text-xs" style={{ backgroundColor: "var(--card-2)" }}>
                <p className="font-semibold">{w.label}</p>
                <p style={{ color: "var(--ink-2)" }}>
                  {w.used} de {w.limit ?? "ilimitado"} utilizados ({w.pct}%). Considere fazer upgrade do plano para evitar bloqueios.
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {data.abandoned_checkouts.length > 0 && (
        <section className="cf-card p-5 space-y-3">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <ShoppingCart className="w-4 h-4" /> Recuperação de checkout abandonado
          </h2>
          <div className="space-y-2">
            {data.abandoned_checkouts.map((p) => (
              <article key={p.id} className="cf-card p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{p.plan_name} · {formatCurrencyBRL(p.amount_cents)}</p>
                  <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                    Iniciado em {formatDateBR(p.created_at)} · {p.payer_email || "sem e-mail"}
                  </p>
                </div>
                <button type="button" onClick={() => recover(p.id)} disabled={busy === p.id} className="cf-btn-secondary px-3 py-1.5 text-xs">
                  {busy === p.id ? "Registrando..." : "Registrar recuperação"}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="cf-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <History className="w-4 h-4" /> Histórico de compras e pagamentos
          </h2>
          <button type="button" onClick={load} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
        {data.purchases.length === 0 ? (
          <EmptyState icon={<ShoppingCart className="w-6 h-6" />} title="Nenhuma compra registrada" hint="As contratações de plano feitas pela sua empresa aparecem aqui." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Plano</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2">Atualização</th>
                </tr>
              </thead>
              <tbody>
                {data.purchases.map((p) => (
                  <tr key={p.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{p.plan_name}</td>
                    <td className="py-2 pr-3">{formatCurrencyBRL(p.amount_cents)}</td>
                    <td className="py-2 pr-3">{PURCHASE_STATUS[p.status] ?? p.status}</td>
                    <td className="py-2 pr-3">{formatDateBR(p.created_at)}</td>
                    <td className="py-2">{formatDateBR(p.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-lg font-bold">Movimentações da assinatura</h2>
        {data.subscription_events.length === 0 ? (
          <EmptyState icon={<History className="w-6 h-6" />} title="Nenhuma movimentação registrada" hint="Upgrades, downgrades, renovações e cancelamentos ficam registrados aqui." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Evento</th>
                  <th className="py-2 pr-3">De</th>
                  <th className="py-2 pr-3">Para</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2">Data</th>
                </tr>
              </thead>
              <tbody>
                {data.subscription_events.map((e) => (
                  <tr key={e.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{EVENT_LABEL[e.event_type] ?? e.event_type}</td>
                    <td className="py-2 pr-3">{e.from_plan_slug || "—"}</td>
                    <td className="py-2 pr-3">{e.to_plan_slug || "—"}</td>
                    <td className="py-2 pr-3">{e.amount_cents ? formatCurrencyBRL(e.amount_cents) : "—"}</td>
                    <td className="py-2">{formatDateBR(e.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
