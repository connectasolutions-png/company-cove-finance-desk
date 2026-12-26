import { useCallback, useEffect, useState } from "react";
import { Boxes, Layers, PackagePlus, RefreshCw, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type WlAddonRow, type WlCatalogPayload, type WlPlanRow } from "@/services/advanced";
import { adminPartnerApi } from "@/services/partner";
import { WlPlanForm } from "./WlPlanForm";
import { WlAddonForm } from "./WlAddonForm";
import { WlLicenseAdmin } from "./WlLicenseAdmin";

type TabKey = "catalog" | "plans" | "addons" | "licenses";

const TABS: Array<{ key: TabKey; label: string; icon: typeof Layers }> = [
  { key: "catalog", label: "Catálogo de módulos", icon: Boxes },
  { key: "plans", label: "Planos White Label", icon: Layers },
  { key: "addons", label: "Adicionais", icon: PackagePlus },
  { key: "licenses", label: "Licenças de compradores", icon: ShieldCheck },
];

/**
 * Etapa 63 — Área administrativa comercial do licenciamento White Label.
 * Exclusiva do administrador principal (validação também no servidor).
 */
export function WlLicensingPanel() {
  const { notify } = useApp();
  const [tab, setTab] = useState<TabKey>("catalog");
  const [data, setData] = useState<WlCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [partners, setPartners] = useState<Array<{ id: string; name: string }>>([]);
  const [editingPlan, setEditingPlan] = useState<WlPlanRow | null>(null);
  const [editingAddon, setEditingAddon] = useState<WlAddonRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.whiteLabel.catalog());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar o catálogo.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
    adminPartnerApi
      .list()
      .then((res) => {
        setPartners(
          (res.partners ?? []).map((p) => ({
            id: String((p as unknown as Record<string, unknown>)["id"] ?? ""),
            name: String((p as unknown as Record<string, unknown>)["commercial_name"] ?? "Comprador"),
          })),
        );
      })
      .catch(() => undefined);
  }, [load]);

  const catalog = data?.catalog ?? [];
  const plans = data?.plans ?? [];
  const addons = data?.addons ?? [];

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="cf-eyebrow">Central Administrativa · Comercial</p>
          <h2 className="text-xl font-semibold">Catálogo de módulos, planos e licenciamento White Label</h2>
          <p className="text-xs text-muted-foreground mt-1 max-w-3xl">
            Defina módulos comercializáveis, planos, preços, periodicidade, limites, adicionais e a situação das licenças
            dos compradores White Label. Toda alteração é auditada e não modifica dados financeiros das empresas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      </header>

      <nav className="flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={
                tab === t.key
                  ? "cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  : "cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
              }
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </nav>

      {loading ? <p className="text-xs text-muted-foreground">Carregando catálogo comercial...</p> : null}

      {!loading && tab === "catalog" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {catalog.map((item) => (
            <article key={item.module_key} className="cf-card p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{item.label}</h3>
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{item.category}</span>
              </div>
              <p className="text-xs text-muted-foreground">{item.description}</p>
              <p className="text-[11px] text-muted-foreground">
                <strong>Chave:</strong> <span className="font-mono">{item.module_key}</span>
              </p>
              <p className="text-[11px] text-muted-foreground">
                <strong>Dependências:</strong>{" "}
                {item.dependencies.length ? item.dependencies.join(", ") : "Nenhuma"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                <strong>Requisitos:</strong>{" "}
                {item.requirements.length ? item.requirements.join(" · ") : "Nenhum"}
              </p>
              <p className="text-[11px]">
                <span
                  className="inline-flex rounded-full px-2 py-0.5 text-[10px]"
                  style={{
                    backgroundColor: "var(--card-2)",
                    color: item.commercially_available ? "var(--good, var(--ink))" : "var(--warn)",
                  }}
                >
                  {item.commercially_available ? "Disponível comercialmente" : "Indisponível comercialmente"}
                </span>
              </p>
            </article>
          ))}
          {catalog.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhum módulo cadastrado no catálogo.</p>
          ) : null}
        </div>
      ) : null}

      {!loading && tab === "plans" ? (
        <div className="space-y-3">
          <WlPlanForm
            key={editingPlan?.id ?? "new-plan"}
            plan={editingPlan}
            catalog={catalog}
            onDone={() => {
              setEditingPlan(null);
              void load();
            }}
            onCancel={() => setEditingPlan(null)}
          />
          <div className="overflow-x-auto cf-card p-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2 pr-3">Plano</th>
                  <th className="py-2 pr-3">Preço</th>
                  <th className="py-2 pr-3">Periodicidade</th>
                  <th className="py-2 pr-3">Avaliação</th>
                  <th className="py-2 pr-3">Módulos</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">
                      <p className="font-medium">{p.name}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">{p.code}</p>
                    </td>
                    <td className="py-2 pr-3">
                      {(Number(p.price_cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                    </td>
                    <td className="py-2 pr-3">{p.periodicity}</td>
                    <td className="py-2 pr-3">{p.trial_days} dias</td>
                    <td className="py-2 pr-3">{p.included_modules.length}</td>
                    <td className="py-2 pr-3">{p.active ? "Ativo" : "Inativo"}</td>
                    <td className="py-2">
                      <span className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingPlan(p)}
                          className="cf-btn-secondary px-2 py-1 text-[11px]"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await advancedApi.whiteLabel.togglePlan({ id: p.id, active: !p.active });
                              notify(p.active ? "Plano desativado." : "Plano ativado.", "good");
                              await load();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : "Falha ao atualizar plano.", "bad");
                            }
                          }}
                          className="cf-btn-secondary px-2 py-1 text-[11px]"
                        >
                          {p.active ? "Desativar" : "Ativar"}
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
                {plans.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-3 text-muted-foreground">
                      Nenhum plano White Label cadastrado.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {!loading && tab === "addons" ? (
        <div className="space-y-3">
          <WlAddonForm
            key={editingAddon?.id ?? "new-addon"}
            addon={editingAddon}
            catalog={catalog}
            onDone={() => {
              setEditingAddon(null);
              void load();
            }}
            onCancel={() => setEditingAddon(null)}
          />
          <div className="grid gap-3 md:grid-cols-2">
            {addons.map((a) => (
              <article key={a.id} className="cf-card p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{a.name}</h3>
                  <span className="text-[10px] text-muted-foreground">{a.active ? "Ativo" : "Inativo"}</span>
                </div>
                <p className="text-xs text-muted-foreground">{a.description}</p>
                <p className="text-[11px] text-muted-foreground">
                  {(Number(a.price_cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} ·{" "}
                  {a.periodicity}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  +{a.extra_companies} empresas · +{a.extra_users} usuários · +{a.extra_ai_requests_month} IA/mês
                  {a.module_key ? ` · módulo ${a.module_key}` : ""}
                </p>
                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingAddon(a)}
                    className="cf-btn-secondary px-2 py-1 text-[11px]"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await advancedApi.whiteLabel.toggleAddon({ id: a.id, active: !a.active });
                        notify(a.active ? "Adicional desativado." : "Adicional ativado.", "good");
                        await load();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : "Falha ao atualizar adicional.", "bad");
                      }
                    }}
                    className="cf-btn-secondary px-2 py-1 text-[11px]"
                  >
                    {a.active ? "Desativar" : "Ativar"}
                  </button>
                </div>
              </article>
            ))}
            {addons.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum adicional cadastrado.</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {!loading && tab === "licenses" ? (
        <WlLicenseAdmin partners={partners} plans={plans} addons={addons} onChanged={() => void load()} />
      ) : null}
    </div>
  );
}
