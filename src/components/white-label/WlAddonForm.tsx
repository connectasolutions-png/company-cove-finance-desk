import { useState } from "react";
import { Save } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type WlAddonRow, type WlCatalogItemRow } from "@/services/advanced";

const PERIODICITIES = ["monthly", "quarterly", "semiannual", "annual", "lifetime"];

/** Etapa 63 — formulário de adicional contratável (mais empresas, usuários, IA ou módulo). */
export function WlAddonForm({
  addon,
  catalog,
  onDone,
  onCancel,
}: {
  addon: WlAddonRow | null;
  catalog: WlCatalogItemRow[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const { notify } = useApp();
  const [code, setCode] = useState(addon?.code ?? "");
  const [name, setName] = useState(addon?.name ?? "");
  const [description, setDescription] = useState(addon?.description ?? "");
  const [price, setPrice] = useState(String((addon?.price_cents ?? 0) / 100));
  const [periodicity, setPeriodicity] = useState(addon?.periodicity ?? "monthly");
  const [moduleKey, setModuleKey] = useState(addon?.module_key ?? "");
  const [extraCompanies, setExtraCompanies] = useState(String(addon?.extra_companies ?? 0));
  const [extraUsers, setExtraUsers] = useState(String(addon?.extra_users ?? 0));
  const [extraAi, setExtraAi] = useState(String(addon?.extra_ai_requests_month ?? 0));
  const [grantModule, setGrantModule] = useState("");
  const [grantLimit, setGrantLimit] = useState("0");
  const [grants, setGrants] = useState<Record<string, number>>(addon?.extra_module_grants ?? {});
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await advancedApi.whiteLabel.saveAddon({
        id: addon?.id,
        addon: {
          code,
          name,
          description,
          price_cents: Math.round(Number(price.replace(",", ".")) * 100) || 0,
          periodicity,
          module_key: moduleKey,
          extra_companies: Number(extraCompanies) || 0,
          extra_users: Number(extraUsers) || 0,
          extra_ai_requests_month: Number(extraAi) || 0,
          extra_module_grants: grants,
          active: addon?.active ?? true,
        },
      });
      notify(addon ? "Adicional atualizado." : "Adicional criado.", "good");
      onDone();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível salvar o adicional.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cf-card p-4 space-y-3">
      <h3 className="text-sm font-semibold">{addon ? `Editar adicional · ${addon.name}` : "Novo adicional"}</h3>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        <input className="cf-input" placeholder="Código (ex: add_empresas_10)" value={code} onChange={(e) => setCode(e.target.value)} />
        <input className="cf-input" placeholder="Nome do adicional" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="cf-input" placeholder="Preço (R$)" value={price} onChange={(e) => setPrice(e.target.value)} />
        <select className="cf-input" value={periodicity} onChange={(e) => setPeriodicity(e.target.value)}>
          {PERIODICITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <input className="cf-input" placeholder="+ Empresas" value={extraCompanies} onChange={(e) => setExtraCompanies(e.target.value)} />
        <input className="cf-input" placeholder="+ Usuários" value={extraUsers} onChange={(e) => setExtraUsers(e.target.value)} />
        <input className="cf-input" placeholder="+ IA/mês" value={extraAi} onChange={(e) => setExtraAi(e.target.value)} />
        <select className="cf-input" value={moduleKey} onChange={(e) => setModuleKey(e.target.value)}>
          <option value="">Sem módulo avulso</option>
          {catalog.map((m) => (
            <option key={m.module_key} value={m.module_key}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <textarea
        className="cf-input text-xs"
        rows={2}
        placeholder="Descrição do adicional"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="space-y-2">
        <p className="text-[11px] text-muted-foreground">
          Liberações extras por módulo (quantidade de empresas que podem receber o módulo)
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <select className="cf-input max-w-[220px]" value={grantModule} onChange={(e) => setGrantModule(e.target.value)}>
            <option value="">Selecione o módulo</option>
            {catalog.map((m) => (
              <option key={m.module_key} value={m.module_key}>
                {m.label}
              </option>
            ))}
          </select>
          <input className="cf-input max-w-[120px]" placeholder="Empresas" value={grantLimit} onChange={(e) => setGrantLimit(e.target.value)} />
          <button
            type="button"
            disabled={!grantModule || Number(grantLimit) <= 0}
            onClick={() => {
              setGrants((prev) => ({ ...prev, [grantModule]: Number(grantLimit) || 0 }));
              setGrantModule("");
              setGrantLimit("0");
            }}
            className="cf-btn-secondary px-3 py-1.5 text-xs"
          >
            Adicionar liberação
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(grants).map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px]" style={{ backgroundColor: "var(--card-2)" }}>
              {k}: {v} empresas
              <button
                type="button"
                onClick={() =>
                  setGrants((prev) => {
                    const next = { ...prev };
                    delete next[k];
                    return next;
                  })
                }
                className="text-muted-foreground"
              >
                ×
              </button>
            </span>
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
          <Save className="h-3.5 w-3.5" /> {addon ? "Salvar alterações" : "Criar adicional"}
        </button>
        {addon ? (
          <button type="button" onClick={onCancel} className="cf-btn-secondary px-3 py-1.5 text-xs">
            Cancelar edição
          </button>
        ) : null}
      </div>
    </section>
  );
}
