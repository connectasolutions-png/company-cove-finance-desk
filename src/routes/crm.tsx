import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import gsap from "gsap";
import {
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Flame,
  LayoutGrid,
  List,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserCheck,
} from "lucide-react";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { Modal } from "../components/Modal";
import type { Lead, LeadStage } from "../types";
import {
  formatCurrencyBRL,
  formatPhoneBR,
  parseCurrencyToCents,
  sanitizePhoneNumber,
} from "../utils/validators";
import {
  isReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
  q,
} from "../utils/motionConfig";

const STAGES: Array<{ key: LeadStage; label: string; tone: string }> = [
  { key: "novo", label: "Novo Lead", tone: "var(--info)" },
  { key: "contato", label: "Em Contato", tone: "var(--ink-2)" },
  { key: "proposta", label: "Proposta", tone: "var(--warn)" },
  { key: "negociacao", label: "Negociação", tone: "var(--accent)" },
  { key: "ganho", label: "Ganho", tone: "var(--good)" },
  { key: "perdido", label: "Perdido", tone: "var(--bad)" },
];

const STAGE_NEXT: Partial<Record<LeadStage, LeadStage>> = {
  novo: "contato",
  contato: "proposta",
  proposta: "negociacao",
  negociacao: "ganho",
};

const SOURCE_LABELS: Record<Lead["source"], string> = {
  whatsapp_ia: "WhatsApp IA",
  site: "Site",
  indicacao: "Indicação",
  campanha: "Campanha",
  manual: "Manual",
};

const TEMP_META: Record<Lead["temperature"], { label: string; color: string }> = {
  quente: { label: "Quente", color: "var(--accent)" },
  morno: { label: "Morno", color: "var(--warn)" },
  frio: { label: "Frio", color: "var(--info)" },
};

