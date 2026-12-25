import React, { useCallback, useEffect, useState } from "react";
import { Plus, Split, Users } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { pspApi } from "@/services/psp";
import { formatCurrencyBRL } from "@/utils/validators";

const KINDS = [
  { key: "affiliate", label: "Afiliado" },
  { key: "partner", label: "Parceiro" },
  { key: "reseller", label: "Revendedor" },
  { key: "commission", label: "Comissão" },
  { key: "provider", label: "Prestador" },
  { key: "other", label: "Outro" },
];

export const PspSplitTab: React.FC = () => {
  const { notify } = useApp();
  const [recipients, setRecipients] = useState<Array<Record<string, unknown>>>([]);
  const [rules, setRules] = useState<Array<Record<string, unknown>>>([]);
  const [transfers, setTransfers] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [recForm, setRecForm] = useState({ name: "", document: "", email: "", psp_key: "", psp_recipient_id: "", kind: "partner" });
  const [ruleForm, setRuleForm] = useState({ recipient_id: "", name: "", split_type: "percentage", percentage: "10", fixed_cents: "0", applies_to: "all" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, ru, t] = await Promise.all([pspApi.splitRecipients(), pspApi.splitRules(), pspApi.splitTransfers()]);
      setRecipients(r);
      setRules(ru);
      setTransfers(t);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar split.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addRecipient() {
    if (recForm.name.trim().length < 2) {
      notify("Informe o nome do recebedor.", "warn");
      return;
    }
    setBusy(true);
    try {
      await pspApi.createSplitRecipient(recForm);
      notify("Recebedor cadastrado.", "good");
      setRecForm({ name: "", document: "", email: "", psp_key: "", psp_recipient_id: "", kind: "partner" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cadastrar recebedor.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function addRule() {
    if (!ruleForm.recipient_id) {
      notify("Selecione o recebedor.", "warn");
      return;
    }
    setBusy(true);
    try {
      await pspApi.createSplitRule({
        ...ruleForm,
        percentage: Number(ruleForm.percentage) || 0,
        fixed_cents: Math.round(Number(ruleForm.fixed_cents) || 0),
      });
      notify("Regra de split criada.", "good");
      setRuleForm({ ...ruleForm, name: "" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar regra.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 text-xs" style={{ color: "var(--ink-2)" }}>
        <Split className="w-4 h-4 inline mr-1.5" />
        O split nativo é usado quando o PSP suporta (Asaas e PagBank). Nos demais provedores, o repasse é
        registrado como carteira interna e identificado como tal — nunca é apresentado como divisão
        financeira realizada pelo provedor.
      </div>

      <section className="cf-card p-5 space-y-3">
        <h3 className="font-display font-bold text-base flex items-center gap-2">
          <Users className="w-4 h-4" /> Recebedores
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <input value={recForm.name} onChange={(e) => setRecForm((p) => ({ ...p, name: e.target.value }))} placeholder="Nome" className="cf-input px-3 py-2 text-sm" />
          <input value={recForm.document} onChange={(e) => setRecForm((p) => ({ ...p, document: e.target.value }))} placeholder="CPF/CNPJ" className="cf-input px-3 py-2 text-sm" />
          <input value={recForm.email} onChange={(e) => setRecForm((p) => ({ ...p, email: e.target.value }))} placeholder="E-mail" className="cf-input px-3 py-2 text-sm" />
          <input value={recForm.psp_key} onChange={(e) => setRecForm((p) => ({ ...p, psp_key: e.target.value }))} placeholder="PSP (asaas/pagbank)" className="cf-input px-3 py-2 text-sm" />
          <input value={recForm.psp_recipient_id} onChange={(e) => setRecForm((p) => ({ ...p, psp_recipient_id: e.target.value }))} placeholder="ID no PSP" className="cf-input px-3 py-2 text-sm" />
          <select value={recForm.kind} onChange={(e) => setRecForm((p) => ({ ...p, kind: e.target.value }))} className="cf-input px-3 py-2 text-sm">
            {KINDS.map((k) => (
              <option key={k.key} value={k.key}>{k.label}</option>
            ))}
          </select>
        </div>
        <button type="button" disabled={busy} onClick={() => void addRecipient()} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60">
          <Plus className="w-4 h-4" /> Cadastrar recebedor
        </button>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="pb-2 pr-3">Nome</th>
                <th className="pb-2 pr-3">Tipo</th>
                <th className="pb-2 pr-3">PSP</th>
                <th className="pb-2">ID no PSP</th>
              </tr>
            </thead>
            <tbody>
              {recipients.map((r) => (
                <tr key={String(r["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-1.5 pr-3 font-semibold">{String(r["name"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(r["kind"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(r["psp_key"] ?? "") || "—"}</td>
                  <td className="py-1.5">{String(r["psp_recipient_id"] ?? "") || "—"}</td>
                </tr>
              ))}
              {recipients.length === 0 ? (
                <tr><td colSpan={4} className="py-3" style={{ color: "var(--ink-3)" }}>Nenhum recebedor cadastrado.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cf-card p-5 space-y-3">
        <h3 className="font-display font-bold text-base">Regras de divisão</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <select value={ruleForm.recipient_id} onChange={(e) => setRuleForm((p) => ({ ...p, recipient_id: e.target.value }))} className="cf-input px-3 py-2 text-sm">
            <option value="">Recebedor</option>
            {recipients.map((r) => (
              <option key={String(r["id"])} value={String(r["id"])}>{String(r["name"] ?? "")}</option>
            ))}
          </select>
          <input value={ruleForm.name} onChange={(e) => setRuleForm((p) => ({ ...p, name: e.target.value }))} placeholder="Nome da regra" className="cf-input px-3 py-2 text-sm" />
          <select value={ruleForm.split_type} onChange={(e) => setRuleForm((p) => ({ ...p, split_type: e.target.value }))} className="cf-input px-3 py-2 text-sm">
            <option value="percentage">Percentual</option>
            <option value="fixed">Valor fixo</option>
          </select>
          <input type="number" value={ruleForm.percentage} onChange={(e) => setRuleForm((p) => ({ ...p, percentage: e.target.value }))} placeholder="%" className="cf-input px-3 py-2 text-sm" />
          <input type="number" value={ruleForm.fixed_cents} onChange={(e) => setRuleForm((p) => ({ ...p, fixed_cents: e.target.value }))} placeholder="Centavos" className="cf-input px-3 py-2 text-sm" />
          <select value={ruleForm.applies_to} onChange={(e) => setRuleForm((p) => ({ ...p, applies_to: e.target.value }))} className="cf-input px-3 py-2 text-sm">
            <option value="all">Todos os meios</option>
            <option value="pix">PIX</option>
            <option value="boleto">Boleto</option>
            <option value="card">Cartão</option>
            <option value="pix_automatic">PIX Automático</option>
          </select>
        </div>
        <button type="button" disabled={busy} onClick={() => void addRule()} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60">
          <Plus className="w-4 h-4" /> Criar regra
        </button>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="pb-2 pr-3">Regra</th>
                <th className="pb-2 pr-3">Recebedor</th>
                <th className="pb-2 pr-3">Tipo</th>
                <th className="pb-2 pr-3">Valor</th>
                <th className="pb-2">Aplica-se a</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={String(r["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-1.5 pr-3">{String(r["name"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String((r["cf_split_recipients"] as Record<string, unknown> | undefined)?.["name"] ?? "—")}</td>
                  <td className="py-1.5 pr-3">{String(r["split_type"] ?? "")}</td>
                  <td className="py-1.5 pr-3 font-mono-num">
                    {r["split_type"] === "percentage" ? `${Number(r["percentage"] ?? 0)}%` : formatCurrencyBRL(Number(r["fixed_cents"] ?? 0))}
                  </td>
                  <td className="py-1.5">{String(r["applies_to"] ?? "")}</td>
                </tr>
              ))}
              {rules.length === 0 ? (
                <tr><td colSpan={5} className="py-3" style={{ color: "var(--ink-3)" }}>Nenhuma regra cadastrada.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cf-card p-5 overflow-x-auto">
        <h3 className="font-display font-bold text-base mb-3">Repasses registrados</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left" style={{ color: "var(--ink-3)" }}>
              <th className="pb-2 pr-3">Recebedor</th>
              <th className="pb-2 pr-3">PSP</th>
              <th className="pb-2 pr-3">Valor</th>
              <th className="pb-2 pr-3">Status</th>
              <th className="pb-2">Origem</th>
            </tr>
          </thead>
          <tbody>
            {transfers.map((t) => (
              <tr key={String(t["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                <td className="py-1.5 pr-3">{String((t["cf_split_recipients"] as Record<string, unknown> | undefined)?.["name"] ?? "—")}</td>
                <td className="py-1.5 pr-3">{String(t["psp_key"] ?? "")}</td>
                <td className="py-1.5 pr-3 font-mono-num">{formatCurrencyBRL(Number(t["amount_cents"] ?? 0))}</td>
                <td className="py-1.5 pr-3">{String(t["status"] ?? "")}</td>
                <td className="py-1.5">{t["is_native"] ? "Split nativo do PSP" : "Carteira interna"}</td>
              </tr>
            ))}
            {transfers.length === 0 ? (
              <tr><td colSpan={5} className="py-3" style={{ color: "var(--ink-3)" }}>Nenhum repasse registrado.</td></tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </div>
  );
};
