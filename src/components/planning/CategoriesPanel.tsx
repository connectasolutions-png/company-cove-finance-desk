import React, { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi } from "@/services/advanced";

interface CatRow {
  id: string;
  kind: string;
  name: string;
  parent_id: string | null;
  is_active: boolean;
}

export const CategoriesPanel: React.FC = () => {
  const { notify } = useApp();
  const [cats, setCats] = useState<CatRow[]>([]);
  const [rules, setRules] = useState<Array<Record<string, unknown>>>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"income" | "expense">("expense");
  const [parentId, setParentId] = useState("");
  const [ruleText, setRuleText] = useState("");
  const [ruleCategory, setRuleCategory] = useState("");
  const [ruleKind, setRuleKind] = useState<"income" | "expense">("expense");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, r, h] = await Promise.all([
        advancedApi.planning.categories(),
        advancedApi.planning.rules(),
        advancedApi.planning.classificationHistory(),
      ]);
      setCats(c as unknown as CatRow[]);
      setRules(r);
      setHistory(h);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar categorias.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addCategory() {
    if (name.trim().length < 2) return notify("Informe o nome da categoria.", "warn");
    try {
      await advancedApi.planning.createCategory({ name: name.trim(), kind, parent_id: parentId || null });
      setName("");
      setParentId("");
      notify("Categoria cadastrada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cadastrar.", "bad");
    }
  }

  async function addRule() {
    if (ruleText.trim().length < 2) return notify("Informe o texto da regra.", "warn");
    try {
      await advancedApi.planning.createRule({
        kind: ruleKind,
        match_field: "description",
        match_text: ruleText.trim(),
        category_id: ruleCategory || null,
      });
      setRuleText("");
      notify("Regra criada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar regra.", "bad");
    }
  }

  async function applyRules(dryRun: boolean) {
    try {
      const res = await advancedApi.planning.applyRules(dryRun);
      notify(
        dryRun
          ? `Simulação: ${res.matched} lançamento(s) seriam reclassificados.`
          : `${res.matched} lançamento(s) reclassificados.`,
        "info",
      );
      if (!dryRun) await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao aplicar regras.", "bad");
    }
  }

  const parents = cats.filter((c) => c.kind === kind && !c.parent_id);

  return (
    <div className="space-y-4 text-xs">
      <section className="cf-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold">Plano gerencial de contas</h2>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-2.5 py-1.5 inline-flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <select value={kind} onChange={(e) => setKind(e.target.value as "income" | "expense")} className="cf-input px-2 py-1.5">
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </select>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da categoria" className="cf-input px-2 py-1.5" />
          <select value={parentId} onChange={(e) => setParentId(e.target.value)} className="cf-input px-2 py-1.5">
            <option value="">Categoria principal (sem pai)</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <button type="button" onClick={() => void addCategory()} className="cf-btn-primary px-3 py-1.5 inline-flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> Adicionar
          </button>
        </div>
        {loading ? (
          <p style={{ color: "var(--ink-3)" }}>Carregando...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(["income", "expense"] as const).map((k) => (
              <div key={k} className="space-y-1">
                <p className="font-semibold" style={{ color: "var(--ink-2)" }}>{k === "income" ? "Receitas" : "Despesas"}</p>
                {cats.filter((c) => c.kind === k && !c.parent_id).map((c) => (
                  <div key={c.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span>{c.name}</span>
                      <button type="button" onClick={() => void advancedApi.planning.deleteCategory(c.id).then(load)} aria-label="Excluir categoria">
                        <Trash2 className="w-3.5 h-3.5" style={{ color: "var(--ink-3)" }} />
                      </button>
                    </div>
                    {cats.filter((s) => s.parent_id === c.id).map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2 pl-4" style={{ color: "var(--ink-2)" }}>
                        <span>↳ {s.name}</span>
                        <button type="button" onClick={() => void advancedApi.planning.deleteCategory(s.id).then(load)} aria-label="Excluir subcategoria">
                          <Trash2 className="w-3 h-3" style={{ color: "var(--ink-3)" }} />
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <h2 className="font-display text-base font-bold">Regras de classificação</h2>
        <div className="flex flex-wrap gap-2 items-end">
          <select value={ruleKind} onChange={(e) => setRuleKind(e.target.value as "income" | "expense")} className="cf-input px-2 py-1.5">
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </select>
          <input value={ruleText} onChange={(e) => setRuleText(e.target.value)} placeholder="Texto contido na descrição" className="cf-input px-2 py-1.5" />
          <select value={ruleCategory} onChange={(e) => setRuleCategory(e.target.value)} className="cf-input px-2 py-1.5">
            <option value="">Categoria de destino</option>
            {cats.filter((c) => c.kind === ruleKind).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button type="button" onClick={() => void addRule()} className="cf-btn-primary px-3 py-1.5">Criar regra</button>
          <button type="button" onClick={() => void applyRules(true)} className="cf-btn-secondary px-3 py-1.5">Simular aplicação</button>
          <button type="button" onClick={() => void applyRules(false)} className="cf-btn-secondary px-3 py-1.5">Aplicar em lote</button>
        </div>
        <ul className="space-y-1">
          {rules.map((r) => (
            <li key={String(r.id)} className="flex items-center justify-between gap-2">
              <span>
                {String(r.kind) === "income" ? "Receita" : "Despesa"} · contém “{String(r.match_text)}”
              </span>
              <button type="button" onClick={() => void advancedApi.planning.deleteRule(String(r.id)).then(load)} aria-label="Excluir regra">
                <Trash2 className="w-3.5 h-3.5" style={{ color: "var(--ink-3)" }} />
              </button>
            </li>
          ))}
          {rules.length === 0 ? <li style={{ color: "var(--ink-3)" }}>Nenhuma regra cadastrada.</li> : null}
        </ul>
        <p style={{ color: "var(--ink-3)" }}>
          Regras nunca alteram lançamentos antigos automaticamente: use “Simular” e depois “Aplicar em lote”.
        </p>
      </section>

      <section className="cf-card p-4 space-y-2">
        <h2 className="font-display text-base font-bold">Histórico de alterações</h2>
        <ul className="space-y-1 max-h-56 overflow-y-auto">
          {history.slice(0, 30).map((h) => (
            <li key={String(h.id)} style={{ color: "var(--ink-2)" }}>
              {new Date(String(h.created_at)).toLocaleString("pt-BR")} · {String(h.action)} ({String(h.entity)})
            </li>
          ))}
          {history.length === 0 ? <li style={{ color: "var(--ink-3)" }}>Sem alterações registradas.</li> : null}
        </ul>
      </section>
    </div>
  );
};
