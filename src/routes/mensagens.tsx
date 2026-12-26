import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  MessageSquareText,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { collectionApi } from "@/services/collection";
import { CommCenterPanel } from "@/components/comm/CommCenterPanel";
import type { CollectionRule, MessageTemplate, ScheduledMessage } from "@/types";
import { formatDateTimeBR } from "@/utils/validators";

const VARIABLES = [
  "{primeiro_nome}",
  "{nome_completo}",
  "{descricao}",
  "{valor}",
  "{vencimento}",
  "{dias_atraso}",
  "{link_pagamento}",
  "{qr_code_pix}",
  "{codigo_pix}",
  "{proximo_vencimento}",
  "{comprovante}",
  "{link_portal}",
];

const COLLECTION_KEYS = new Set([
  "before_due",
  "on_due",
  "after_due",
  "second_overdue",
  "charge_with_link",
  "charge_with_pix",
]);

const SAMPLE_VARS: Record<string, string> = {
  primeiro_nome: "Mariana",
  nome_completo: "Mariana Alves de Souza",
  descricao: "Consultoria financeira mensal",
  valor: "R$ 1.490,00",
  vencimento: "15/10/2026",
  dias_atraso: "4",
  link_pagamento: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123",
  qr_code_pix: "[imagem do QR Code Pix]",
  codigo_pix: "00020126580014BR.GOV.BCB.PIX0136exemplo-chave-pix-5204000053039865802BR",
  proximo_vencimento: "15/11/2026",
  comprovante: "https://seu-dominio.com/comprovante/recibo-123.pdf",
  link_portal: "https://seu-dominio.com/portal/token-individual-do-cliente",
};

function renderPreview(content: string): string {
  return content.replace(/\{(\w+)\}/g, (full, key: string) => SAMPLE_VARS[key] ?? full);
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  sent: "Enviada",
  failed: "Falha",
  cancelled: "Cancelada",
  skipped: "Ignorada",
};

const STATUS_COLOR: Record<string, string> = {
  pending: "var(--warn)",
  sent: "var(--good)",
  failed: "var(--bad)",
  cancelled: "var(--ink-3)",
  skipped: "var(--ink-3)",
};

