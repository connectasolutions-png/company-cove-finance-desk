import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { centralApi, type FeaturePlanRow, type FeaturesOverview } from "@/services/admin";
import { FEATURE_CATEGORIES, FEATURE_STATE_LABEL, type FeatureState } from "@/lib/features";
import { OFFICIAL_PLANS } from "@/lib/plans";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function limitLabel(value: number | null, suffix: string): string {
  return value === null || value === undefined ? "Ilimitado" : `${value} ${suffix}`;
}

function PlanCommercialEditor({ plan }: { plan: FeaturePlanRow }) {
  const qc = useQueryClient();
  const [name, setName] = useState(plan.name);
  const [description, setDescription] = useState(plan.description ?? "");
  const [price, setPrice] = useState((plan.monthly_price_cents / 100).toFixed(2));
  const [billing, setBilling] = useState(plan.billing_type);
  const [trialDays, setTrialDays] = useState(String(plan.trial_days ?? 0));
  const [memberLimit, setMemberLimit] = useState(plan.member_limit === null ? "" : String(plan.member_limit));
  const [clientLimit, setClientLimit] = useState(plan.client_limit === null ? "" : String(plan.client_limit));
  const [chargeLimit, setChargeLimit] = useState(plan.charge_limit === null ? "" : String(plan.charge_limit));
  const [messageLimit, setMessageLimit] = useState(
    plan.monthly_message_limit === null ? "" : String(plan.monthly_message_limit),
  );
  const [whatsappInstances, setWhatsappInstances] = useState(String(plan.max_whatsapp_instances ?? 1));
  const [aiLimit, setAiLimit] = useState(String(plan.ai_limit_month ?? 0));
  const [allowOwnEvolution, setAllowOwnEvolution] = useState(Boolean(plan.allow_own_evolution));
  const [allowCustomDomain, setAllowCustomDomain] = useState(Boolean(plan.allow_custom_domain));
  const [allowWhiteLabel, setAllowWhiteLabel] = useState(Boolean(plan.allow_white_label));
  const [active, setActive] = useState(plan.active);
  const [justification, setJustification] = useState("");
  const [feedback, setFeedback] = useState("");

  const save = useMutation({
    mutationFn: () =>
      centralApi.updatePlan({
        plan_slug: plan.slug,
        name,
        description,
        monthly_price_cents: Math.round(Number(price.replace(",", ".")) * 100),
        billing_type: billing,
        trial_days: Number(trialDays) || 0,
        member_limit: memberLimit === "" ? null : Number(memberLimit),
        client_limit: clientLimit === "" ? null : Number(clientLimit),
        charge_limit: chargeLimit === "" ? null : Number(chargeLimit),
        monthly_message_limit: messageLimit === "" ? null : Number(messageLimit),
        max_whatsapp_instances: Number(whatsappInstances) || 0,
        ai_limit_month: Number(aiLimit) || 0,
        allow_own_evolution: allowOwnEvolution,
        allow_custom_domain: allowCustomDomain,
        allow_white_label: allowWhiteLabel,
        active,
        justification: justification.trim(),
      }),
    onSuccess: () => {
      setFeedback("Plano atualizado. Página inicial, checkout e administração usam a mesma fonte.");
      setJustification("");
      qc.invalidateQueries({ queryKey: ["admin-features"] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  return (
    <section className="cf-card p-4 space-y-3">
      <div>
        <h4 className="text-sm font-semibold">Configuração comercial do plano {plan.name}</h4>
        <p className="text-[11px] text-muted-foreground">
          Nome, descrição, preço, periodicidade, limites e recursos. Toda alteração exige justificativa e fica registrada na auditoria.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs space-y-1">
          <span>Nome do plano</span>
          <input className="cf-input text-xs w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        <label className="text-xs space-y-1">
          <span>Preço (R$)</span>
          <input className="cf-input text-xs w-full" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
        </label>
        <label className="text-xs space-y-1">
          <span>Periodicidade</span>
          <select className="cf-input text-xs w-full" value={billing} onChange={(e) => setBilling(e.target.value)}>
            <option value="trial">Trial gratuito</option>
            <option value="monthly">Mensal</option>
            <option value="lifetime">Pagamento único</option>
          </select>
        </label>
        <label className="text-xs space-y-1 sm:col-span-2 lg:col-span-3">
          <span>Descrição</span>
          <input className="cf-input text-xs w-full" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} />
        </label>
        <label className="text-xs space-y-1">
          <span>Dias de trial</span>
          <input className="cf-input text-xs w-full" type="number" min={0} value={trialDays} onChange={(e) => setTrialDays(e.target.value)} />
        </label>
        <label className="text-xs space-y-1">
          <span>Limite de usuários (vazio = ilimitado)</span>
          <input className="cf-input text-xs w-full" type="number" min={0} value={memberLimit} onChange={(e) => setMemberLimit(e.target.value)} />
        </label>
        <label className="text-xs space-y-1">
          <span>Limite de clientes (vazio = ilimitado)</span>
          <input className="cf-input text-xs w-full" type="number" min={0} value={clientLimit} onChange={(e) => setClientLimit(e.target.value)} />
        </label>
        <label className="text-xs space-y-1">
          <span>Limite de cobranças/mês</span>
          <input className="cf-input text-xs w-full" type="number" min={0} value={chargeLimit} onChange={(e) => setChargeLimit(e.target.value)} />
        </label>
        <label className="text-xs space-y-1">
          <span>Limite de mensagens/mês</span>
          <input className="cf-input text-xs w-full" type="number" min={0} value={messageLimit} onChange={(e) => setMessageLimit(e.target.value)} />
        </label>
        <label className="text-xs space-y-1">
          <span>Instâncias WhatsApp (0 = ilimitado)</span>
          <input className="cf-input text-xs w-full" type="number" min={0} value={whatsappInstances} onChange={(e) => setWhatsappInstances(e.target.value)} />
        </label>
        <label className="text-xs space-y-1">
          <span>Limite de IA/mês (0 = não incluído; ilimitado só no plano ilimitado)</span>
          <input className="cf-input text-xs w-full" type="number" min={0} value={aiLimit} onChange={(e) => setAiLimit(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-4 text-xs">
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={allowOwnEvolution} onChange={(e) => setAllowOwnEvolution(e.target.checked)} />
          Evolution API própria
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={allowCustomDomain} onChange={(e) => setAllowCustomDomain(e.target.checked)} />
          Domínio personalizado
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={allowWhiteLabel} onChange={(e) => setAllowWhiteLabel(e.target.checked)} />
          White Label
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Plano ativo
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="cf-input text-xs flex-1 min-w-[220px]"
          placeholder="Justificativa da alteração comercial (obrigatória)"
          value={justification}
          onChange={(e) => setJustification(e.target.value)}
          maxLength={600}
        />
        <button
          type="button"
          disabled={justification.trim().length < 5 || save.isPending}
          onClick={() => save.mutate()}
          className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <Save className="h-3.5 w-3.5" /> Salvar plano
        </button>
      </div>
      {feedback ? <p className="text-xs" style={{ color: "var(--ink-2)" }}>{feedback}</p> : null}
    </section>
  );
}

export function FeaturesPlansTab({ data }: { data: FeaturesOverview }) {
  const qc = useQueryClient();
  const [planSlug, setPlanSlug] = useState(data.plans[0]?.slug ?? "gratuito");
  const [drafts, setDrafts] = useState<Record<string, { state: string; justification: string }>>({});
  const [message, setMessage] = useState("");

  const plan = data.plans.find((p) => p.slug === planSlug) ?? data.plans[0];
  const matrix = data.plan_matrix[planSlug] ?? {};

  const grouped = useMemo(() => {
    return FEATURE_CATEGORIES.map((category) => ({
      category,
      items: data.catalog.filter((c) => c.category === category),
    })).filter((g) => g.items.length > 0);
  }, [data.catalog]);

  const save = useMutation({
    mutationFn: (input: { feature_key: string; state: string; justification: string }) =>
      centralApi.savePlanFeature({ plan_slug: planSlug, ...input }),
    onSuccess: () => {
      setMessage("Matriz do plano atualizada. O cache de permissões foi invalidado.");
      qc.invalidateQueries({ queryKey: ["admin-features"] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const includedCount = Object.values(matrix).filter((s) => s === "included").length;
  const adminOnlyCount = Object.values(matrix).filter((s) => s === "admin_only").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {data.plans.map((p) => (
          <button
            key={p.slug}
            type="button"
            onClick={() => {
              setPlanSlug(p.slug);
              setDrafts({});
              setMessage("");
            }}
            className={p.slug === planSlug ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}
          >
            {p.name}
          </button>
        ))}
      </div>

      {plan ? (
        <section className="cf-card p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="text-xs text-muted-foreground">
                {plan.billing_type === "lifetime"
                  ? `${money(plan.monthly_price_cents)} — pagamento único, sem renovação`
                  : plan.billing_type === "trial"
                    ? `${money(plan.monthly_price_cents)} — trial de ${plan.trial_days} dias`
                    : `${money(plan.monthly_price_cents)}/mês`}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span>Usuários: {limitLabel(plan.member_limit, "")}</span>
              <span>Clientes: {limitLabel(plan.client_limit, "")}</span>
              <span>Cobranças: {limitLabel(plan.charge_limit, "")}</span>
              <span>Mensagens/mês: {limitLabel(plan.monthly_message_limit, "")}</span>
              <span>
                WhatsApp:{" "}
                {plan.max_whatsapp_instances && plan.max_whatsapp_instances > 0
                  ? `${plan.max_whatsapp_instances} instância${plan.max_whatsapp_instances > 1 ? "s" : ""}`
                  : "Ilimitado"}
              </span>
              <span>
                IA/mês:{" "}
                {plan.is_unlimited
                  ? "Ilimitado"
                  : plan.ai_limit_month
                    ? limitLabel(plan.ai_limit_month, "")
                    : "Não incluído"}
              </span>
              <span>White Label: {plan.allow_white_label ? "Permitido" : "Não incluído"}</span>
              <span>Domínio próprio: {plan.allow_custom_domain ? "Permitido" : "Não incluído"}</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Recursos incluídos: <strong>{includedCount}</strong> · Somente com liberação administrativa:{" "}
            <strong>{adminOnlyCount}</strong>. Os limites acima não são alterados por esta matriz.
          </p>
          {(() => {
            const official = OFFICIAL_PLANS.find((p) => p.slug === plan.slug);
            if (!official) return null;
            return (
              <div className="mt-3 rounded-lg p-3 text-xs" style={{ backgroundColor: "var(--card-2)", boxShadow: "inset 0 0 0 1px var(--line)" }}>
                <p className="font-semibold" style={{ color: "var(--ink)" }}>
                  Posicionamento comercial exibido na página pública
                </p>
                {official.tagline ? (
                  <p className="mt-1" style={{ color: "var(--accent)" }}>
                    {official.tagline}
                    {official.badge ? ` · selo: ${official.badge}` : ""}
                  </p>
                ) : null}
                {official.audience ? (
                  <p className="mt-1" style={{ color: "var(--ink-2)" }}>
                    Indicado para: {official.audience}
                  </p>
                ) : null}
                {official.inheritsFrom ? (
                  <p className="mt-1" style={{ color: "var(--ink-2)" }}>
                    Inclui todos os recursos do plano{" "}
                    {OFFICIAL_PLANS.find((p) => p.slug === official.inheritsFrom)?.name ?? official.inheritsFrom}.
                  </p>
                ) : null}
              </div>
            );
          })()}
        </section>
      ) : null}

      {message ? (
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}

      {plan ? <PlanCommercialEditor key={plan.slug} plan={plan} /> : null}

      {grouped.map((group) => (
        <section key={group.category} className="cf-card p-4">
          <h4 className="text-sm font-semibold mb-2">{group.category}</h4>
          <ul className="space-y-2">
            {group.items.map((feature) => {
              const current = matrix[feature.feature_key] ?? "blocked";
              const draft = drafts[feature.feature_key] ?? { state: current, justification: "" };
              const dirty = draft.state !== current;
              return (
                <li
                  key={feature.feature_key}
                  className="grid gap-2 md:grid-cols-[1fr_190px_1fr_auto] md:items-center py-2 border-t"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {feature.label}
                      {feature.is_special ? (
                        <span className="ml-2 text-[10px] uppercase tracking-wide" style={{ color: "var(--warn)" }}>
                          especial
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{feature.description}</p>
                  </div>
                  <select
                    className="cf-input text-xs"
                    value={draft.state}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [feature.feature_key]: { ...draft, state: e.target.value },
                      }))
                    }
                  >
                    {(Object.keys(FEATURE_STATE_LABEL) as FeatureState[]).map((st) => (
                      <option key={st} value={st}>
                        {FEATURE_STATE_LABEL[st]}
                      </option>
                    ))}
                  </select>
                  <input
                    className="cf-input text-xs"
                    placeholder="Justificativa (obrigatória para salvar)"
                    value={draft.justification}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [feature.feature_key]: { ...draft, justification: e.target.value },
                      }))
                    }
                    maxLength={600}
                  />
                  <button
                    type="button"
                    disabled={!dirty || draft.justification.trim().length < 5 || save.isPending}
                    onClick={() =>
                      save.mutate({
                        feature_key: feature.feature_key,
                        state: draft.state,
                        justification: draft.justification.trim(),
                      })
                    }
                    className="cf-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                  >
                    <Save className="h-3 w-3" /> Salvar
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
