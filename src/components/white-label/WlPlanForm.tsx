import { useState } from "react";
import { Save } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type WlCatalogItemRow, type WlPlanRow } from "@/services/advanced";

const PERIODICITIES = [
  { value: "monthly", label: "Mensal" },
  { value: "quarterly", label: "Trimestral" },
  { value: "semiannual", label: "Semestral" },
  { value: "annual", label: "Anual" },
  { value: "lifetime", label: "Vitalício" },
];

/** Etapa 63 — formulário de criação/edição de plano White Label (administrador principal). */
export function WlPlanForm({
  plan,
  catalog,
  onDone,
  onCancel,
}: {
  plan: WlPlanRow | null;
  catalog: WlCatalogItemRow[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const { notify } = useApp();
  const [code, setCode] = useState(plan?.code ?? "");
  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [price, setPrice] = useState(String((plan?.price_cents ?? 0) / 100));
  const [periodicity, setPeriodicity] = useState(plan?.periodicity ?? "monthly");
  const [trialDays, setTrialDays] = useState(String(plan?.trial_days ?? 0));
  const [maxCompanies, setMaxCompanies] = useState(String(Number(plan?.limits?.["max_companies"] ?? 0)));
  const [maxUsers, setMaxUsers] = useState(String(Number(plan?.limits?.["max_users"] ?? 0)));
  const [maxAi, setMaxAi] = useState(String(Number(plan?.limits?.["max_ai_requests_month"] ?? 0)));
  const [modules, setModules] = useState<string[]>(plan?.included_modules ?? []);
  const [busy, setBusy] = useState(false);

  const toggleModule = (key: string) =>
    setModules((prev) => (prev.includes(key) ? prev.filter((m) => m !== key) : [...prev, key]));

  async function save() {
    setBusy(true);
    try {
      await advancedApi.whiteLabel.savePlan({
        id: plan?.id,
        plan: {
          code,
          name,
          description,
          price_cents: Math.round(Number(price.replace(",", ".")) * 100) || 0,
          periodicity,
          trial_days: Number(trialDays) || 0,
          limits: {
            max_companies: Number(maxCompanies) || 0,
            max_users: Number(maxUsers) || 0,
            max_ai_requests_month: Number(maxAi) || 0,
          },
          included_modules: modules,
          active: plan?.active ?? true,
          sort_order: plan?.sort_order ?? 100,
        },
      });
      notify(plan ? "Plano atualizado." : "Plano criado.", "good");
      onDone();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível salvar o plano.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cf-card p-4 space-y-3">
      <h3 className="text-sm font-semibold">{plan ? `Editar plano · ${plan.name}` : "Novo plano White Label"}</h3>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        <input className="cf-input" placeholder="Código (ex: wl_pro)" value={code} onChange={(e) => setCode(e.target.value)} />
        <input className="cf-input" placeholder="Nome do plano" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="cf-input" placeholder="Preço (R$)" value={price} onChange={(e) => setPrice(e.target.value)} />
        <select className="cf-input" value={periodicity} onChange={(e) => setPeriodicity(e.target.value)}>
          {PERIODICITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <input className="cf-input" placeholder="Dias de avaliação" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} />
        <input className="cf-input" placeholder="Máx. empresas (0 = ilimitado)" value={maxCompanies} onChange={(e) => setMaxCompanies(e.target.value)} />
        <input className="cf-input" placeholder="Máx. usuários (0 = ilimitado)" value={maxUsers} onChange={(e) => setMaxUsers(e.target.value)} />
        <input className="cf-input" placeholder="Máx. IA/mês (0 = ilimitado)" value={maxAi} onChange={(e) => setMaxAi(e.target.value)} />
      </div>
      <textarea
        className="cf-input text-xs"
        rows={2}
        placeholder="Descrição comercial do plano"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div>
        <p className="text-[11px] text-muted-foreground mb-1.5">Módulos incluídos no plano</p>
        <div className="flex flex-wrap gap-1.5">
          {catalog.map((m) => (
            <label
              key={m.module_key}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] cursor-pointer"
              style={{ backgroundColor: "var(--card-2)" }}
            >
              <input type="checkbox" checked={modules.includes(m.module_key)} onChange={() => toggleModule(m.module_key)} />
              {m.label}
            </label>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || name.trim().length < 2 || code.trim().length < 2}
          onClick={() => void save()}
          className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <Save className="h-3.5 w-3.5" /> {plan ? "Salvar alterações" : "Criar plano"}
        </button>
        {plan ? (
          <button type="button" onClick={onCancel} className="cf-btn-secondary px-3 py-1.5 text-xs">
            Cancelar edição
          </button>
        ) : null}
      </div>
    </section>
  );
}
