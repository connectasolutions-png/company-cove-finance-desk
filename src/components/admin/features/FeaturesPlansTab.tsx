import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { centralApi, type FeaturesOverview } from "@/services/admin";
import { FEATURE_CATEGORIES, FEATURE_STATE_LABEL, type FeatureState } from "@/lib/features";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function limitLabel(value: number | null, suffix: string): string {
  return value === null || value === undefined ? "Ilimitado" : `${value} ${suffix}`;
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
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Recursos incluídos: <strong>{includedCount}</strong> · Somente com liberação administrativa:{" "}
            <strong>{adminOnlyCount}</strong>. Os limites acima não são alterados por esta matriz.
          </p>
        </section>
      ) : null}

      {message ? (
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}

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
