import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { centralApi, type FeaturesOverview } from "@/services/admin";
import { FEATURE_CATEGORIES, featureLabel } from "@/lib/features";

export function FeaturesCatalogTab({ data }: { data: FeaturesOverview }) {
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<
    Record<string, { is_active: boolean; is_special: boolean; depends_on: string[]; justification: string }>
  >({});
  const [message, setMessage] = useState("");

  const save = useMutation({
    mutationFn: (input: {
      feature_key: string;
      is_active: boolean;
      is_special: boolean;
      depends_on: string[];
      justification: string;
    }) => centralApi.saveCatalogFeature(input),
    onSuccess: () => {
      setMessage("Recurso atualizado. O cache de permissões foi invalidado.");
      qc.invalidateQueries({ queryKey: ["admin-features"] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const plansWithAccess = (featureKey: string) =>
    Object.entries(data.plan_matrix)
      .filter(([, row]) => row[featureKey] === "included" || row[featureKey] === "admin_only")
      .map(([slug]) => data.plans.find((p) => p.slug === slug)?.name ?? slug);

  const companiesUsing = (featureKey: string) =>
    data.overrides.filter((o) => o.feature_key === featureKey && o.state === "granted");

  return (
    <div className="space-y-4">
      {message ? (
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}
      {FEATURE_CATEGORIES.map((category) => {
        const items = data.catalog.filter((c) => c.category === category);
        if (items.length === 0) return null;
        return (
          <section key={category} className="cf-card p-4">
            <h4 className="text-sm font-semibold mb-2">{category}</h4>
            <ul className="space-y-3">
              {items.map((feature) => {
                const draft =
                  drafts[feature.feature_key] ?? {
                    is_active: feature.is_active,
                    is_special: feature.is_special,
                    depends_on: feature.depends_on ?? [],
                    justification: "",
                  };
                const dirty =
                  draft.is_active !== feature.is_active ||
                  draft.is_special !== feature.is_special ||
                  draft.depends_on.join(",") !== (feature.depends_on ?? []).join(",");
                const granted = companiesUsing(feature.feature_key);
                return (
                  <li key={feature.feature_key} className="py-3 border-t space-y-2" style={{ borderColor: "var(--border)" }}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {feature.label}{" "}
                          <span className="text-[10px] font-mono text-muted-foreground">{feature.feature_key}</span>
                        </p>
                        <p className="text-[11px] text-muted-foreground">{feature.description}</p>
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11px]">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.is_active}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [feature.feature_key]: { ...draft, is_active: e.target.checked },
                              }))
                            }
                          />
                          Ativo globalmente
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.is_special}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [feature.feature_key]: { ...draft, is_special: e.target.checked },
                              }))
                            }
                          />
                          Recurso especial
                        </label>
                      </div>
                    </div>

                    <p className="text-[11px] text-muted-foreground">
                      Planos com acesso: {plansWithAccess(feature.feature_key).join(", ") || "nenhum"} · Empresas com
                      liberação manual: {granted.length > 0 ? granted.map((g) => g.workspace_name || g.workspace_id).join(", ") : "nenhuma"}
                    </p>

                    <div className="grid gap-2 md:grid-cols-2">
                      <div className="flex flex-wrap gap-1.5">
                        {data.catalog
                          .filter((c) => c.feature_key !== feature.feature_key)
                          .map((c) => {
                            const checked = draft.depends_on.includes(c.feature_key);
                            return (
                              <label
                                key={c.feature_key}
                                className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border"
                                style={{ borderColor: "var(--border)" }}
                                title={c.label}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [feature.feature_key]: {
                                        ...draft,
                                        depends_on: e.target.checked
                                          ? [...draft.depends_on, c.feature_key]
                                          : draft.depends_on.filter((k) => k !== c.feature_key),
                                      },
                                    }))
                                  }
                                />
                                {c.label}
                              </label>
                            );
                          })}
                      </div>
                      <div className="flex gap-2">
                        <input
                          className="cf-input text-xs flex-1"
                          placeholder="Justificativa (obrigatória)"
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
                              is_active: draft.is_active,
                              is_special: draft.is_special,
                              depends_on: draft.depends_on,
                              justification: draft.justification.trim(),
                            })
                          }
                          className="cf-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                        >
                          <Save className="h-3 w-3" /> Salvar
                        </button>
                      </div>
                    </div>
                    {draft.depends_on.length > 0 ? (
                      <p className="text-[10px] text-muted-foreground">
                        Depende de: {draft.depends_on.map(featureLabel).join(", ")}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
