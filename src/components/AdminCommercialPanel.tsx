import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminRequest } from "@/services/admin";
import type { AdminCommercialPayload } from "@/services/commercial";
import { OFFICIAL_PLANS } from "@/lib/plans";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

export function AdminCommercialPanel() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "commercial"],
    queryFn: () => adminRequest<AdminCommercialPayload>("commercial"),
    retry: false,
  });
  const [form, setForm] = useState<Record<string, unknown> | null>(null);
  const [coupon, setCoupon] = useState({
    code: "",
    description: "",
    discount_type: "percent",
    discount_value: "10",
    plan_slugs: [] as string[],
    max_uses: "0",
    max_uses_per_workspace: "1",
    valid_until: "",
  });
  const [campaign, setCampaign] = useState({ name: "", description: "" });
  const [message, setMessage] = useState<string | null>(null);

  const settings = form ?? (q.data?.settings as unknown as Record<string, unknown> | undefined) ?? null;

  const saveSettings = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      adminRequest("commercial-settings", { method: "PUT", body: payload }),
    onSuccess: async () => {
      setMessage("Configurações comerciais salvas.");
      await qc.invalidateQueries({ queryKey: ["admin", "commercial"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const createCoupon = useMutation({
    mutationFn: () =>
      adminRequest("coupons", {
        method: "POST",
        body: {
          code: coupon.code,
          description: coupon.description,
          discount_type: coupon.discount_type,
          discount_value: Number(coupon.discount_value) || 0,
          plan_slugs: coupon.plan_slugs,
          max_uses: Number(coupon.max_uses) || 0,
          max_uses_per_workspace: Number(coupon.max_uses_per_workspace) || 1,
          valid_until: coupon.valid_until ? new Date(`${coupon.valid_until}T23:59:59`).toISOString() : null,
        },
      }),
    onSuccess: async () => {
      setMessage("Cupom criado.");
      setCoupon({ ...coupon, code: "", description: "", valid_until: "" });
      await qc.invalidateQueries({ queryKey: ["admin", "commercial"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const toggleCoupon = useMutation({
    mutationFn: (input: { coupon_id: string; is_active: boolean }) =>
      adminRequest("coupons-toggle", { method: "POST", body: input }),
    onSuccess: async () => qc.invalidateQueries({ queryKey: ["admin", "commercial"] }),
    onError: (e: Error) => setMessage(e.message),
  });

  const createCampaign = useMutation({
    mutationFn: () => adminRequest("campaigns", { method: "POST", body: campaign }),
    onSuccess: async () => {
      setMessage("Campanha criada.");
      setCampaign({ name: "", description: "" });
      await qc.invalidateQueries({ queryKey: ["admin", "commercial"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const decideBenefit = useMutation({
    mutationFn: (input: { benefit_id: string; status: string }) =>
      adminRequest("referral-benefit", { method: "POST", body: input }),
    onSuccess: async () => qc.invalidateQueries({ queryKey: ["admin", "commercial"] }),
    onError: (e: Error) => setMessage(e.message),
  });

  if (q.error) return <p role="alert" className="cf-card p-4">{(q.error as Error).message}</p>;
  if (q.isPending || !q.data) return <p className="text-sm text-muted-foreground">Carregando indicadores comerciais...</p>;

  const m = q.data.metrics;
  const s = settings ?? {};

  return (
    <div className="space-y-5">
      {message ? <p className="cf-card p-3 text-sm">{message}</p> : null}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Metric label="Empresas cadastradas" value={String(m.companies)} />
        <Metric label="Assinaturas ativas" value={String(m.active_subscriptions)} hint={`${m.trial_subscriptions} em teste · ${m.cancelled_subscriptions} canceladas`} />
        <Metric label="Receita da plataforma" value={formatCurrencyBRL(m.platform_revenue_cents)} hint="Assinaturas do Connect Finance (não é a receita das empresas)" />
        <Metric label="Falhas de pagamento" value={String(m.failed_payments)} />
        <Metric label="Indicações" value={String(m.referrals_total)} hint={`${m.referrals_converted} convertidas (${m.referral_conversion_pct}%)`} />
        <Metric label="Cupons" value={String(m.coupons_total)} hint={`${m.coupon_redemptions} usos · ${formatCurrencyBRL(m.coupon_discount_cents)} em descontos`} />
        <Metric label="Distribuição por plano" value={Object.entries(m.plan_distribution).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—"} />
        <Metric label="Conversão de indicações" value={`${m.referral_conversion_pct}%`} />
      </div>
      <p className="text-xs text-muted-foreground">{q.data.note}</p>

      <section className="cf-card p-5 space-y-3">
        <h2 className="text-lg font-bold">Regras comerciais</h2>
        <p className="text-xs text-muted-foreground">
          Benefícios e cupons permanecem desativados até a aprovação das regras. Preços oficiais dos planos não são alterados aqui.
        </p>
        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={Boolean(s.referral_program_enabled)}
              onChange={(e) => setForm({ ...s, referral_program_enabled: e.target.checked })}
            />
            Ativar programa de indicação
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={Boolean(s.coupons_enabled)}
              onChange={(e) => setForm({ ...s, coupons_enabled: e.target.checked })}
            />
            Ativar cupons de desconto
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Comissão de indicação (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              value={String(s.referral_commission_pct ?? 0)}
              onChange={(e) => setForm({ ...s, referral_commission_pct: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border bg-transparent"
              style={{ borderColor: "var(--line)" }}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Benefício em crédito (centavos)</span>
            <input
              type="number"
              min={0}
              value={String(s.referral_benefit_cents ?? 0)}
              onChange={(e) => setForm({ ...s, referral_benefit_cents: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border bg-transparent"
              style={{ borderColor: "var(--line)" }}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Dias de desconto por indicação</span>
            <input
              type="number"
              min={0}
              value={String(s.referral_benefit_days ?? 0)}
              onChange={(e) => setForm({ ...s, referral_benefit_days: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border bg-transparent"
              style={{ borderColor: "var(--line)" }}
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs text-muted-foreground">Regras exibidas às empresas</span>
            <textarea
              rows={2}
              value={String(s.referral_rules ?? "")}
              onChange={(e) => setForm({ ...s, referral_rules: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border bg-transparent"
              style={{ borderColor: "var(--line)" }}
            />
          </label>
        </div>
        <button
          type="button"
          disabled={saveSettings.isPending}
          onClick={() =>
            saveSettings.mutate({
              referral_program_enabled: Boolean(s.referral_program_enabled),
              referral_commission_pct: Number(s.referral_commission_pct ?? 0),
              referral_benefit_days: Number(s.referral_benefit_days ?? 0),
              referral_benefit_cents: Number(s.referral_benefit_cents ?? 0),
              referral_rules: String(s.referral_rules ?? ""),
              coupons_enabled: Boolean(s.coupons_enabled),
            })
          }
          className="cf-btn-primary px-4 py-2 text-sm"
        >
          Salvar regras comerciais
        </button>
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="text-lg font-bold">Cupons e campanhas</h2>
        <div className="grid sm:grid-cols-3 gap-2 text-sm">
          <input placeholder="Código (ex: BEMVINDO10)" value={coupon.code} onChange={(e) => setCoupon({ ...coupon, code: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          <input placeholder="Descrição" value={coupon.description} onChange={(e) => setCoupon({ ...coupon, description: e.target.value })} className="px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          <select value={coupon.discount_type} onChange={(e) => setCoupon({ ...coupon, discount_type: e.target.value })} className="px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }}>
            <option value="percent">Percentual (%)</option>
            <option value="fixed">Valor fixo (centavos)</option>
          </select>
          <input type="number" min={0} placeholder="Valor do desconto" value={coupon.discount_value} onChange={(e) => setCoupon({ ...coupon, discount_value: e.target.value })} className="px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          <input type="number" min={0} placeholder="Limite total (0 = ilimitado)" value={coupon.max_uses} onChange={(e) => setCoupon({ ...coupon, max_uses: e.target.value })} className="px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          <input type="date" value={coupon.valid_until} onChange={(e) => setCoupon({ ...coupon, valid_until: e.target.value })} className="px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {OFFICIAL_PLANS.map((p) => (
            <label key={p.slug} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={coupon.plan_slugs.includes(p.slug)}
                onChange={(e) =>
                  setCoupon({
                    ...coupon,
                    plan_slugs: e.target.checked
                      ? [...coupon.plan_slugs, p.slug]
                      : coupon.plan_slugs.filter((x) => x !== p.slug),
                  })
                }
              />
              {p.name}
            </label>
          ))}
        </div>
        <button type="button" disabled={createCoupon.isPending || coupon.code.trim().length < 3} onClick={() => createCoupon.mutate()} className="cf-btn-primary px-4 py-2 text-sm">
          Criar cupom
        </button>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-2 pr-3">Código</th>
                <th className="py-2 pr-3">Desconto</th>
                <th className="py-2 pr-3">Usos</th>
                <th className="py-2 pr-3">Validade</th>
                <th className="py-2 pr-3">Planos</th>
                <th className="py-2">Ativo</th>
              </tr>
            </thead>
            <tbody>
              {q.data.coupons.map((c) => (
                <tr key={String(c.id)} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 pr-3 font-mono">{String(c.code)}</td>
                  <td className="py-2 pr-3">
                    {c.discount_type === "percent" ? `${c.discount_value}%` : formatCurrencyBRL(Number(c.discount_value))}
                  </td>
                  <td className="py-2 pr-3">{String(c.used_count)} / {Number(c.max_uses) > 0 ? String(c.max_uses) : "∞"}</td>
                  <td className="py-2 pr-3">{c.valid_until ? formatDateBR(String(c.valid_until)) : "—"}</td>
                  <td className="py-2 pr-3">{Array.isArray(c.plan_slugs) && c.plan_slugs.length ? (c.plan_slugs as string[]).join(", ") : "Todos"}</td>
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() => toggleCoupon.mutate({ coupon_id: String(c.id), is_active: !c.is_active })}
                      className="cf-btn-secondary px-2 py-1 text-[11px]"
                    >
                      {c.is_active ? "Desativar" : "Ativar"}
                    </button>
                  </td>
                </tr>
              ))}
              {q.data.coupons.length === 0 ? (
                <tr><td colSpan={6} className="py-3 text-muted-foreground">Nenhum cupom cadastrado.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="grid sm:grid-cols-3 gap-2 text-sm pt-2">
          <input placeholder="Nome da campanha" value={campaign.name} onChange={(e) => setCampaign({ ...campaign, name: e.target.value })} className="px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          <input placeholder="Descrição" value={campaign.description} onChange={(e) => setCampaign({ ...campaign, description: e.target.value })} className="px-3 py-2 rounded-lg border bg-transparent sm:col-span-2" style={{ borderColor: "var(--line)" }} />
        </div>
        <button type="button" disabled={createCampaign.isPending || campaign.name.trim().length < 2} onClick={() => createCampaign.mutate()} className="cf-btn-secondary px-4 py-2 text-sm">
          Criar campanha
        </button>
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="text-lg font-bold">Indicações e benefícios</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-2 pr-3">Código</th>
                <th className="py-2 pr-3">Indicado</th>
                <th className="py-2 pr-3">Situação</th>
                <th className="py-2">Data</th>
              </tr>
            </thead>
            <tbody>
              {q.data.referrals.map((r) => (
                <tr key={String(r.id)} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 pr-3 font-mono">{String(r.referral_code)}</td>
                  <td className="py-2 pr-3">{String(r.referred_email || "—")}</td>
                  <td className="py-2 pr-3">{String(r.status)}{r.fraud_flag ? " · fraude" : ""}</td>
                  <td className="py-2">{formatDateBR(String(r.created_at))}</td>
                </tr>
              ))}
              {q.data.referrals.length === 0 ? (
                <tr><td colSpan={4} className="py-3 text-muted-foreground">Nenhuma indicação registrada.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="space-y-2">
          {q.data.benefits.map((b) => (
            <div key={String(b.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-xs" style={{ backgroundColor: "var(--card-2)" }}>
              <span>
                {String(b.kind)} · {formatCurrencyBRL(Number(b.amount_cents ?? 0))} · {String(b.status)}
              </span>
              {b.status === "pending" ? (
                <span className="flex gap-2">
                  <button type="button" onClick={() => decideBenefit.mutate({ benefit_id: String(b.id), status: "approved" })} className="cf-btn-primary px-2 py-1 text-[11px]">Aprovar</button>
                  <button type="button" onClick={() => decideBenefit.mutate({ benefit_id: String(b.id), status: "cancelled" })} className="cf-btn-secondary px-2 py-1 text-[11px]">Cancelar</button>
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
