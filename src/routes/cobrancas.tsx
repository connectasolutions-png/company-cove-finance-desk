import { createFileRoute } from "@tanstack/react-router";
import React, { lazy, useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, MoreHorizontal, Plus, QrCode, RefreshCw, Search, Send, Trash2 } from "lucide-react";
import { api } from "../services/api";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useApp } from "../context/AppContext";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { LazyBoundary } from "@/components/LazyPanel";

// Etapa 76 — modais e painel pesado carregados sob demanda (só quando abertos).
const ChargeActionsModal = lazy(() =>
  import("../components/ChargeActionsModal").then((m) => ({ default: m.ChargeActionsModal })),
);
const PixChargeModal = lazy(() =>
  import("../components/PixChargeModal").then((m) => ({ default: m.PixChargeModal })),
);
const SmartCollectionPanel = lazy(() =>
  import("@/components/collection/SmartCollectionPanel").then((m) => ({
    default: m.SmartCollectionPanel,
  })),
);
import type { Charge, Client } from "../types";
import { isChargeOverdue } from "../utils/finance";
import { formatCurrencyBRL, formatDateBR, parseCurrencyToCents } from "../utils/validators";

type StatusFilter = "all" | "pending" | "overdue" | "paid";

const ChargesPage: React.FC = () => {
  const { notify } = useApp();
  const [charges, setCharges] = useState<Charge[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedPix, setSelectedPix] = useState<Charge | null>(null);
  const [actionsCharge, setActionsCharge] = useState<Charge | null>(null);
  const [runningReminders, setRunningReminders] = useState(false);
  const [showSmart, setShowSmart] = useState(false);

  // Form state
  const [clientId, setClientId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [installments, setInstallments] = useState(1);
  const [openPixAfterCreate, setOpenPixAfterCreate] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    api
      .listClients()
      .then((cl) => {
        setClients(cl);
        if (cl.length > 0) setClientId((prev) => prev || cl[0].id);
      })
      .catch(() => {});
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listChargesPage({
        page,
        limit,
        status: filter,
        search: debouncedSearch,
      });
      setCharges(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar cobranças.", "bad");
    } finally {
      setLoading(false);
    }
  }, [page, limit, filter, debouncedSearch, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Etapa 73 — lista de cobranças atualiza sozinha quando um pagamento é confirmado.
  useRealtimeRefresh(["cf_charges", "cf_charge_payments"], () => void loadAll());

  const filtered = charges;

  const totals = charges.reduce(
    (acc, ch) => {
      if (ch.status === "paid") acc.paid += ch.amount_cents;
      else if (isChargeOverdue(ch)) acc.overdue += ch.amount_cents;
      else if (ch.status === "pending") acc.pending += ch.amount_cents;
      return acc;
    },
    { paid: 0, pending: 0, overdue: 0 },
  );

  async function handleCreateCharge(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = parseCurrencyToCents(amountInput);
    if (!clientId) {
      notify("Cadastre ou selecione um cliente primeiro.", "warn");
      return;
    }
    if (title.trim().length < 2 || amountCents < 100) {
      notify("Informe descrição e valor mínimo de R$ 1,00.", "warn");
      return;
    }

    setSaving(true);
    try {
      const created = await api.createCharge({
        client_id: clientId,
        title: title.trim(),
        description: description.trim(),
        amount_cents: amountCents,
        due_date: dueDate,
        payment_method: "pix",
        installment_total: installments,
        auto_send_whatsapp: true,
      });

      const list = Array.isArray(created) ? created : [created];
      setCharges((prev) => [...list, ...prev]);
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setAmountInput("");
      setInstallments(1);
      notify(
        list.length > 1
          ? `${list.length} parcelas criadas com sucesso!`
          : "Cobrança criada! Agora emita o QR Code PIX.",
        "good",
      );
      if (openPixAfterCreate && list[0]) {
        setSelectedPix(list[0]);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar cobrança.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkPaid(ch: Charge) {
    try {
      const updated = await api.updateChargeStatus(ch.id, "paid");
      setCharges((prev) =>
        prev.map((c) => (c.id === ch.id ? { ...c, ...updated, status: "paid" } : c)),
      );
      notify(`Cobrança #${ch.charge_code} baixada como paga e lançada no caixa!`, "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao dar baixa.", "bad");
    }
  }

  async function handleDelete(ch: Charge) {
    try {
      await api.deleteCharge(ch.id);
      setCharges((prev) => prev.filter((c) => c.id !== ch.id));
      notify("Cobrança removida.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao excluir cobrança.", "bad");
    }
  }

  async function handleRunReminders() {
    setRunningReminders(true);
    try {
      const res = await api.runAutoReminders();
      notify(
        `Régua executada: ${res.dispatched} cobrança(s) enviada(s) no WhatsApp (${res.skipped} ignorada(s)).`,
        "good",
      );
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao rodar régua automática.", "bad");
    } finally {
      setRunningReminders(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Resumo compacto */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="cf-card p-4">
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Recebido
          </p>
          <p className="font-mono-num text-xl font-bold mt-1" style={{ color: "var(--good)" }}>
            {formatCurrencyBRL(totals.paid)}
          </p>
        </div>
        <div className="cf-card p-4">
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Em Aberto
          </p>
          <p className="font-mono-num text-xl font-bold mt-1" style={{ color: "var(--warn)" }}>
            {formatCurrencyBRL(totals.pending)}
          </p>
        </div>
        <div className="cf-card p-4">
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Vencidas
          </p>
          <p className="font-mono-num text-xl font-bold mt-1" style={{ color: "var(--bad)" }}>
            {formatCurrencyBRL(totals.overdue)}
          </p>
        </div>
      </div>

      {showSmart ? (
        <LazyBoundary label="Carregando cobrança inteligente...">
          <SmartCollectionPanel />
        </LazyBoundary>
      ) : null}

      {/* Barra de controles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center p-1 rounded-xl"
            style={{ backgroundColor: "var(--card)" }}
          >
            {(
              [
                { id: "all", label: "Todas" },
                { id: "pending", label: "Pendentes" },
                { id: "overdue", label: "Vencidas" },
                { id: "paid", label: "Pagas" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: filter === tab.id ? "var(--accent)" : "transparent",
                  color: filter === tab.id ? "#ffffff" : "var(--ink-2)",
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--ink-3)" }}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente ou código..."
              className="cf-input pl-8 pr-3 py-2 text-xs w-56"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSmart((v) => !v)}
            className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <BellRing className="w-3.5 h-3.5" />
            {showSmart ? "Ocultar cobrança inteligente" : "Cobrança inteligente"}
          </button>
          <button
            type="button"
            onClick={handleRunReminders}
            disabled={runningReminders}
            className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <BellRing className="w-3.5 h-3.5" />
            {runningReminders ? "Enviando..." : "Disparar Lembretes"}
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Cobrança PIX
          </button>
        </div>
      </div>

      {/* Tabela principal */}
      <div className="cf-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr
                className="border-b text-[11px] font-semibold"
                style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
              >
                <th className="py-3 px-5">Código & Descrição</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Vencimento</th>
                <th className="py-3 px-4 text-right">Valor</th>
                <th className="py-3 px-4">PIX / WhatsApp</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-12 text-center text-sm"
                    style={{ color: "var(--ink-3)" }}
                  >
                    Carregando cobranças...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <div className="mx-auto max-w-sm space-y-2">
                      <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
                        {search.trim() || filter !== "all"
                          ? "Nenhuma cobrança encontrada neste filtro."
                          : "Você ainda não criou nenhuma cobrança."}
                      </p>
                      <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                        {search.trim() || filter !== "all"
                          ? "Ajuste a busca ou volte para todas as cobranças."
                          : "Crie a primeira cobrança PIX para gerar QR Code, copia e cola e enviar pelo WhatsApp."}
                      </p>
                      <div className="pt-2">
                        {search.trim() || filter !== "all" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearch("");
                              setFilter("all");
                              setPage(1);
                            }}
                            className="cf-btn-secondary px-4 py-2 text-xs"
                          >
                            Limpar filtros
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCreateOpen(true)}
                            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Criar primeira cobrança PIX
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((ch) => {
                  const overdue = isChargeOverdue(ch);
                  const stColor =
                    ch.status === "paid"
                      ? "var(--good)"
                      : overdue
                        ? "var(--bad)"
                        : ch.status === "cancelled"
                          ? "var(--ink-3)"
                          : "var(--warn)";
                  const stLabel =
                    ch.status === "paid"
                      ? "Pago"
                      : overdue
                        ? "Vencido"
                        : ch.status === "cancelled"
                          ? "Cancelado"
                          : "Pendente";

                  const hasPix = Boolean(ch.pix_qr_code || ch.pix_qr_code_base64);
                  const pixExpired =
                    Boolean(ch.pix_expires_at) &&
                    new Date(ch.pix_expires_at!).getTime() <= Date.now();
                  const hasValidPix = hasPix && !pixExpired;

                  return (
                    <tr
                      key={ch.id}
                      className="border-b last:border-b-0 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <td className="py-3.5 px-5">
                        <p className="text-sm font-semibold">{ch.title}</p>
                        <p className="text-xs font-mono-num" style={{ color: "var(--ink-3)" }}>
                          #{ch.charge_code}
                          {ch.installment_total > 1
                            ? ` · Parcela ${ch.installment_number}/${ch.installment_total}`
                            : ""}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-sm">{ch.cf_clients?.name ?? "—"}</p>
                        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                          {ch.cf_clients?.company_name || ch.cf_clients?.email || ""}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono-num">
                        {formatDateBR(ch.due_date)}
                      </td>
                      <td className="py-3.5 px-4 text-sm font-mono-num font-semibold text-right">
                        {formatCurrencyBRL(ch.amount_cents)}
                      </td>
                      <td className="py-3.5 px-4 text-xs" style={{ color: "var(--ink-2)" }}>
                        <span>
                          {hasValidPix ? "PIX gerado" : hasPix ? "PIX expirado" : "Sem PIX"}
                        </span>
                        <span className="mx-1.5" style={{ color: "var(--ink-4)" }}>
                          ·
                        </span>
                        <span className="font-mono-num">{ch.whatsapp_send_count} envio(s)</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold" style={{ color: stColor }}>
                        {stLabel}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedPix(ch)}
                            className="cf-btn-primary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            {hasValidPix ? "Ver PIX" : "Gerar PIX"}
                          </button>

                          {ch.status !== "paid" && (
                            <>
                              {hasValidPix && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const res = await api.sendChargePixWhatsApp(ch.id);
                                      setCharges((prev) =>
                                        prev.map((item) =>
                                          item.id === ch.id
                                            ? {
                                                ...item,
                                                whatsapp_send_count: item.whatsapp_send_count + 1,
                                              }
                                            : item,
                                        ),
                                      );
                                      if (res.mediaSent === false && res.mediaError) {
                                        notify(
                                          `Texto PIX enviado, mas a imagem do QR Code falhou: ${String(res.mediaError)}`,
                                          "warn",
                                        );
                                      } else {
                                        notify("QR Code e chave PIX enviados no WhatsApp!", "good");
                                      }
                                    } catch (err) {
                                      notify(
                                        err instanceof Error ? err.message : "Erro ao enviar.",
                                        "bad",
                                      );
                                    }
                                  }}
                                  aria-label={`Enviar WhatsApp cobrança ${ch.charge_code}`}
                                  title="Enviar QR Code + PIX no WhatsApp"
                                  className="cf-btn-secondary p-1.5"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleMarkPaid(ch)}
                                aria-label={`Confirmar pagamento da cobrança ${ch.charge_code}`}
                                title="Confirmar baixa manual"
                                className="cf-btn-secondary p-1.5"
                                style={{ color: "var(--good)" }}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>

                              {/* Fase 52 — regenerar PIX expirado (consulta o PSP antes e preserva histórico). */}
                              {!hasValidPix && ch.mp_payment_id ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const updated = await api.regenerateChargePix(ch.id);
                                      setCharges((prev) =>
                                        prev.map((item) => (item.id === ch.id ? { ...item, ...updated } : item)),
                                      );
                                      notify("Novo PIX gerado. O QR Code anterior foi preservado no histórico.", "good");
                                    } catch (err) {
                                      notify(
                                        err instanceof Error ? err.message : "Erro ao regenerar PIX.",
                                        "bad",
                                      );
                                    }
                                  }}
                                  aria-label={`Regenerar PIX da cobrança ${ch.charge_code}`}
                                  title="Regenerar PIX (expiração configurável)"
                                  className="cf-btn-secondary p-1.5"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => setActionsCharge(ch)}
                            aria-label={`Ações da cobrança ${ch.charge_code}`}
                            title="Editar, confirmar, pagamento parcial, 2ª via, cancelar e histórico"
                            className="cf-btn-secondary p-1.5"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDelete(ch)}
                            aria-label={`Excluir cobrança ${ch.charge_code}`}
                            title="Excluir cobrança"
                            className="cf-btn-secondary p-1.5"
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
        <Pagination
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          loading={loading}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />
      </div>

      {/* Modal Nova Cobrança */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nova Cobrança PIX"
        subtitle="Crie cobranças avulsas ou parceladas com envio automático no WhatsApp"
      >
        <form onSubmit={handleCreateCharge} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
              Cliente
            </label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="cf-input w-full px-3.5 py-2.5 text-sm"
              required
            >
              <option value="">Selecione um cliente...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.company_name ? `(${c.company_name})` : ""}
                </option>
              ))}
            </select>
            {(() => {
              const selectedClient = clients.find((c) => c.id === clientId);
              if (!selectedClient) return null;
              const hasCpf = Boolean(selectedClient.has_cpf || selectedClient.cpf_masked);
              return (
                <p
                  className="text-[11px] mt-1.5 font-medium"
                  style={{ color: hasCpf ? "var(--good)" : "var(--warn)" }}
                >
                  {hasCpf
                    ? `CPF cadastrado (${selectedClient.cpf_masked}) · pronto para enviar ao Mercado Pago PIX.`
                    : "Este cliente ainda não possui CPF salvo — o CPF será solicitado ao gerar o QR Code PIX."}
                </p>
              );
            })()}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
              Título da cobrança
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Mensalidade Consultoria · Dezembro"
              className="cf-input w-full px-3.5 py-2.5 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Valor (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="1.500,00"
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                1º Vencimento
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Parcelas
              </label>
              <input
                type="number"
                min={1}
                max={24}
                value={installments}
                onChange={(e) =>
                  setInstallments(Math.max(1, Math.min(24, Number(e.target.value) || 1)))
                }
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
              Observações / Detalhes (opcional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalhes do serviço ou contrato"
              className="cf-input w-full px-3.5 py-2 text-sm resize-none"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={openPixAfterCreate}
              onChange={(e) => setOpenPixAfterCreate(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)]"
            />
            <span className="text-sm" style={{ color: "var(--ink-2)" }}>
              Abrir janela de geração de QR Code PIX e envio WhatsApp ao salvar
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="cf-btn-secondary px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="cf-btn-primary px-5 py-2 text-sm">
              {saving ? "Salvando..." : "Criar Cobrança"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal PIX + WhatsApp */}
      {selectedPix ? (
        <LazyBoundary label="Carregando PIX...">
          <PixChargeModal
            charge={selectedPix}
            open={Boolean(selectedPix)}
            onClose={() => setSelectedPix(null)}
            onUpdated={(updated) => {
              setCharges((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
              setSelectedPix(updated);
            }}
          />
        </LazyBoundary>
      ) : null}

      {actionsCharge ? (
        <LazyBoundary label="Carregando ações da cobrança...">
          <ChargeActionsModal
            charge={actionsCharge}
            open={Boolean(actionsCharge)}
            onClose={() => setActionsCharge(null)}
            onUpdated={(updated) => {
              setCharges((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
              setActionsCharge(updated);
            }}
            onNotify={notify}
          />
        </LazyBoundary>
      ) : null}
    </div>
  );
};

export const Route = createFileRoute("/cobrancas")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Cobranças | Connect Finance 2.0" },
      {
        name: "description",
        content: "Cobranças e gestão financeira da sua empresa no Connect Finance 2.0.",
      },
      { property: "og:title", content: "Cobranças | Connect Finance 2.0" },
      { property: "og:description", content: "Cobranças e gestão financeira da sua empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ChargesPage,
});
