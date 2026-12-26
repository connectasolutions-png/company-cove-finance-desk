import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useState } from "react";
import { FileText, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/services/api";
import { collectionApi } from "@/services/collection";
import { Modal } from "@/components/Modal";
import type { Client, Contract } from "@/types";
import { formatCurrencyBRL, formatDateBR, parseCurrencyToCents } from "@/utils/validators";

const PERIODICITY_OPTIONS: Array<{ value: Contract["periodicity"]; label: string }> = [
  { value: "monthly", label: "Mensal" },
  { value: "bimonthly", label: "Bimestral" },
  { value: "quarterly", label: "Trimestral" },
  { value: "semiannual", label: "Semestral" },
  { value: "annual", label: "Anual" },
];

const STATUS_LABEL: Record<string, string> = {
  active: "Ativo",
  paused: "Pausado",
  finished: "Encerrado",
  cancelled: "Cancelado",
};

const STATUS_COLOR: Record<string, string> = {
  active: "var(--good)",
  paused: "var(--warn)",
  finished: "var(--ink-3)",
  cancelled: "var(--bad)",
};

function ContractsPage() {
  const { notify } = useApp();
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Contract | null>(null);
  const [saving, setSaving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState<Contract | null>(null);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [historyCharges, setHistoryCharges] = useState<Array<Record<string, unknown>>>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [clientId, setClientId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [periodicity, setPeriodicity] = useState<Contract["periodicity"]>("monthly");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [dueDay, setDueDay] = useState("10");
  const [nextBilling, setNextBilling] = useState("");
  const [status, setStatus] = useState<Contract["status"]>("active");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, cl] = await Promise.all([collectionApi.listContracts(), api.listClients()]);
      setContracts(list);
      setClients(cl);
      if (cl.length > 0) setClientId((prev) => prev || cl[0].id);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar contratos.", "bad");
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
    setAmountInput("");
    setPeriodicity("monthly");
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate("");
    setDueDay("10");
    setNextBilling("");
    setStatus("active");
    setModalOpen(true);
  }

  function openEdit(c: Contract) {
    setEditing(c);
    setClientId(c.client_id);
    setName(c.name);
    setDescription(c.description);
    setAmountInput((c.amount_cents / 100).toFixed(2).replace(".", ","));
    setPeriodicity(c.periodicity);
    setStartDate(c.start_date.slice(0, 10));
    setEndDate(c.end_date ? c.end_date.slice(0, 10) : "");
    setDueDay(String(c.due_day));
    setNextBilling(c.next_billing_date ? c.next_billing_date.slice(0, 10) : "");
    setStatus(c.status);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = parseCurrencyToCents(amountInput);
    if (!clientId || name.trim().length < 2 || amountCents < 100) {
      notify("Informe cliente, nome e valor mínimo de R$ 1,00.", "warn");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        client_id: clientId,
        name: name.trim(),
        description: description.trim(),
        amount_cents: amountCents,
        periodicity,
        start_date: startDate,
        end_date: endDate || null,
        due_day: Number(dueDay) || 10,
        next_billing_date: nextBilling || undefined,
        status,
      };
      if (editing) {
        const updated = await collectionApi.updateContract(editing.id, payload);
        setContracts((prev) => prev.map((c) => (c.id === editing.id ? updated : c)));
        notify("Contrato atualizado.", "good");
      } else {
        const created = await collectionApi.createContract(payload);
        setContracts((prev) => [created, ...prev]);
        notify("Contrato cadastrado.", "good");
      }
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar contrato.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: Contract) {
    try {
      await collectionApi.deleteContract(c.id);
      setContracts((prev) => prev.filter((x) => x.id !== c.id));
      notify("Contrato removido.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover contrato.", "bad");
    }
  }

  async function handleGenerateCharge(c: Contract) {
    try {
      const due = c.next_billing_date || new Date().toISOString().slice(0, 10);
      await api.createCharge({
        client_id: c.client_id,
        title: c.name,
        description: c.description || `Contrato ${c.name}`,
        amount_cents: c.amount_cents,
        due_date: due.slice(0, 10),
        payment_method: "pix",
        installment_total: 1,
        auto_send_whatsapp: true,
      });
      notify("Cobrança do contrato gerada.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao gerar cobrança.", "bad");
    }
  }

  // Etapa 20 — geração recorrente idempotente das competências vencidas do contrato.
  async function handleGenerateDue(c: Contract) {
    setBusyId(c.id);
    try {
      const res = await collectionApi.generateDueContractCharges(c.id);
      notify(
        res.charges_created > 0
          ? `${res.charges_created} cobrança(s) recorrente(s) gerada(s) para ${c.name}.`
          : res.skipped_existing > 0
            ? "As competências vencidas já possuem cobrança gerada."
            : "Nenhuma competência vencida para gerar.",
        res.charges_created > 0 ? "good" : "info",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao gerar recorrência.", "bad");
    } finally {
      setBusyId(null);
    }
  }

  async function openHistory(c: Contract) {
    setHistoryOpen(c);
    try {
      const res = await collectionApi.getContract(c.id);
      setHistory(res.history);
      setHistoryCharges(res.charges);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar histórico.", "bad");
    }
  }

  return (
    <div className="space-y-5">
      <header className="cf-card p-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Serviços recorrentes</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            Contratos e serviços
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--ink-2)" }}>
            Contratos vinculados aos seus clientes — separados dos planos de assinatura do Connect
            Finance.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Novo contrato
        </button>
      </header>

      {loading ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : contracts.length === 0 ? (
        <div className="cf-card p-8 text-center space-y-2">
          <FileText className="w-8 h-8 mx-auto" style={{ color: "var(--ink-3)" }} />
          <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
            Nenhum contrato cadastrado ainda.
          </p>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--ink-3)" }}>
            Cadastre um contrato recorrente para gerar cobranças mensais automaticamente e acompanhar
            competências vencidas sem duplicidade.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={openNew}
              className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Criar primeiro contrato
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {contracts.map((c) => (
            <article key={c.id} className="cf-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{c.name}</p>
                  <p className="text-xs truncate" style={{ color: "var(--ink-3)" }}>
                    {c.cf_clients?.name ?? "Cliente"}
                  </p>
                </div>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                  style={{ color: STATUS_COLOR[c.status], backgroundColor: "var(--card-3)" }}
                >
                  {STATUS_LABEL[c.status]}
                </span>
              </div>
              <p className="font-display text-xl font-bold font-mono-num">
                {formatCurrencyBRL(c.amount_cents)}
                <span className="text-xs font-normal ml-1" style={{ color: "var(--ink-3)" }}>
                  / {PERIODICITY_OPTIONS.find((p) => p.value === c.periodicity)?.label.toLowerCase()}
                </span>
              </p>
              <div className="text-xs space-y-0.5" style={{ color: "var(--ink-2)" }}>
                <p>Início: {formatDateBR(c.start_date)}{c.end_date ? ` · fim: ${formatDateBR(c.end_date)}` : ""}</p>
                <p>Vencimento: dia {c.due_day}</p>
                <p>Próxima cobrança: {c.next_billing_date ? formatDateBR(c.next_billing_date) : "—"}</p>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
                <button
                  type="button"
                  onClick={() => void handleGenerateCharge(c)}
                  className="cf-btn-primary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Gerar cobrança
                </button>
                {c.status === "active" && c.auto_generate && c.next_billing_date ? (
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => void handleGenerateDue(c)}
                    className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                    title="Gera as competências vencidas sem duplicar cobranças já criadas"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyId === c.id ? "animate-spin" : ""}`} />
                    Gerar vencidas
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void openHistory(c)}
                  className="cf-btn-secondary px-2.5 py-1.5 text-xs"
                >
                  Histórico
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(c)}
                  className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Editar contrato" : "Novo contrato"}>
        <form onSubmit={handleSave} className="space-y-3">
          <label className="block text-sm space-y-1">
            <span>Cliente</span>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="cf-input w-full px-3 py-2"
              disabled={Boolean(editing)}
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm space-y-1">
            <span>Nome do contrato</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="cf-input w-full px-3 py-2" maxLength={140} />
          </label>
          <label className="block text-sm space-y-1">
            <span>Descrição</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="cf-input w-full px-3 py-2 min-h-[70px]"
              maxLength={600}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm space-y-1">
              <span>Valor (R$)</span>
              <input value={amountInput} onChange={(e) => setAmountInput(e.target.value)} className="cf-input w-full px-3 py-2" placeholder="1.490,00" />
            </label>
            <label className="block text-sm space-y-1">
              <span>Periodicidade</span>
              <select
                value={periodicity}
                onChange={(e) => setPeriodicity(e.target.value as Contract["periodicity"])}
                className="cf-input w-full px-3 py-2"
              >
                {PERIODICITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm space-y-1">
              <span>Data de início</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="cf-input w-full px-3 py-2" />
            </label>
            <label className="block text-sm space-y-1">
              <span>Data de término (opcional)</span>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="cf-input w-full px-3 py-2" />
            </label>
            <label className="block text-sm space-y-1">
              <span>Dia de vencimento</span>
              <input type="number" min={1} max={31} value={dueDay} onChange={(e) => setDueDay(e.target.value)} className="cf-input w-full px-3 py-2" />
            </label>
            <label className="block text-sm space-y-1">
              <span>Próxima cobrança</span>
              <input type="date" value={nextBilling} onChange={(e) => setNextBilling(e.target.value)} className="cf-input w-full px-3 py-2" />
            </label>
          </div>
          <label className="block text-sm space-y-1">
            <span>Situação</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Contract["status"])}
              className="cf-input w-full px-3 py-2"
            >
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="cf-btn-secondary px-4 py-2 text-sm">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="cf-btn-primary px-4 py-2 text-sm">
              {saving ? "Salvando..." : "Salvar contrato"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(historyOpen)}
        onClose={() => setHistoryOpen(null)}
        title={`Histórico · ${historyOpen?.name ?? ""}`}
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          <div>
            <p className="cf-eyebrow mb-2">Alterações do contrato</p>
            {history.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Sem alterações registradas.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {history.map((h) => (
                  <li key={String(h["id"])} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                    <strong>{String(h["action"])}</strong> · {formatDateBR(String(h["created_at"] ?? ""))}
                    <pre className="text-[10px] mt-1 whitespace-pre-wrap" style={{ color: "var(--ink-3)" }}>
                      {JSON.stringify(h["changes"] ?? {})}
                    </pre>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="cf-eyebrow mb-2">Cobranças do contrato</p>
            {historyCharges.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhuma cobrança vinculada.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {historyCharges.map((ch) => (
                  <li key={String(ch["id"])} className="flex justify-between gap-2 rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                    <span>
                      {String(ch["title"])} · {formatDateBR(String(ch["due_date"] ?? ""))}
                    </span>
                    <span className="font-mono-num font-semibold">
                      {formatCurrencyBRL(Number(ch["amount_cents"] ?? 0))} · {String(ch["status"])}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

export const Route = createFileRoute("/contratos")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Contratos e serviços | Connect Finance" },
      { name: "description", content: "Contratos recorrentes vinculados aos clientes." },
    ],
  }),
  component: ContractsPage,
});
