import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "@/lib/router-compat";
import gsap from "gsap";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Send,
  Trash2,
  User,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import type { Appointment, Client, Lead } from "../types";
import { formatDateTimeBR, formatPhoneBR } from "../utils/validators";
import {
  isReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
  q,
} from "../utils/motionConfig";

const TYPE_LABELS: Record<Appointment["type"], { label: string; color: string }> = {
  retorno: { label: "Retorno Comercial", color: "var(--accent)" },
  reuniao: { label: "Reunião", color: "var(--info)" },
  cobranca: { label: "Alinhamento Cobrança", color: "var(--warn)" },
  demonstracao: { label: "Demonstração", color: "var(--good)" },
};

const STATUS_LABELS: Record<Appointment["status"], { label: string; color: string }> = {
  agendado: { label: "Agendado", color: "var(--info)" },
  concluido: { label: "Concluído", color: "var(--good)" },
  cancelado: { label: "Cancelado", color: "var(--bad)" },
  remarcado: { label: "Remarcado", color: "var(--warn)" },
};

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function toLocalDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const AgendaPage: React.FC = () => {
  const { notify } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Calendar navigation
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | Appointment["status"]>("all");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // Modal Criar
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scheduledAt, setScheduledAt] = useState(() => {
    const next = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return toLocalDatetimeInput(next.toISOString());
  });
  const [duration, setDuration] = useState(30);
  const [type, setType] = useState<Appointment["type"]>("retorno");
  const [leadId, setLeadId] = useState<string>("");
  const [clientId, setClientId] = useState<string>("");
  const [location, setLocation] = useState("Google Meet / WhatsApp");
  const [reminderWhatsapp, setReminderWhatsapp] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [appts, lds, cls] = await Promise.all([
        api.listAppointments(),
        api.listLeads(),
        api.listClients(),
      ]);
      setAppointments(appts);
      setLeads(lds);
      setClients(cls);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar agenda.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Se vier do CRM com ?leadId=... abre modal pré-preenchido
  useEffect(() => {
    const preLead = searchParams.get("leadId");
    if (preLead && leads.length > 0) {
      const found = leads.find((l) => l.id === preLead);
      if (found) {
        setLeadId(found.id);
        setClientId("");
        setTitle(`Retorno comercial — ${found.name}`);
        setType("retorno");
        setModalOpen(true);
        setSearchParams({}, { replace: true });
      }
    }
  }, [leads, searchParams, setSearchParams]);

  useLayoutEffect(() => {
    if (loading || !rootRef.current || isReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-agenda-anim]", {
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

  // Calendário mensal
  const calendarDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateIso: string | null; dayNumber: number | null; count: number }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateIso: null, dayNumber: null, count: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const count = appointments.filter(
        (a) => a.scheduled_at.slice(0, 10) === iso && a.status !== "cancelado",
      ).length;
      cells.push({ dateIso: iso, dayNumber: d, count });
    }
    return cells;
  }, [monthCursor, appointments]);

  const monthLabel = useMemo(() => {
    return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(monthCursor);
  }, [monthCursor]);

  const visibleAppointments = useMemo(() => {
    return appointments
      .filter((a) => {
        if (selectedDayIso && a.scheduled_at.slice(0, 10) !== selectedDayIso) return false;
        if (statusFilter !== "all" && a.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  }, [appointments, selectedDayIso, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !scheduledAt) {
      notify("Informe o título e a data/horário do compromisso.", "warn");
      return;
    }
    setSaving(true);
    try {
      const created = await api.createAppointment({
        title: title.trim(),
        description: description.trim(),
        scheduled_at: new Date(scheduledAt).toISOString(),
        duration_minutes: duration,
        type,
        lead_id: leadId || null,
        client_id: clientId || null,
        reminder_whatsapp: reminderWhatsapp,
        location: location.trim(),
      });
      setAppointments((prev) =>
        [created, ...prev].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)),
      );
      setModalOpen(false);
      setTitle("");
      setDescription("");
      setLeadId("");
      setClientId("");
      notify("Compromisso agendado com sucesso.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar agendamento.", "bad");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async (appt: Appointment, nextStatus: Appointment["status"]) => {
    setBusyId(appt.id);
    try {
      const updated = await api.updateAppointment(appt.id, { status: nextStatus });
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
      notify(`Agendamento marcado como ${STATUS_LABELS[nextStatus].label.toLowerCase()}.`, "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar status.", "bad");
    } finally {
      setBusyId(null);
    }
  };

  const handleSendWhatsAppReminder = async (appt: Appointment) => {
    const targetName = appt.cf_leads?.name || appt.cf_clients?.name || "Cliente";
    const phone = appt.cf_leads?.phone_sanitized || appt.cf_clients?.phone_sanitized;
    if (!phone) {
      notify("Vincule um lead ou cliente com WhatsApp válido para enviar o lembrete.", "warn");
      return;
    }
    setBusyId(appt.id);
    try {
      const text = `Olá ${targetName}! Lembrete do nosso compromisso "${appt.title}" agendado para ${formatDateTimeBR(appt.scheduled_at)}${appt.location ? ` (${appt.location})` : ""}. Qualquer imprevisto, nos avise por aqui.`;
      await api.sendWhatsAppMessage({
        phone,
        message: text,
        recipient_name: targetName,
        client_id: appt.client_id ?? undefined,
        event_type: "manual",
      });
      const updated = await api.updateAppointment(appt.id, {
        reminder_sent_at: new Date().toISOString(),
      });
      setAppointments((prev) => prev.map((a) => (a.id === appt.id ? { ...a, ...updated } : a)));
      notify(`Lembrete enviado no WhatsApp para ${targetName}.`, "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao enviar lembrete WhatsApp.", "bad");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteAppointment(id);
      setAppointments((prev) => prev.filter((a) => a.id !== id));
      notify("Compromisso excluído.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao excluir agendamento.", "bad");
    } finally {
      setBusyId(null);
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div ref={rootRef} className="space-y-6">
      {/* Action bar */}
      <div
        data-agenda-anim
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <p className="text-sm" style={{ color: "var(--ink-3)" }}>
          Acompanhe reuniões, retornos de leads e alinhamentos de cobrança com disparo de lembrete
          via WhatsApp.
        </p>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="cf-btn-primary px-4 py-2.5 text-sm inline-flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo Agendamento
        </button>
      </div>

      {/* Grid Calendar + Upcoming List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Monthly Calendar */}
        <section data-agenda-anim className="lg:col-span-5 cf-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2
              className="font-display text-base font-bold capitalize"
              style={{ color: "var(--ink)" }}
            >
              {monthLabel}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Mês anterior"
                onClick={() =>
                  setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))
                }
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: "var(--ink-2)" }}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDayIso(null);
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: "var(--ink-2)" }}
              >
                Hoje
              </button>
              <button
                type="button"
                aria-label="Próximo mês"
                onClick={() =>
                  setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))
                }
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: "var(--ink-2)" }}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="text-[11px] font-semibold py-1"
                style={{ color: "var(--ink-3)" }}
              >
                {w}
              </div>
            ))}
            {calendarDays.map((cell, idx) => {
              if (!cell.dateIso) return <div key={`empty-${idx}`} className="h-10" />;
              const isSelected = selectedDayIso === cell.dateIso;
              const isToday = todayIso === cell.dateIso;
              return (
                <button
                  key={cell.dateIso}
                  type="button"
                  onClick={() => setSelectedDayIso(isSelected ? null : cell.dateIso)}
                  className="h-10 rounded-xl flex flex-col items-center justify-center relative text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--accent)"
                      : isToday
                        ? "var(--accent-soft)"
                        : "transparent",
                    color: isSelected
                      ? "var(--accent-ink)"
                      : isToday
                        ? "var(--accent)"
                        : "var(--ink)",
                  }}
                >
                  <span className="font-mono-num">{cell.dayNumber}</span>
                  {cell.count > 0 && (
                    <span
                      className="w-1.5 h-1.5 rounded-full mt-0.5"
                      style={{ backgroundColor: isSelected ? "#ffffff" : "var(--accent)" }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {selectedDayIso && (
            <div
              className="pt-3 border-t flex items-center justify-between text-xs"
              style={{ borderColor: "var(--line)" }}
            >
              <span style={{ color: "var(--ink-2)" }}>
                Filtrando dia{" "}
                <strong className="font-mono-num">
                  {selectedDayIso.split("-").reverse().join("/")}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedDayIso(null)}
                className="font-semibold"
                style={{ color: "var(--accent)" }}
              >
                Mostrar todos
              </button>
            </div>
          )}
        </section>

        {/* Appointments List */}
        <section data-agenda-anim className="lg:col-span-7 space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(["all", "agendado", "concluido", "cancelado"] as const).map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors"
                  style={{
                    backgroundColor: active ? "var(--noir)" : "var(--card)",
                    color: active ? "var(--noir-ink)" : "var(--ink-2)",
                    border: "1px solid var(--line)",
                  }}
                >
                  {st === "all" ? "Todos" : STATUS_LABELS[st].label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="cf-card h-28 animate-pulse" />
              ))}
            </div>
          ) : visibleAppointments.length === 0 ? (
            <div className="cf-card p-8 text-center space-y-2">
              <CalendarIcon className="w-8 h-8 mx-auto" style={{ color: "var(--ink-4)" }} />
              <p className="font-semibold text-sm" style={{ color: "var(--ink)" }}>
                {selectedDayIso || statusFilter !== "all"
                  ? "Nenhum compromisso encontrado"
                  : "Sua agenda ainda está livre"}
              </p>
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                {selectedDayIso || statusFilter !== "all"
                  ? "Escolha outro dia ou volte para todos os compromissos."
                  : "Agende um retorno com um lead ou cliente para manter seu funil em movimento."}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {selectedDayIso || statusFilter !== "all" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDayIso(null);
                      setStatusFilter("all");
                    }}
                    className="cf-btn-secondary px-4 py-2 text-xs"
                  >
                    Limpar filtros
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Criar primeiro agendamento
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {visibleAppointments.slice((page - 1) * limit, page * limit).map((appt) => {
                  const typeMeta = TYPE_LABELS[appt.type];
                  const statusMeta = STATUS_LABELS[appt.status];
                  const linkedPerson = appt.cf_leads
                    ? {
                        kind: "Lead",
                        name: appt.cf_leads.name,
                        phone: appt.cf_leads.phone_sanitized,
                      }
                    : appt.cf_clients
                      ? {
                          kind: "Cliente",
                          name: appt.cf_clients.name,
                          phone: appt.cf_clients.phone_sanitized,
                        }
                      : null;
                  const isBusy = busyId === appt.id;

                  return (
                    <article key={appt.id} className="cf-card p-4 sm:p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap text-xs">
                            <span className="font-semibold" style={{ color: typeMeta.color }}>
                              {typeMeta.label}
                            </span>
                            <span style={{ color: "var(--ink-4)" }}>·</span>
                            <span className="font-semibold" style={{ color: statusMeta.color }}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <h3
                            className="font-display text-base font-bold mt-1"
                            style={{ color: "var(--ink)" }}
                          >
                            {appt.title}
                          </h3>
                          {appt.description && (
                            <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
                              {appt.description}
                            </p>
                          )}
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          <p
                            className="font-mono-num text-xs font-bold flex items-center sm:justify-end gap-1.5"
                            style={{ color: "var(--ink)" }}
                          >
                            <Clock className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                            {formatDateTimeBR(appt.scheduled_at)}
                          </p>
                          <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-3)" }}>
                            {appt.duration_minutes} min
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
                        style={{ color: "var(--ink-2)" }}
                      >
                        {linkedPerson && (
                          <span className="inline-flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5" style={{ color: "var(--ink-3)" }} />
                            <strong>{linkedPerson.kind}:</strong> {linkedPerson.name}
                            {linkedPerson.phone ? ` (${formatPhoneBR(linkedPerson.phone)})` : ""}
                          </span>
                        )}
                        {appt.location && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5" style={{ color: "var(--ink-3)" }} />
                            {appt.location}
                          </span>
                        )}
                      </div>

                      <div
                        className="pt-3 border-t flex items-center justify-between gap-2 flex-wrap"
                        style={{ borderColor: "var(--line)" }}
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          {linkedPerson?.phone && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSendWhatsAppReminder(appt)}
                              className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                            >
                              <Send className="w-3.5 h-3.5" style={{ color: "var(--good)" }} />
                              {appt.reminder_sent_at
                                ? "Reenviar WhatsApp"
                                : "Enviar lembrete WhatsApp"}
                            </button>
                          )}
                          {appt.status === "agendado" && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleUpdateStatus(appt, "concluido")}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                                style={{
                                  backgroundColor: "var(--good-soft)",
                                  color: "var(--good)",
                                }}
                              >
                                <Check className="w-3.5 h-3.5" />
                                Concluir
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleUpdateStatus(appt, "cancelado")}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                                style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Cancelar
                              </button>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(appt.id)}
                          aria-label="Excluir compromisso"
                          className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                          style={{ color: "var(--bad)" }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="cf-card overflow-hidden">
                <Pagination
                  page={page}
                  limit={limit}
                  total={visibleAppointments.length}
                  totalPages={Math.max(1, Math.ceil(visibleAppointments.length / limit))}
                  loading={loading}
                  onPageChange={setPage}
                  onLimitChange={(nextLimit) => {
                    setLimit(nextLimit);
                    setPage(1);
                  }}
                />
              </div>
            </>
          )}
        </section>
      </div>

      {/* Modal Novo Agendamento */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Novo Agendamento"
        subtitle="Conecte o compromisso a um lead do CRM ou a um cliente ativo."
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
              Título do compromisso *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Retorno de proposta anual"
              className="cf-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Data e horário *
              </label>
              <input
                type="datetime-local"
                required
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Duração (min)
              </label>
              <input
                type="number"
                min={10}
                max={240}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value) || 30)}
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Tipo
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as Appointment["type"])}
                className="cf-input w-full px-3 py-2.5 text-sm"
              >
                <option value="retorno">Retorno Comercial</option>
                <option value="reuniao">Reunião</option>
                <option value="cobranca">Alinhamento de Cobrança</option>
                <option value="demonstracao">Demonstração</option>
              </select>
            </div>
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Local / Canal
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Google Meet, WhatsApp, Escritório..."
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
                Lead vinculado (CRM)
              </label>
              <select
                value={leadId}
                onChange={(e) => {
                  setLeadId(e.target.value);
                  if (e.target.value) setClientId("");
                }}
                className="cf-input w-full px-3 py-2.5 text-sm"
              >
                <option value="">Nenhum lead</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} {l.company ? `(${l.company})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                className="block text-xs font-semibold mb-1.5"
                style={{ color: "var(--ink-2)" }}
              >
                Cliente vinculado
              </label>
              <select
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  if (e.target.value) setLeadId("");
                }}
                className="cf-input w-full px-3 py-2.5 text-sm"
              >
                <option value="">Nenhum cliente</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
              Pauta / Anotações
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalhes do retorno ou valores a negociar..."
              className="cf-input w-full px-3.5 py-2.5 text-sm resize-none"
            />
          </div>

          <label
            className="flex items-center gap-2.5 text-sm cursor-pointer"
            style={{ color: "var(--ink-2)" }}
          >
            <input
              type="checkbox"
              checked={reminderWhatsapp}
              onChange={(e) => setReminderWhatsapp(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)]"
            />
            Habilitar lembrete automático via WhatsApp
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="cf-btn-secondary px-4 py-2.5 text-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="cf-btn-primary px-5 py-2.5 text-sm">
              {saving ? "Agendando..." : "Salvar Agendamento"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const Route = createFileRoute("/agenda")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Agenda | Connect Finance 2.0" },
      {
        name: "description",
        content: "Agenda e gestão financeira da sua empresa no Connect Finance 2.0.",
      },
      { property: "og:title", content: "Agenda | Connect Finance 2.0" },
      { property: "og:description", content: "Agenda e gestão financeira da sua empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AgendaPage,
});
