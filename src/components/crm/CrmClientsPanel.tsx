import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Save, Search, Tag, Trash2, UserCog } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type CrmOverview, type CrmRelationship } from "@/services/advanced";
import { EmptyState } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const RISK_COLOR: Record<string, string> = { low: "var(--good)", medium: "var(--warn)", high: "var(--bad)" };
const RISK_LABEL: Record<string, string> = { low: "Baixo", medium: "Médio", high: "Alto" };

export const CrmClientsPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [newTagColor, setNewTagColor] = useState("#6366f1");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.crm.overview());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar clientes do CRM.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const relById = useMemo(() => {
    const map = new Map<string, CrmRelationship>();
    for (const r of data?.relationships ?? []) map.set(r.client_id, r);
    return map;
  }, [data]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.clients ?? []).filter((c) => {
      if (stageFilter && c.lifecycle_stage !== stageFilter) return false;
      if (tagFilter && !c.tags.includes(tagFilter)) return false;
      if (!term) return true;
      return (
        c.name.toLowerCase().includes(term) ||
        c.company_name.toLowerCase().includes(term) ||
        c.email.toLowerCase().includes(term)
      );
    });
  }, [data, search, stageFilter, tagFilter]);

  const selected = data?.clients.find((c) => c.id === selectedId) ?? null;

  function selectClient(id: string) {
    const c = data?.clients.find((x) => x.id === id);
    setSelectedId(id);
    setNotes(c?.internal_notes ?? "");
    setOwnerId(c?.owner_user_id ?? "");
    setTagsInput((c?.tags ?? []).join(", "));
  }

  async function saveClient() {
    if (!selected) return;
    setSaving(true);
    try {
      await advancedApi.crm.updateClient({
        client_id: selected.id,
        internal_notes: notes,
        owner_user_id: ownerId || null,
        tags: tagsInput
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      notify("Cadastro do cliente atualizado.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar cliente.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function createTag() {
    if (newTag.trim().length < 2) return notify("Informe o nome da etiqueta.", "warn");
    try {
      await advancedApi.crm.saveTag({ name: newTag.trim(), color: newTagColor });
      setNewTag("");
      notify("Etiqueta criada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar etiqueta.", "bad");
    }
  }

  async function removeTag(id: string) {
    try {
      await advancedApi.crm.deleteTag(id);
      notify("Etiqueta removida.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover etiqueta.", "bad");
    }
  }

  if (loading) return <div className="cf-card p-6 h-64 animate-pulse" />;
  if (!data) return <EmptyState icon={<UserCog className="h-6 w-6" />} title="Sem clientes para exibir" />;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--ink-3)" }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, empresa ou e-mail"
              className="cf-input w-full pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="cf-input px-3 py-2 text-sm">
            <option value="">Todas as etapas</option>
            {data.stages.map((s) => (
              <option key={s.stage_key} value={s.stage_key}>
                {s.label}
              </option>
            ))}
          </select>
          <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="cf-input px-3 py-2 text-sm">
            <option value="">Todas as etiquetas</option>
            {data.tags.map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1">
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
          <span className="text-xs font-semibold inline-flex items-center gap-1">
            <Tag className="h-3.5 w-3.5" /> Etiquetas personalizadas
          </span>
          {data.tags.map((t) => (
            <span
              key={t.id}
              className="text-[11px] px-2 py-0.5 rounded-full inline-flex items-center gap-1"
              style={{ backgroundColor: "var(--card-3)", color: t.color }}
            >
              {t.name}
              <button type="button" onClick={() => void removeTag(t.id)} aria-label={`Remover ${t.name}`}>
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
          <input
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder="Nova etiqueta"
            className="cf-input px-2 py-1 text-xs w-32"
            maxLength={40}
          />
          <input
            type="color"
            value={newTagColor}
            onChange={(e) => setNewTagColor(e.target.value)}
            className="h-7 w-9 rounded border"
            aria-label="Cor da etiqueta"
          />
          <button type="button" onClick={() => void createTag()} className="cf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1">
            <Plus className="h-3.5 w-3.5" /> Adicionar
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="cf-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ color: "var(--ink-3)" }}>
                <th className="text-left p-3">Cliente</th>
                <th className="text-left p-3">Etapa</th>
                <th className="text-left p-3">Responsável</th>
                <th className="text-right p-3">Score</th>
                <th className="text-right p-3">Vencido</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const rel = relById.get(c.id);
                const stage = data.stages.find((s) => s.stage_key === c.lifecycle_stage);
                const owner = data.owners.find((o) => o.id === c.owner_user_id);
                return (
                  <tr
                    key={c.id}
                    onClick={() => selectClient(c.id)}
                    className="cursor-pointer border-t"
                    style={{
                      borderColor: "var(--line)",
                      backgroundColor: selectedId === c.id ? "var(--card-3)" : "transparent",
                    }}
                  >
                    <td className="p-3">
                      <p className="font-semibold">{c.name}</p>
                      <p style={{ color: "var(--ink-3)" }}>{c.company_name || c.email || "—"}</p>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ color: stage?.color ?? "var(--ink-2)", backgroundColor: "var(--card-3)" }}>
                        {stage?.label ?? c.lifecycle_stage}
                      </span>
                    </td>
                    <td className="p-3">{owner?.name ?? "—"}</td>
                    <td className="p-3 text-right font-mono-num font-semibold" style={{ color: rel ? RISK_COLOR[rel.churn_risk] : "var(--ink-2)" }}>
                      {rel ? `${rel.health_score} · ${RISK_LABEL[rel.churn_risk]}` : "—"}
                    </td>
                    <td className="p-3 text-right font-mono-num">{rel ? formatCurrencyBRL(rel.overdue_cents) : "—"}</td>
                  </tr>
                );
              })}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center" style={{ color: "var(--ink-3)" }}>
                    Nenhum cliente encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <aside className="cf-card p-4 space-y-3">
          {!selected ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Selecione um cliente na lista para editar responsável, etiquetas e observações internas.
            </p>
          ) : (
            <>
              <div>
                <p className="font-semibold">{selected.name}</p>
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  {selected.company_name || selected.email || "Sem empresa informada"}
                </p>
              </div>
              <label className="block text-xs space-y-1">
                <span>Responsável pelo relacionamento</span>
                <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
                  <option value="">Sem responsável definido</option>
                  {data.owners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs space-y-1">
                <span>Etiquetas (separadas por vírgula)</span>
                <input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
              </label>
              <label className="block text-xs space-y-1">
                <span>Observações internas</span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="cf-input w-full px-3 py-2 text-sm min-h-[110px]"
                  maxLength={4000}
                />
              </label>
              <button
                type="button"
                onClick={() => void saveClient()}
                disabled={saving}
                className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Save className="h-3.5 w-3.5" /> {saving ? "Salvando..." : "Salvar cadastro"}
              </button>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
