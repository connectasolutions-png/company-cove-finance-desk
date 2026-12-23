import React, { useCallback, useEffect, useState } from "react";
import { FileText, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type ContractTemplate } from "@/services/advanced";
import { EmptyState } from "@/components/advanced/PageHeader";

const VARIABLES = [
  "empresa_nome",
  "empresa_cnpj",
  "empresa_endereco",
  "empresa_email",
  "empresa_telefone",
  "cliente_nome",
  "cliente_documento",
  "cliente_email",
  "cliente_endereco",
  "contrato_nome",
  "contrato_descricao",
  "contrato_valor",
  "contrato_periodicidade",
  "contrato_inicio",
  "contrato_fim",
  "contrato_dia_vencimento",
  "contrato_condicoes_pagamento",
  "contrato_servicos",
  "data_hoje",
];

export const ContractTemplatesPanel: React.FC = () => {
  const { notify } = useApp();
  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ContractTemplate | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTemplates(await advancedApi.contracts.templates());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar modelos.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setName("");
    setDescription("");
    setBody("");
    setIsDefault(false);
  }

  function openEdit(t: ContractTemplate) {
    setEditing(t);
    setName(t.name);
    setDescription(t.description);
    setBody(t.body);
    setIsDefault(t.is_default);
  }

  async function save() {
    if (name.trim().length < 2) return notify("Informe o nome do modelo.", "warn");
    setSaving(true);
    try {
      await advancedApi.contracts.saveTemplate(
        { name: name.trim(), description: description.trim(), body, is_default: isDefault, is_active: true },
        editing?.id,
      );
      notify("Modelo de contrato salvo.", "good");
      openNew();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar modelo.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    try {
      await advancedApi.contracts.deleteTemplate(id);
      notify("Modelo removido.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover modelo.", "bad");
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <section className="cf-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold flex items-center gap-1.5">
              <FileText className="h-4 w-4" /> Modelos personalizáveis
            </p>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => void load()} className="cf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={openNew} className="cf-btn-primary px-2.5 py-1 text-xs inline-flex items-center gap-1">
                <Plus className="h-3.5 w-3.5" /> Novo
              </button>
            </div>
          </div>
          {templates.length === 0 ? (
            <EmptyState title="Nenhum modelo cadastrado" hint="Crie um modelo para gerar contratos em PDF." />
          ) : (
            <ul className="space-y-2">
              {templates.map((t) => (
                <li
                  key={t.id}
                  className="rounded-lg p-3 text-xs space-y-1 cursor-pointer"
                  style={{ backgroundColor: editing?.id === t.id ? "var(--card-3)" : "var(--card-2)" }}
                  onClick={() => openEdit(t)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{t.name}</p>
                      <p style={{ color: "var(--ink-3)" }}>{t.description || "Sem descrição"}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {t.is_default ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold" style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}>
                          Padrão
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void remove(t.id);
                        }}
                        aria-label={`Excluir modelo ${t.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="cf-card p-4 space-y-3">
          <p className="text-sm font-semibold">{editing ? `Editando: ${editing.name}` : "Novo modelo de contrato"}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs space-y-1">
              <span>Nome do modelo</span>
              <input value={name} onChange={(e) => setName(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" maxLength={140} />
            </label>
            <label className="block text-xs space-y-1">
              <span>Descrição</span>
              <input value={description} onChange={(e) => setDescription(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" maxLength={400} />
            </label>
          </div>
          <label className="block text-xs space-y-1">
            <span>Corpo do contrato (use variáveis entre chaves duplas)</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="cf-input w-full px-3 py-2 text-xs font-mono min-h-[260px]"
              maxLength={20000}
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {VARIABLES.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setBody((prev) => `${prev}{{${v}}}`)}
                className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}
              >
                {`{{${v}}}`}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs inline-flex items-center gap-1.5">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
              Usar como modelo padrão
            </label>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? "Salvando..." : "Salvar modelo"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
