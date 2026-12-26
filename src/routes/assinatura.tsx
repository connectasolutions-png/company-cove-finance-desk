import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CreditCard, Gift, RefreshCw, ShieldCheck } from "lucide-react";
import { subscriptionApi } from "@/services/subscription";
import { OFFICIAL_PLANS, formatPlanLimit, isUpgrade, requestPlanCheckout } from "@/lib/plans";
import { formatCurrencyBRL } from "@/utils/validators";
import { useApp } from "@/context/AppContext";
import { PromoNoticeBanner } from "@/components/engagement/PromoNoticeBanner";

export const Route = createFileRoute("/assinatura")({
  head: () => ({
    meta: [
      { title: "Minha Assinatura | Connect Finance 2.0" },
      { name: "description", content: "Plano atual, limites, consumo e histórico de pagamentos." },
      { property: "og:title", content: "Minha Assinatura | Connect Finance 2.0" },
      { property: "og:description", content: "Plano atual, limites, consumo e pagamentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SubscriptionPage,
});

const STATUS_LABEL: Record<string, string> = {
  active: "Ativa",
  trial: "Teste gratuito",
  paused: "Pausada",
  cancelled: "Cancelada",
  approved: "Aprovado",
  pending: "Pendente",
  rejected: "Recusado",
  in_process: "Em análise",
  refunded: "Estornado",
};

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit === null ? 0 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span>{label}</span>
        <span className="text-muted-foreground">
          {used} / {limit === null ? "Ilimitado" : formatPlanLimit(limit)}
        </span>
      </div>
      <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--line)" }}>
        <div
          className="h-full rounded-full"
          style={{
            width: limit === null ? "100%" : `${pct}%`,
            backgroundColor: pct >= 90 ? "var(--bad)" : "var(--accent)",
          }}
        />
      </div>
    </div>
  );
}

function SubscriptionPage() {
  const { notify, isDemo } = useApp();
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const summary = useQuery({
    queryKey: ["subscription-summary"],
    queryFn: () => subscriptionApi.summary(),
    enabled: !isDemo,
    retry: false,
  });

  async function handleCancel() {
    if (!window.confirm("Cancelar a assinatura mensal? O plano permanece ativo até o fim do período."))
      return;
    setCancelling(true);
    try {
      await subscriptionApi.cancel();
      await queryClient.invalidateQueries({ queryKey: ["subscription-summary"] });
      notify("Assinatura cancelada.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível cancelar.", "bad");
    } finally {
      setCancelling(false);
    }
  }

  if (isDemo) {
    return (
      <section className="cf-card p-6">
        <h1 className="text-xl font-bold">Minha Assinatura</h1>
        <p className="text-muted-foreground mt-2">
          O modo demonstração não possui assinatura real. Saia da demonstração para consultar seu plano.
        </p>
      </section>
    );
  }

  const data = summary.data;
  const plan = data?.plan;
  const sub = data?.subscription;
  const isLifetime = plan?.billingType === "lifetime";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="cf-eyebrow">CONTA · PLANO E PAGAMENTOS</p>
          <h1 className="font-display text-3xl font-bold">Minha Assinatura</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => summary.refetch()}
            className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" /> Atualizar
          </button>
          <Link to="/comercial" className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2">
            <Gift className="w-4 h-4" /> Central Comercial
          </Link>
        </div>
      </div>

      {/* Etapa 49 — aviso promocional configurado para a página de planos/assinatura */}
      <PromoNoticeBanner page="plans" />

      {summary.isLoading && <p className="text-sm text-muted-foreground">Carregando assinatura...</p>}
      {summary.error && (
        <p role="alert" className="cf-card p-4 text-sm">
          {summary.error instanceof Error ? summary.error.message : "Erro ao carregar assinatura."}
        </p>
      )}

      {data && plan && (
        <>
          <section className="cf-card p-6 grid gap-4 md:grid-cols-2">
            <div>
              <p className="cf-eyebrow">PLANO ATUAL</p>
              <h2 className="font-display text-2xl font-bold mt-1">{plan.planName}</h2>
              <p className="text-sm text-muted-foreground mt-1">
                {isLifetime
                  ? "Pagamento único · sem mensalidade, renovação ou cobrança recorrente"
                  : plan.billingType === "trial"
                    ? "Teste gratuito de 7 dias"
                    : "Mensal"}
              </p>
              <p className="mt-3 text-sm">
                Status: <strong>{STATUS_LABEL[sub?.status ?? plan.status] ?? sub?.status ?? plan.status}</strong>
              </p>
              <p className="text-sm">Contratação: {formatDate(sub?.starts_at)}</p>
              {!isLifetime && (
                <p className="text-sm">
                  Próximo vencimento: {formatDate(sub?.next_due_at ?? plan.trialEndsAt)}
                </p>
              )}
              {isLifetime && (
                <p className="text-sm mt-2 inline-flex items-center gap-1" style={{ color: "var(--good)" }}>
                  <ShieldCheck className="w-4 h-4" /> Acesso vitalício, sem renovação
                </p>
              )}
            </div>
            <div className="space-y-3">
              <UsageBar label="Clientes" used={data.usage.clients} limit={plan.clientLimit} />
              <UsageBar label="Cobranças no mês" used={data.usage.charges} limit={plan.chargeLimit} />
              <UsageBar label="Mensagens no mês" used={data.usage.messages} limit={plan.messageLimit} />
              <UsageBar label="Usuários" used={data.usage.members} limit={plan.memberLimit} />
            </div>
          </section>

          <section className="cf-card p-6 space-y-3">
            <h2 className="font-display text-xl font-bold">Upgrade e downgrade</h2>
            <p className="text-sm text-muted-foreground">
              Escolha outro plano para contratar. A ativação ocorre somente após a confirmação do pagamento.
              Planos superiores incluem todos os recursos dos anteriores.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {OFFICIAL_PLANS.map((p) => {
                const isCurrent = p.slug === plan.planSlug;
                const upgrade = isUpgrade(plan.planSlug, p.slug);
                return (
                  <div
                    key={p.slug}
                    className={`cf-card cf-plan-card p-4 flex flex-col gap-1 ${isCurrent ? "cf-landing-plan-highlight" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold">{p.name}</p>
                      {isCurrent ? (
                        <span className="cf-plan-tag">Atual</span>
                      ) : upgrade ? (
                        <span className="cf-plan-tag">Upgrade</span>
                      ) : null}
                    </div>
                    {p.tagline ? (
                      <p className="text-[11px]" style={{ color: "var(--accent)" }}>
                        {p.tagline}
                      </p>
                    ) : null}
                    <p className="text-lg font-bold font-mono-num">{p.priceLabel}</p>
                    <p className="text-xs text-muted-foreground">{p.periodLabel}</p>
                    <ul className="text-[11px] mt-1 space-y-0.5" style={{ color: "var(--ink-2)" }}>
                      <li>Clientes: {p.clientLimit === null ? "Ilimitado" : formatPlanLimit(p.clientLimit)}</li>
                      <li>Usuários: {p.memberLimit === null ? "Ilimitado" : formatPlanLimit(p.memberLimit)}</li>
                      <li>Cobranças: {p.chargeLimit === null ? "Ilimitado" : formatPlanLimit(p.chargeLimit)}</li>
                      <li>Mensagens: {p.messageLimit === null ? "Ilimitado" : formatPlanLimit(p.messageLimit)}</li>
                      <li>
                        WhatsApp:{" "}
                        {p.whatsappInstances === null || p.whatsappInstances === undefined
                          ? "Ilimitado"
                          : `${p.whatsappInstances} instância${p.whatsappInstances > 1 ? "s" : ""}`}
                      </li>
                      <li>
                        IA/mês:{" "}
                        {p.isUnlimited
                          ? "Ilimitado"
                          : p.aiLimitMonth
                            ? formatPlanLimit(p.aiLimitMonth)
                            : "Não incluído"}
                      </li>
                      <li>
                        White Label: {p.allowWhiteLabel ? "Mediante liberação" : "Não incluído"}
                      </li>
                    </ul>
                    <button
                      type="button"
                      disabled={isCurrent}
                      onClick={() => requestPlanCheckout(p.slug)}
                      className={`${isCurrent ? "cf-btn-secondary opacity-60" : "cf-btn-primary"} px-3 py-2 text-xs mt-2`}
                    >
                      {isCurrent ? "Plano atual" : p.ctaLabel}
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Contas com licença White Label ativa têm acesso completo à Central Administrativa. Os demais
              planos mantêm o acesso básico de configuração da plataforma.
            </p>
            {!isLifetime && sub?.status !== "cancelled" && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelling}
                className="cf-btn-secondary px-4 py-2 text-sm"
                style={{ color: "var(--bad)" }}
              >
                {cancelling ? "Cancelando..." : "Cancelar assinatura mensal"}
              </button>
            )}
          </section>

          <section className="cf-card p-6 space-y-3">
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <CreditCard className="w-5 h-5" /> Histórico de pagamentos
            </h2>
            {data.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum pagamento registrado ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-2 pr-3">Data</th>
                      <th className="py-2 pr-3">Plano</th>
                      <th className="py-2 pr-3">Valor</th>
                      <th className="py-2 pr-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payments.map((pay) => (
                      <tr key={pay.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 pr-3">{formatDate(pay.created_at)}</td>
                        <td className="py-2 pr-3">{pay.plan_name}</td>
                        <td className="py-2 pr-3">{formatCurrencyBRL(pay.amount_cents)}</td>
                        <td className="py-2 pr-3">{STATUS_LABEL[pay.status] ?? pay.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="cf-card p-6 space-y-3">
            <h2 className="font-display text-xl font-bold">Histórico de compras de plano</h2>
            {(data.purchases ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma compra de plano registrada para esta empresa.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-2 pr-3">Data</th>
                      <th className="py-2 pr-3">Plano</th>
                      <th className="py-2 pr-3">Valor</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Ativação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.purchases ?? []).map((buy) => (
                      <tr key={buy.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 pr-3">{formatDate(buy.created_at)}</td>
                        <td className="py-2 pr-3">{buy.plan_name}</td>
                        <td className="py-2 pr-3">{formatCurrencyBRL(buy.amount_cents)}</td>
                        <td className="py-2 pr-3">{STATUS_LABEL[buy.status] ?? buy.status}</td>
                        <td className="py-2 pr-3">
                          {buy.claimed_at
                            ? formatDate(buy.claimed_at)
                            : buy.status === "approved"
                              ? "Aguardando vínculo"
                              : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