const CrmPage: React.FC = () => {
  const { notify } = useApp();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<LeadStage | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal Criar / Editar
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phoneRaw, setPhoneRaw] = useState("");
  const [stage, setStage] = useState<LeadStage>("novo");
  const [estimatedValue, setEstimatedValue] = useState("");
  const [source, setSource] = useState<Lead["source"]>("manual");
  const [temperature, setTemperature] = useState<Lead["temperature"]>("morno");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Modal confirmação exclusão
  const [confirmDelete, setConfirmDelete] = useState<Lead | null>(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listLeads();
      setLeads(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar leads.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadLeads();
  }, [loadLeads]);

  useLayoutEffect(() => {
    if (loading || !rootRef.current || isReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-crm-anim]", {
        opacity: 0,
        y: 12,
        duration: q(MOTION_DURATION.routeEnter),
        stagger: q(MOTION_STAGGER.card),
        ease: MOTION_EASE.uiOut,
        clearProps: "transform,opacity",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [loading]);

  const phoneCheck = useMemo(() => {
    if (!phoneRaw.trim()) return null;
    return sanitizePhoneNumber(phoneRaw);
  }, [phoneRaw]);

  const filteredLeads = useMemo(() => {
    const term = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (stageFilter !== "all" && l.stage !== stageFilter) return false;
      if (!term) return true;
      return (
        l.name.toLowerCase().includes(term) ||
        l.company.toLowerCase().includes(term) ||
        l.email.toLowerCase().includes(term) ||
        l.phone_sanitized.includes(term)
      );
    });
  }, [leads, search, stageFilter]);

  const metrics = useMemo(() => {
    const open = leads.filter((l) => l.stage !== "ganho" && l.stage !== "perdido");
    const pipelineCents = open.reduce((acc, l) => acc + l.estimated_value_cents, 0);
    const won = leads.filter((l) => l.stage === "ganho");
    const wonCents = won.reduce((acc, l) => acc + l.estimated_value_cents, 0);
    const closedTotal = won.length + leads.filter((l) => l.stage === "perdido").length;
    const conversionRate = closedTotal > 0 ? Math.round((won.length / closedTotal) * 100) : 0;
    const hotCount = open.filter((l) => l.temperature === "quente").length;
    return { openCount: open.length, pipelineCents, wonCents, conversionRate, hotCount };
  }, [leads]);

  const openCreateModal = (initialStage: LeadStage = "novo") => {
    setEditingLead(null);
    setName("");
    setCompany("");
    setEmail("");
    setPhoneRaw("");
    setStage(initialStage);
    setEstimatedValue("");
    setSource("manual");
    setTemperature("morno");
    setNotes("");
    setModalOpen(true);
  };

  const openEditModal = (lead: Lead) => {
    setEditingLead(lead);
    setName(lead.name);
    setCompany(lead.company);
    setEmail(lead.email);
    setPhoneRaw(lead.phone_raw || lead.phone_sanitized);
    setStage(lead.stage);
    setEstimatedValue(
      lead.estimated_value_cents
        ? (lead.estimated_value_cents / 100).toFixed(2).replace(".", ",")
        : "",
    );
    setSource(lead.source);
    setTemperature(lead.temperature);
    setNotes(lead.notes);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      notify("Informe o nome do lead.", "warn");
      return;
    }
    if (phoneRaw.trim() && phoneCheck && !phoneCheck.valid) {
      notify(phoneCheck.error || "WhatsApp inválido.", "warn");
      return;
    }

    setSaving(true);
    try {
      const valueCents = parseCurrencyToCents(estimatedValue);
      if (editingLead) {
        const updated = await api.updateLead(editingLead.id, {
          name: name.trim(),
          company: company.trim(),
          email: email.trim(),
          phone_raw: phoneRaw.trim(),
          phone_sanitized: phoneCheck?.sanitized ?? editingLead.phone_sanitized,
          stage,
          estimated_value_cents: valueCents,
          source,
          temperature,
          notes: notes.trim(),
        });
        setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
        notify("Lead atualizado com sucesso.", "good");
      } else {
        const created = await api.createLead({
          name: name.trim(),
          company: company.trim(),
          email: email.trim(),
          phone_raw: phoneRaw.trim(),
          stage,
          estimated_value_cents: valueCents,
          source,
          temperature,
          notes: notes.trim(),
        });
        setLeads((prev) => [created, ...prev]);
        notify("Lead adicionado ao funil.", "good");
      }
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar lead.", "bad");
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (lead: Lead, nextStage: LeadStage) => {
    setBusyId(lead.id);
    try {
      const updated = await api.updateLead(lead.id, { stage: nextStage });
      setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      notify(`${lead.name} movido para ${STAGES.find((s) => s.key === nextStage)?.label}.`, "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao mover etapa.", "bad");
    } finally {
      setBusyId(null);
    }
  };

  const handleConvert = async (lead: Lead) => {
    setBusyId(lead.id);
    try {
      const { client } = await api.convertLeadToClient(lead.id);
      setLeads((prev) =>
        prev.map((l) => (l.id === lead.id ? { ...l, stage: "ganho", client_id: client.id } : l)),
      );
      notify(`${lead.name} convertido em cliente ativo!`, "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao converter lead.", "bad");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await api.deleteLead(confirmDelete.id);
      setLeads((prev) => prev.filter((l) => l.id !== confirmDelete.id));
      notify("Lead removido do funil.", "info");
      setConfirmDelete(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao excluir lead.", "bad");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={rootRef} className="space-y-6">
      {/* Action bar */}
      <div
        data-crm-anim
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <p className="text-sm" style={{ color: "var(--ink-3)" }}>
          Conduza oportunidades por etapas, agende retornos e converta leads em clientes com um
          clique.
        </p>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="inline-flex rounded-xl p-1 border"
            style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
          >
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === "kanban" ? "text-white" : ""
              }`}
              style={{
                backgroundColor: viewMode === "kanban" ? "var(--noir)" : "transparent",
                color: viewMode === "kanban" ? "var(--noir-ink)" : "var(--ink-2)",
              }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === "list" ? "text-white" : ""
              }`}
              style={{
                backgroundColor: viewMode === "list" ? "var(--noir)" : "transparent",
                color: viewMode === "list" ? "var(--noir-ink)" : "var(--ink-2)",
              }}
            >
              <List className="w-3.5 h-3.5" />
              Lista
            </button>
          </div>
          <button
            type="button"
            onClick={() => openCreateModal("novo")}
            className="cf-btn-primary px-4 py-2.5 text-sm inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Novo Lead
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section data-crm-anim className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="cf-card p-4 sm:p-5">
          <p className="text-xs font-medium" style={{ color: "var(--ink-3)" }}>
            Pipeline Aberto
          </p>
          <p
            className="font-mono-num text-xl sm:text-2xl font-bold mt-2"
            style={{ color: "var(--ink)" }}
          >
            {formatCurrencyBRL(metrics.pipelineCents)}
          </p>
          <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
            {metrics.openCount} oportunidades ativas
          </p>
        </div>
        <div className="cf-card p-4 sm:p-5">
          <p className="text-xs font-medium" style={{ color: "var(--ink-3)" }}>
            Receita Ganha
          </p>
          <p
            className="font-mono-num text-xl sm:text-2xl font-bold mt-2"
            style={{ color: "var(--good)" }}
          >
            {formatCurrencyBRL(metrics.wonCents)}
          </p>
          <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
            Leads convertidos no funil
          </p>
        </div>
        <div className="cf-card p-4 sm:p-5">
          <p className="text-xs font-medium" style={{ color: "var(--ink-3)" }}>
            Taxa de Conversão
          </p>
          <p
            className="font-mono-num text-xl sm:text-2xl font-bold mt-2"
            style={{ color: "var(--ink)" }}
          >
            {metrics.conversionRate}%
          </p>
          <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
            Sobre negócios encerrados
          </p>
        </div>
        <div className="cf-card p-4 sm:p-5">
          <p className="text-xs font-medium" style={{ color: "var(--ink-3)" }}>
            Leads Quentes
          </p>
          <p
            className="font-mono-num text-xl sm:text-2xl font-bold mt-2"
            style={{ color: "var(--accent)" }}
          >
            {metrics.hotCount}
          </p>
          <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
            Alta prioridade de retorno
          </p>
        </div>
      </section>

      {/* Search & Stage Filter */}
      <section
        data-crm-anim
        className="flex flex-col md:flex-row gap-3 md:items-center justify-between"
      >
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: "var(--ink-3)" }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, empresa, e-mail ou WhatsApp..."
            className="cf-input w-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors"
            style={{
              backgroundColor: stageFilter === "all" ? "var(--noir)" : "var(--card)",
              color: stageFilter === "all" ? "var(--noir-ink)" : "var(--ink-2)",
              border: "1px solid var(--line)",
            }}
          >
            Todas ({leads.length})
          </button>
          {STAGES.map((s) => {
            const count = leads.filter((l) => l.stage === s.key).length;
            const active = stageFilter === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setStageFilter(s.key)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors"
                style={{
                  backgroundColor: active ? "var(--accent)" : "var(--card)",
                  color: active ? "var(--accent-ink)" : "var(--ink-2)",
                  border: `1px solid ${active ? "var(--accent)" : "var(--line)"}`,
                }}
              >
                {s.label} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Board or List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="cf-card h-56 animate-pulse" />
          ))}
        </div>
      ) : viewMode === "kanban" ? (
        <section data-crm-anim className="flex gap-4 overflow-x-auto pb-3 -mx-1 px-1">
          {STAGES.filter((s) => stageFilter === "all" || stageFilter === s.key).map((col) => {
            const items = filteredLeads.filter((l) => l.stage === col.key);
            const colTotal = items.reduce((sum, l) => sum + l.estimated_value_cents, 0);
            return (
              <div
                key={col.key}
                className="w-[300px] sm:w-[316px] shrink-0 rounded-2xl border p-3 flex flex-col gap-3"
                style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: col.tone }}
                    />
                    <h2
                      className="font-display text-sm font-bold truncate"
                      style={{ color: "var(--ink)" }}
                    >
                      {col.label}
                    </h2>
                    <span className="font-mono-num text-xs" style={{ color: "var(--ink-3)" }}>
                      {items.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal(col.key)}
                    aria-label={`Adicionar lead em ${col.label}`}
                    className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                    style={{ color: "var(--ink-3)" }}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <p className="font-mono-num text-xs px-1 -mt-1.5" style={{ color: "var(--ink-3)" }}>
                  {formatCurrencyBRL(colTotal)}
                </p>

                <div className="space-y-2.5 flex-1">
                  {items.length === 0 ? (
                    <div
                      className="rounded-xl border border-dashed p-5 text-center text-xs"
                      style={{ borderColor: "var(--line-2)", color: "var(--ink-3)" }}
                    >
                      Nenhum lead nesta etapa.
                    </div>
                  ) : (
                    items.map((lead) => {
                      const nextStage = STAGE_NEXT[lead.stage];
                      const temp = TEMP_META[lead.temperature];
                      const isBusy = busyId === lead.id;
                      return (
                        <article
                          key={lead.id}
                          className="cf-card p-3.5 space-y-2.5 transition-colors hover:border-[var(--line-2)]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3
                                className="font-semibold text-sm truncate"
                                style={{ color: "var(--ink)" }}
                              >
                                {lead.name}
                              </h3>
                              {lead.company && (
                                <p className="text-xs truncate" style={{ color: "var(--ink-3)" }}>
                                  {lead.company}
                                </p>
                              )}
                            </div>
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
                              style={{ color: temp.color }}
                            >
                              <Flame className="w-3 h-3" />
                              {temp.label}
                            </span>
                          </div>

                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className="font-mono-num text-sm font-bold"
                              style={{ color: "var(--ink)" }}
                            >
                              {formatCurrencyBRL(lead.estimated_value_cents)}
                            </span>
                            <span className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                              {SOURCE_LABELS[lead.source]}
                            </span>
                          </div>

                          {lead.phone_sanitized && (
                            <p
                              className="text-xs flex items-center gap-1.5"
                              style={{ color: "var(--ink-2)" }}
                            >
                              <Phone
                                className="w-3.5 h-3.5 shrink-0"
                                style={{ color: "var(--ink-3)" }}
                              />
                              <span className="font-mono-num truncate">
                                {formatPhoneBR(lead.phone_sanitized)}
                              </span>
                            </p>
                          )}

                          {lead.notes && (
                            <p className="text-xs line-clamp-2" style={{ color: "var(--ink-3)" }}>
                              {lead.notes}
                            </p>
                          )}

                          <div
                            className="pt-2.5 border-t flex items-center justify-between gap-1.5 flex-wrap"
                            style={{ borderColor: "var(--line)" }}
                          >
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(lead)}
                                title="Editar lead"
                                className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                                style={{ color: "var(--ink-2)" }}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => navigate(`/agenda?leadId=${lead.id}`)}
                                title="Agendar retorno"
                                className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                                style={{ color: "var(--info)" }}
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(lead)}
                                title="Excluir lead"
                                className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                                style={{ color: "var(--bad)" }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {!lead.client_id && lead.stage !== "perdido" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleConvert(lead)}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                                  style={{
                                    backgroundColor: "var(--good-soft)",
                                    color: "var(--good)",
                                  }}
                                >
                                  <UserCheck className="w-3 h-3" />
                                  Converter
                                </button>
                              )}
                              {lead.client_id && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold"
                                  style={{ color: "var(--good)" }}
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Cliente
                                </span>
                              )}
                              {nextStage && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStageChange(lead, nextStage)}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                                  style={{ backgroundColor: "var(--card-2)", color: "var(--ink)" }}
                                >
                                  Avançar
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section data-crm-anim className="cf-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr
                  className="border-b text-xs"
                  style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
                >
                  <th className="py-3.5 px-4 font-semibold">Lead & Empresa</th>
                  <th className="py-3.5 px-4 font-semibold">WhatsApp</th>
                  <th className="py-3.5 px-4 font-semibold">Etapa</th>
                  <th className="py-3.5 px-4 font-semibold">Origem · Temp.</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Valor Estimado</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--line)" }}>
                {filteredLeads.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center">
                      <div className="mx-auto max-w-sm space-y-2">
                        <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
                          {search.trim() || stageFilter !== "all"
                            ? "Nenhum lead encontrado com os filtros atuais."
                            : "Seu funil comercial ainda está vazio."}
                        </p>
                        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                          {search.trim() || stageFilter !== "all"
                            ? "Ajuste a busca ou volte para todas as etapas."
                            : "Cadastre o primeiro lead para acompanhar propostas, negociações e conversões em clientes."}
                        </p>
                        <div className="pt-2">
                          {search.trim() || stageFilter !== "all" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSearch("");
                                setStageFilter("all");
                              }}
                              className="cf-btn-secondary px-4 py-2 text-xs"
                            >
                              Limpar filtros
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openCreateModal("novo")}
                              className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Cadastrar primeiro lead
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredLeads.map((lead) => {
                    const temp = TEMP_META[lead.temperature];
                    return (
                      <tr
                        key={lead.id}
                        className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-3.5 px-4">
                          <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
                            {lead.name}
                          </p>
                          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                            {lead.company || lead.email || "Sem empresa informada"}
                          </p>
                        </td>
                        <td
                          className="py-3.5 px-4 font-mono-num text-xs"
                          style={{ color: "var(--ink-2)" }}
                        >
                          {lead.phone_sanitized ? formatPhoneBR(lead.phone_sanitized) : "—"}
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            aria-label={`Etapa de ${lead.name}`}
                            value={lead.stage}
                            disabled={busyId === lead.id}
                            onChange={(e) =>
                              void handleStageChange(lead, e.target.value as LeadStage)
                            }
                            className="cf-input px-2.5 py-1.5 text-xs font-semibold"
                          >
                            {STAGES.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <span style={{ color: "var(--ink-2)" }}>
                            {SOURCE_LABELS[lead.source]}
                          </span>
                          <span className="mx-1.5" style={{ color: "var(--ink-4)" }}>
                            ·
                          </span>
                          <span className="font-semibold" style={{ color: temp.color }}>
                            {temp.label}
                          </span>
                        </td>
                        <td
                          className="py-3.5 px-4 text-right font-mono-num text-sm font-bold"
                          style={{ color: "var(--ink)" }}
                        >
                          {formatCurrencyBRL(lead.estimated_value_cents)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!lead.client_id && (
                              <button
                                type="button"
                                disabled={busyId === lead.id}
                                onClick={() => void handleConvert(lead)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                                style={{
                                  backgroundColor: "var(--good-soft)",
                                  color: "var(--good)",
                                }}
                              >
                                Converter em Cliente
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => navigate(`/agenda?leadId=${lead.id}`)}
                              className="cf-btn-secondary px-2.5 py-1.5 text-xs"
                            >
                              Agendar
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(lead)}
                              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                              style={{ color: "var(--ink-2)" }}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(lead)}
                              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                              style={{ color: "var(--bad)" }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal Criar/Editar Lead */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingLead ? "Editar Oportunidade" : "Novo Lead no CRM"}
        subtitle="Organize contato, valor estimado e etapa comercial."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Nome completo *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Ricardo Nogueira"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Empresa
              </label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Ex.: Grupo Nogueira Logística"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                WhatsApp (Brasil)
              </label>
              <input
                type="tel"
                value={phoneRaw}
                onChange={(e) => setPhoneRaw(e.target.value)}
                placeholder="(11) 98765-4321"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
              {phoneCheck && (
                <p
                  className="text-[11px] mt-1 font-medium"
                  style={{ color: phoneCheck.valid ? "var(--good)" : "var(--bad)" }}
                >
                  {phoneCheck.valid
                    ? `Pronto para WhatsApp: ${formatPhoneBR(phoneCheck.sanitized)}`
                    : phoneCheck.error}
                </p>
              )}
            </div>
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contato@empresa.com.br"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Etapa do funil
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as LeadStage)}
                className="cf-input w-full px-3 py-2.5 text-sm"
              >
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Valor estimado (R$)
              </label>
              <input
                type="text"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
                placeholder="3.500,00"
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Temperatura
              </label>
              <select
                value={temperature}
                onChange={(e) => setTemperature(e.target.value as Lead["temperature"])}
                className="cf-input w-full px-3 py-2.5 text-sm"
              >
                <option value="quente">Quente</option>
                <option value="morno">Morno</option>
                <option value="frio">Frio</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
              Origem do lead
            </label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as Lead["source"])}
              className="cf-input w-full px-3 py-2.5 text-sm"
            >
              <option value="manual">Manual</option>
              <option value="whatsapp_ia">WhatsApp IA</option>
              <option value="site">Site / Formulário</option>
              <option value="indicacao">Indicação</option>
              <option value="campanha">Campanha</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
              Observações comerciais
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Necessidades, prazo desejado e próximos passos..."
              className="cf-input w-full px-3.5 py-2.5 text-sm resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="cf-btn-secondary px-4 py-2.5 text-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="cf-btn-primary px-5 py-2.5 text-sm">
              {saving ? "Salvando..." : editingLead ? "Salvar Alterações" : "Criar Lead"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Excluir */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Remover oportunidade?"
        subtitle="Esta ação remove o lead permanentemente do pipeline."
      >
        <div className="space-y-4">
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            Deseja realmente excluir{" "}
            <strong style={{ color: "var(--ink)" }}>{confirmDelete?.name}</strong>?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="cf-btn-secondary px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleDelete()}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--bad)" }}
            >
              Excluir Lead
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export const Route = createFileRoute("/crm")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "CRM | Connect Finance 2.0" },
      {
        name: "description",
        content: "CRM e gestão financeira da sua empresa no Connect Finance 2.0.",
      },
      { property: "og:title", content: "CRM | Connect Finance 2.0" },
      { property: "og:description", content: "CRM e gestão financeira da sua empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CrmPage,
});
