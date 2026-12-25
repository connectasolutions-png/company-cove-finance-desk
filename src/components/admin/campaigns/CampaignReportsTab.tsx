import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Filter } from "lucide-react";
import { campaignsApi, type CampaignsOverview } from "@/services/campaigns";
import { LIFECYCLE_LABEL } from "@/lib/cobra/advanced/campaign-rules";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

const LIFECYCLE_TONE: Record<string, string> = {
  approved: "var(--good)",
  reward_released: "var(--good)",
  rejected: "var(--bad)",
  cancelled: "var(--ink-3)",
  refunded: "var(--warn)",
  awaiting_confirmation: "var(--info)",
  purchase_pending: "var(--info)",
  visitor_identified: "var(--ink-3)",
  signup_started: "var(--ink-3)",
};

export function CampaignReportsTab({ data }: { data: CampaignsOverview }) {
  const qc = useQueryClient();
  const [campaignFilter, setCampaignFilter] = useState("");
  const review = useMutation({
    mutationFn: (input: { id: string; decision: string }) => campaignsApi.reviewReferral(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "campaigns"] }),
  });
  const [planFilter, setPlanFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const campaignName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of data.campaigns) map[c.id] = c.name;
    return map;
  }, [data.campaigns]);

  const planName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of data.official_plans) map[p.slug] = p.name;
    return map;
  }, [data.official_plans]);

  const uses = useMemo(
    () =>
      data.benefit_uses.filter((u) => {
        if (campaignFilter && String(u["campaign_id"] ?? "") !== campaignFilter) return false;
        if (planFilter && String(u["plan_slug"] ?? "") !== planFilter) return false;
        if (statusFilter && String(u["status"] ?? "") !== statusFilter) return false;
        return true;
      }),
    [data.benefit_uses, campaignFilter, planFilter, statusFilter],
  );

  const referrals = useMemo(
    () =>
      data.referrals.filter((r) => {
        if (campaignFilter && String(r["campaign_id"] ?? "") !== campaignFilter) return false;
        if (planFilter && String(r["referred_plan_slug"] ?? "") !== planFilter) return false;
        return true;
      }),
    [data.referrals, campaignFilter, planFilter],
  );

  const rewards = data.rewards;
  const pendingRewards = rewards.filter((r) => r["status"] === "pending" || r["status"] === "available");
  const releasedRewards = rewards.filter((r) => r["status"] === "available" || r["status"] === "applied");
  const cancelledRewards = rewards.filter((r) => r["status"] === "cancelled" || r["status"] === "reversed");

  const totalDiscount = uses.reduce((sum, u) => sum + Number(u["discount_cents"] ?? 0), 0);
  const totalRevenue = uses.reduce((sum, u) => sum + Number(u["final_amount_cents"] ?? 0), 0);
  const estimatedCost = totalDiscount + releasedRewards.reduce((sum, r) => sum + Number(r["amount_cents"] ?? 0), 0);

  const byCampaign = Object.entries(data.reports.by_campaign).sort((a, b) => b[1].uses - a[1].uses);
  const byPlan = Object.entries(data.reports.by_plan).sort((a, b) => b[1].uses - a[1].uses);
  const byReferrer = Object.entries(data.reports.by_referrer).sort((a, b) => b[1].approved - a[1].approved);

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-end gap-3">
        <p className="text-sm font-semibold flex items-center gap-2 mr-auto">
          <BarChart3 className="w-4 h-4" /> Relatórios e resultados
        </p>
        <label className="text-xs space-y-1">
          <span className="block font-semibold text-muted-foreground flex items-center gap-1"><Filter className="w-3 h-3" /> Campanha</span>
          <select value={campaignFilter} onChange={(e) => setCampaignFilter(e.target.value)} className="cf-input px-2 py-1.5 text-xs">
            <option value="">Todas</option>
            {data.campaigns.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs space-y-1">
          <span className="block font-semibold text-muted-foreground">Plano</span>
          <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} className="cf-input px-2 py-1.5 text-xs">
            <option value="">Todos</option>
            {data.official_plans.map((p) => (
              <option key={p.slug} value={p.slug}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs space-y-1">
          <span className="block font-semibold text-muted-foreground">Status do benefício</span>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="cf-input px-2 py-1.5 text-xs">
            <option value="">Todos</option>
            <option value="reserved">Reservado</option>
            <option value="applied">Aplicado</option>
            <option value="cancelled">Cancelado</option>
            <option value="refunded">Estornado</option>
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <section className="cf-card p-4">
          <p className="text-xs text-muted-foreground">Descontos concedidos</p>
          <p className="text-xl font-bold mt-1 font-mono-num">{formatCurrencyBRL(totalDiscount)}</p>
          <p className="text-[11px] text-muted-foreground mt-1">{uses.length} utilização(ões) no filtro</p>
        </section>
        <section className="cf-card p-4">
          <p className="text-xs text-muted-foreground">Receita gerada com promoções</p>
          <p className="text-xl font-bold mt-1 font-mono-num">{formatCurrencyBRL(totalRevenue)}</p>
          <p className="text-[11px] text-muted-foreground mt-1">Apenas pagamentos confirmados</p>
        </section>
        <section className="cf-card p-4">
          <p className="text-xs text-muted-foreground">Custo promocional estimado</p>
          <p className="text-xl font-bold mt-1 font-mono-num">{formatCurrencyBRL(estimatedCost)}</p>
          <p className="text-[11px] text-muted-foreground mt-1">Descontos + recompensas liberadas</p>
        </section>
        <section className="cf-card p-4">
          <p className="text-xs text-muted-foreground">Recompensas</p>
          <p className="text-xl font-bold mt-1 font-mono-num">{releasedRewards.length} liberada(s)</p>
          <p className="text-[11px] text-muted-foreground mt-1">
            {pendingRewards.length} pendente(s) · {cancelledRewards.length} cancelada(s)/estornada(s)
          </p>
        </section>
      </div>

      {data.reports.cohort ? (
        <section className="cf-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Coorte de indicações — do clique ao pagamento</h3>
            <span className="text-[11px] text-muted-foreground">
              {data.reports.cohort.visitors} visitante(s) · {data.reports.cohort.signups} cadastro(s) · {data.reports.cohort.approved} aprovada(s)
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <p className="text-[11px] text-muted-foreground">Clique → cadastro</p>
              <p className="text-lg font-bold font-mono-num">{data.reports.cohort.visitor_to_signup_pct}%</p>
              <p className="text-[11px] text-muted-foreground">
                {data.reports.cohort.avg_hours_visitor_to_signup !== null
                  ? `Tempo médio: ${data.reports.cohort.avg_hours_visitor_to_signup}h`
                  : "Sem dados de tempo"}
              </p>
            </div>
            <div className="rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <p className="text-[11px] text-muted-foreground">Cadastro → pagamento aprovado</p>
              <p className="text-lg font-bold font-mono-num">{data.reports.cohort.signup_to_approved_pct}%</p>
              <p className="text-[11px] text-muted-foreground">
                {data.reports.cohort.avg_hours_signup_to_approved !== null
                  ? `Tempo médio: ${data.reports.cohort.avg_hours_signup_to_approved}h`
                  : "Sem dados de tempo"}
              </p>
            </div>
            <div className="rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <p className="text-[11px] text-muted-foreground">Clique → pagamento aprovado</p>
              <p className="text-lg font-bold font-mono-num">{data.reports.cohort.visitor_to_approved_pct}%</p>
              <p className="text-[11px] text-muted-foreground">
                {data.reports.cohort.avg_hours_visitor_to_approved !== null
                  ? `Tempo médio: ${data.reports.cohort.avg_hours_visitor_to_approved}h`
                  : "Sem dados de tempo"}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="cf-card p-4 space-y-2">
          <h3 className="text-sm font-semibold">Campanhas mais utilizadas</h3>
          {byCampaign.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma utilização registrada.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-2">Campanha</th>
                  <th className="py-1.5 pr-2">Usos</th>
                  <th className="py-1.5 pr-2">Desconto</th>
                  <th className="py-1.5">Receita</th>
                </tr>
              </thead>
              <tbody>
                {byCampaign.map(([id, v]) => (
                  <tr key={id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-1.5 pr-2">{campaignName[id] ?? id}</td>
                    <td className="py-1.5 pr-2 font-mono-num">{v.uses}</td>
                    <td className="py-1.5 pr-2 font-mono-num">{formatCurrencyBRL(v.discount_cents)}</td>
                    <td className="py-1.5 font-mono-num">{formatCurrencyBRL(v.revenue_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="cf-card p-4 space-y-2">
          <h3 className="text-sm font-semibold">Planos mais vendidos com desconto</h3>
          {byPlan.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma venda com desconto registrada.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-2">Plano</th>
                  <th className="py-1.5 pr-2">Usos</th>
                  <th className="py-1.5">Desconto concedido</th>
                </tr>
              </thead>
              <tbody>
                {byPlan.map(([slug, v]) => (
                  <tr key={slug} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-1.5 pr-2">{planName[slug] ?? slug}</td>
                    <td className="py-1.5 pr-2 font-mono-num">{v.uses}</td>
                    <td className="py-1.5 font-mono-num">{formatCurrencyBRL(v.discount_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="cf-card p-4 space-y-2">
        <h3 className="text-sm font-semibold">Indicadores com maior número de conversões</h3>
        {byReferrer.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma indicação registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-2">Empresa indicadora (ID)</th>
                  <th className="py-1.5 pr-2">Indicações</th>
                  <th className="py-1.5 pr-2">Aprovadas</th>
                  <th className="py-1.5">Conversão</th>
                </tr>
              </thead>
              <tbody>
                {byReferrer.map(([ws, v]) => (
                  <tr key={ws} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-1.5 pr-2 font-mono text-[11px]">{ws.slice(0, 8)}…</td>
                    <td className="py-1.5 pr-2 font-mono-num">{v.total}</td>
                    <td className="py-1.5 pr-2 font-mono-num">{v.approved}</td>
                    <td className="py-1.5 font-mono-num">{v.total ? Math.round((v.approved / v.total) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-2">
        <h3 className="text-sm font-semibold">Indicações ({referrals.length})</h3>
        {referrals.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma indicação no filtro selecionado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-2">E-mail indicado</th>
                  <th className="py-1.5 pr-2">Código</th>
                  <th className="py-1.5 pr-2">Plano</th>
                  <th className="py-1.5 pr-2">Situação</th>
                  <th className="py-1.5 pr-2">Desconto</th>
                  <th className="py-1.5 pr-2">Registro</th>
                  <th className="py-1.5 pr-2">Fraude</th>
                  <th className="py-1.5">Revisão</th>
                </tr>
              </thead>
              <tbody>
                {referrals.slice(0, 100).map((r) => {
                  const lc = String(r["lifecycle_status"] ?? "");
                  return (
                    <tr key={String(r["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-1.5 pr-2">{String(r["referred_email"] ?? "—")}</td>
                      <td className="py-1.5 pr-2 font-mono">{String(r["referral_code"] ?? "")}</td>
                      <td className="py-1.5 pr-2">{planName[String(r["referred_plan_slug"] ?? "")] ?? String(r["referred_plan_slug"] ?? "—")}</td>
                      <td className="py-1.5 pr-2" style={{ color: LIFECYCLE_TONE[lc] ?? "var(--ink-2)" }}>
                        {LIFECYCLE_LABEL[lc as keyof typeof LIFECYCLE_LABEL] ?? lc ?? String(r["status"] ?? "")}
                      </td>
                      <td className="py-1.5 pr-2 font-mono-num">{formatCurrencyBRL(Number(r["referred_discount_cents"] ?? 0))}</td>
                      <td className="py-1.5 pr-2">{formatDateBR(String(r["created_at"] ?? ""))}</td>
                      <td className="py-1.5 pr-2" style={{ color: r["fraud_flag"] ? "var(--bad)" : "var(--ink-3)" }}>
                        {r["fraud_flag"] ? String(r["fraud_reason"] ?? "Sim") : "—"}
                      </td>
                      <td className="py-1.5">
                        {["approved", "reward_released", "rejected", "cancelled", "refunded"].includes(lc) ? (
                          <span style={{ color: "var(--ink-3)" }}>Concluída</span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              disabled={review.isPending}
                              onClick={() => review.mutate({ id: String(r["id"]), decision: "approve" })}
                              className="cf-btn-secondary px-2 py-0.5 text-[11px]"
                              style={{ color: "var(--good)" }}
                            >
                              Aprovar
                            </button>
                            <button
                              type="button"
                              disabled={review.isPending}
                              onClick={() => review.mutate({ id: String(r["id"]), decision: "reject" })}
                              className="cf-btn-secondary px-2 py-0.5 text-[11px]"
                              style={{ color: "var(--bad)" }}
                            >
                              Recusar
                            </button>
                            <button
                              type="button"
                              disabled={review.isPending}
                              onClick={() => review.mutate({ id: String(r["id"]), decision: "block" })}
                              className="cf-btn-secondary px-2 py-0.5 text-[11px]"
                            >
                              Bloquear
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