function MessagesPage() {
  const { notify } = useApp();
  const [tab, setTab] = useState<"templates" | "rules" | "scheduled" | "central">("templates");
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [rules, setRules] = useState<CollectionRule[]>([]);
  const [autoSend, setAutoSend] = useState(false);
  const [scheduled, setScheduled] = useState<ScheduledMessage[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("before_due");
  const [draft, setDraft] = useState("");
  const [draftActive, setDraftActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [newRule, setNewRule] = useState({
    name: "",
    offset_days: "1",
    send_time: "09:00",
    template_key: "before_due",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tpls, rulesPayload, sched] = await Promise.all([
        collectionApi.listTemplates(),
        collectionApi.getRules(),
        collectionApi.listScheduled(),
      ]);
      setTemplates(tpls);
      setRules(rulesPayload.rules);
      setAutoSend(rulesPayload.auto_send_enabled);
      setScheduled(sched);
      const first = tpls.find((t) => t.template_key === selectedKey) ?? tpls[0];
      if (first) {
        setSelectedKey(first.template_key);
        setDraft(first.content);
        setDraftActive(first.is_active);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar mensagens e régua.", "bad");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => templates.find((t) => t.template_key === selectedKey) ?? null,
    [templates, selectedKey],
  );
  const isCollection = COLLECTION_KEYS.has(selectedKey);
  const hasPortalVar = /\{link_portal\}/.test(draft);

  function selectTemplate(t: MessageTemplate) {
    setSelectedKey(t.template_key);
    setDraft(t.content);
    setDraftActive(t.is_active);
  }

  function insertVariable(v: string) {
    setDraft((prev) => `${prev}${prev.endsWith(" ") || prev.length === 0 ? "" : " "}${v}`);
  }

  async function handleSaveTemplate() {
    if (isCollection && !hasPortalVar) {
      notify("Modelos de cobrança precisam conter a variável {link_portal}.", "warn");
      return;
    }
    setSaving(true);
    try {
      const saved = await collectionApi.saveTemplate(selectedKey, draft, draftActive);
      setTemplates((prev) => prev.map((t) => (t.template_key === selectedKey ? saved : t)));
      notify("Modelo salvo com sucesso.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar modelo.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreTemplate() {
    setSaving(true);
    try {
      const restored = await collectionApi.restoreTemplate(selectedKey);
      setTemplates((prev) => prev.map((t) => (t.template_key === selectedKey ? restored : t)));
      setDraft(restored.content);
      setDraftActive(true);
      notify("Modelo restaurado para o padrão.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao restaurar modelo.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAutoSend() {
    try {
      const res = await collectionApi.toggleAutoSend(!autoSend);
      setAutoSend(res.auto_send_enabled);
      notify(
        res.auto_send_enabled
          ? "Envios automáticos ativados para esta empresa."
          : "Envios automáticos desativados.",
        "good",
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao alterar envio automático.", "bad");
    }
  }

  async function handleToggleRule(rule: CollectionRule) {
    try {
      const updated = await collectionApi.updateRule(rule.id, { is_active: !rule.is_active });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar regra.", "bad");
    }
  }

  async function handleUpdateRuleTime(rule: CollectionRule, send_time: string) {
    try {
      const updated = await collectionApi.updateRule(rule.id, { send_time });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar horário.", "bad");
    }
  }

  async function handleDeleteRule(rule: CollectionRule) {
    try {
      await collectionApi.deleteRule(rule.id);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
      notify("Regra removida.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover regra.", "bad");
    }
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    if (newRule.name.trim().length < 2) {
      notify("Informe o nome da regra.", "warn");
      return;
    }
    try {
      const created = await collectionApi.createRule({
        name: newRule.name.trim(),
        offset_days: Number(newRule.offset_days) || 0,
        send_time: newRule.send_time,
        template_key: newRule.template_key,
        is_active: true,
        sort_order: rules.length + 1,
      });
      setRules((prev) => [...prev, created]);
      setNewRule({ name: "", offset_days: "1", send_time: "09:00", template_key: "before_due" });
      notify("Regra adicionada.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar regra.", "bad");
    }
  }

  async function handleRescheduleAll() {
    setProcessing(true);
    try {
      const res = await collectionApi.rescheduleAll();
      notify(`${res.scheduled} agendamento(s) recalculado(s).`, "good");
      setScheduled(await collectionApi.listScheduled());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao recalcular agendamentos.", "bad");
    } finally {
      setProcessing(false);
    }
  }

  async function handleProcessNow() {
    setProcessing(true);
    try {
      const res = await collectionApi.processNow(true);
      notify(
        `Processamento concluído: ${res.sent} enviada(s), ${res.failed} falha(s), ${res.skipped} ignorada(s).`,
        res.failed > 0 ? "warn" : "good",
      );
      setScheduled(await collectionApi.listScheduled());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao processar fila.", "bad");
    } finally {
      setProcessing(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="cf-card p-6 h-24 animate-pulse" />
        <div className="cf-card p-6 h-96 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="cf-card p-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Comunicação com o cliente</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            Mensagens e Régua de Cobrança
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--ink-2)" }}>
            Modelos editáveis por evento, variáveis dinâmicas e agendamentos automáticos no horário de
            Brasília.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("templates")}
            className={`${tab === "templates" ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-2 text-xs inline-flex items-center gap-1.5`}
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            Modelos
          </button>
          <button
            type="button"
            onClick={() => setTab("rules")}
            className={`${tab === "rules" ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-2 text-xs inline-flex items-center gap-1.5`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Régua automática
          </button>
          <button
            type="button"
            onClick={() => setTab("scheduled")}
            className={`${tab === "scheduled" ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-2 text-xs inline-flex items-center gap-1.5`}
          >
            <Clock className="w-3.5 h-3.5" />
            Agendamentos ({scheduled.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("central")}
            className={`${tab === "central" ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-2 text-xs inline-flex items-center gap-1.5`}
          >
            <Send className="w-3.5 h-3.5" />
            Central multicanal
          </button>
        </div>
      </header>

      {tab === "central" && <CommCenterPanel />}

      {tab === "templates" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <aside className="lg:col-span-4 cf-card p-4 space-y-2">
            <h2 className="font-display font-bold text-base mb-2">Modelos por evento</h2>
            {templates.map((t) => (
              <button
                key={t.template_key}
                type="button"
                onClick={() => selectTemplate(t)}
                className="w-full text-left rounded-lg p-3 transition-colors"
                style={{
                  backgroundColor: selectedKey === t.template_key ? "var(--card-3)" : "transparent",
                  border: `1px solid ${selectedKey === t.template_key ? "var(--accent)" : "var(--line)"}`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{t.name}</span>
                  <span
                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                    style={{
                      color: t.is_active ? "var(--good)" : "var(--ink-3)",
                      backgroundColor: "var(--card)",
                    }}
                  >
                    {t.is_active ? "Ativo" : "Inativo"}
                  </span>
                </div>
                <p className="text-[11px] mt-1 line-clamp-2" style={{ color: "var(--ink-3)" }}>
                  {t.content.slice(0, 90)}...
                </p>
              </button>
            ))}
          </aside>

          <section className="lg:col-span-8 cf-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-lg">{selected?.name ?? "Modelo"}</h2>
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  {isCollection
                    ? "Modelo de cobrança — a variável {link_portal} é obrigatória."
                    : "Modelo informativo — o link do portal é recomendado."}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draftActive}
                  onChange={(e) => setDraftActive(e.target.checked)}
                />
                Modelo ativo
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => insertVariable(v)}
                  className="cf-btn-secondary px-2 py-1 text-[11px] font-mono-num"
                >
                  {v}
                </button>
              ))}
            </div>

            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="cf-input w-full px-3 py-2 text-sm min-h-[190px] font-mono-num"
              maxLength={1500}
            />

            {isCollection && !hasPortalVar && (
              <div
                className="rounded-lg p-3 text-xs flex items-start gap-2"
                style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                Este modelo de cobrança não contém {"{link_portal}"}. Ele não poderá ser ativado sem o
                link individual do portal.
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSaveTemplate()}
                disabled={saving}
                className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                {saving ? "Salvando..." : "Salvar modelo"}
              </button>
              <button
                type="button"
                onClick={() => void handleRestoreTemplate()}
                disabled={saving}
                className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                Restaurar padrão
              </button>
            </div>

            <div className="rounded-lg p-4" style={{ backgroundColor: "var(--card-3)" }}>
              <p className="cf-eyebrow flex items-center gap-1.5 mb-2">
                <Eye className="w-3.5 h-3.5" />
                Prévia com dados de exemplo
              </p>
              <pre className="text-sm whitespace-pre-wrap font-sans" style={{ color: "var(--ink)" }}>
                {renderPreview(draft)}
              </pre>
            </div>
          </section>
        </div>
      )}

      {tab === "rules" && (
        <div className="space-y-5">
          <section className="cf-card p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-lg">Envio automático real</h2>
              <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
                Por segurança, os envios automáticos ficam desativados até a ativação consciente pelo
                administrador da empresa. O processamento ocorre no backend, em horário de Brasília.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleAutoSend()}
              className={`${autoSend ? "cf-btn-primary" : "cf-btn-secondary"} px-4 py-2 text-sm`}
            >
              {autoSend ? "Envios automáticos ATIVOS" : "Envios automáticos DESATIVADOS"}
            </button>
          </section>

          <section className="cf-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg">Regras da régua</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleRescheduleAll()}
                  disabled={processing}
                  className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${processing ? "animate-spin" : ""}`} />
                  Recalcular agendamentos
                </button>
                <button
                  type="button"
                  onClick={() => void handleProcessNow()}
                  disabled={processing}
                  className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  Processar fila agora
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs" style={{ color: "var(--ink-3)" }}>
                    <th className="pb-2 pr-3">Regra</th>
                    <th className="pb-2 pr-3">Quando</th>
                    <th className="pb-2 pr-3">Horário (Brasília)</th>
                    <th className="pb-2 pr-3">Modelo</th>
                    <th className="pb-2 pr-3">Canal</th>
                    <th className="pb-2 pr-3">Ativa</th>
                    <th className="pb-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3 font-medium">{r.name}</td>
                      <td className="py-2 pr-3 text-xs">
                        {r.offset_days < 0
                          ? `${Math.abs(r.offset_days)} dia(s) antes`
                          : r.offset_days === 0
                            ? "No dia do vencimento"
                            : `${r.offset_days} dia(s) depois`}
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="time"
                          value={r.send_time}
                          onChange={(e) => void handleUpdateRuleTime(r, e.target.value)}
                          className="cf-input px-2 py-1 text-xs font-mono-num"
                        />
                      </td>
                      <td className="py-2 pr-3 text-xs">
                        {templates.find((t) => t.template_key === r.template_key)?.name ?? r.template_key}
                      </td>
                      <td className="py-2 pr-3 text-xs uppercase">{r.channel}</td>
                      <td className="py-2 pr-3">
                        <input
                          type="checkbox"
                          checked={r.is_active}
                          onChange={() => void handleToggleRule(r)}
                        />
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteRule(r)}
                          className="cf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleCreateRule} className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-3 border-t" style={{ borderColor: "var(--line)" }}>
              <input
                value={newRule.name}
                onChange={(e) => setNewRule((p) => ({ ...p, name: e.target.value }))}
                placeholder="Nome da regra"
                className="cf-input px-3 py-2 text-sm sm:col-span-2"
              />
              <input
                type="number"
                value={newRule.offset_days}
                onChange={(e) => setNewRule((p) => ({ ...p, offset_days: e.target.value }))}
                placeholder="Dias (negativo = antes)"
                className="cf-input px-3 py-2 text-sm"
              />
              <input
                type="time"
                value={newRule.send_time}
                onChange={(e) => setNewRule((p) => ({ ...p, send_time: e.target.value }))}
                className="cf-input px-3 py-2 text-sm"
              />
              <select
                value={newRule.template_key}
                onChange={(e) => setNewRule((p) => ({ ...p, template_key: e.target.value }))}
                className="cf-input px-3 py-2 text-sm"
              >
                {templates.map((t) => (
                  <option key={t.template_key} value={t.template_key}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center justify-center gap-1.5 sm:col-span-5"
              >
                <Plus className="w-4 h-4" />
                Adicionar regra
              </button>
            </form>
          </section>
        </div>
      )}

      {tab === "scheduled" && (
        <section className="cf-card p-5 overflow-x-auto">
          <h2 className="font-display font-bold text-lg mb-3">Histórico de agendamentos e envios</h2>
          {scheduled.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
                Nenhum agendamento gerado ainda.
              </p>
              <p className="text-xs max-w-md mx-auto" style={{ color: "var(--ink-3)" }}>
                Crie cobranças com vencimento futuro ou recalcule os agendamentos para que a régua
                automática prepare os lembretes.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void handleRescheduleAll()}
                  disabled={processing}
                  className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${processing ? "animate-spin" : ""}`} />
                  Recalcular agendamentos
                </button>
                <button
                  type="button"
                  onClick={() => setTab("rules")}
                  className="cf-btn-secondary px-4 py-2 text-xs"
                >
                  Ver regras da régua
                </button>
              </div>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs" style={{ color: "var(--ink-3)" }}>
                  <th className="pb-2 pr-3">Agendado para</th>
                  <th className="pb-2 pr-3">Cobrança</th>
                  <th className="pb-2 pr-3">Cliente</th>
                  <th className="pb-2 pr-3">Modelo</th>
                  <th className="pb-2 pr-3">Status</th>
                  <th className="pb-2 pr-3">Tentativas</th>
                  <th className="pb-2">Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {scheduled.map((s) => (
                  <tr key={s.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3 font-mono-num text-xs">{formatDateTimeBR(s.scheduled_for)}</td>
                    <td className="py-2 pr-3 text-xs">
                      {s.cf_charges?.title ?? "—"}{" "}
                      <span className="font-mono-num">#{s.cf_charges?.charge_code ?? ""}</span>
                    </td>
                    <td className="py-2 pr-3 text-xs">{s.cf_charges?.cf_clients?.name ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs">{s.template_key}</td>
                    <td className="py-2 pr-3">
                      <span
                        className="text-xs font-semibold inline-flex items-center gap-1"
                        style={{ color: STATUS_COLOR[s.status] ?? "var(--ink-2)" }}
                      >
                        {s.status === "sent" ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : s.status === "failed" ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        {STATUS_LABEL[s.status] ?? s.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono-num text-xs">{s.attempts}</td>
                    <td className="py-2 text-xs truncate max-w-[220px]" style={{ color: "var(--ink-3)" }}>
                      {s.last_error || (s.sent_at ? `Enviada em ${formatDateTimeBR(s.sent_at)}` : "—")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}

export const Route = createFileRoute("/mensagens")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Mensagens e Régua de Cobrança | Connect Finance" },
      {
        name: "description",
        content: "Modelos editáveis, variáveis dinâmicas e régua automática de cobrança.",
      },
    ],
  }),
  component: MessagesPage,
});
