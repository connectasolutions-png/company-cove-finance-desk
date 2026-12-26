import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, Plus, Receipt, Trash2, Upload } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/services/api";
import {
  advancedApi,
  type CostCenterRow,
  type PayableRow,
  type PayablesPayload,
  type SupplierRow,
} from "@/services/advanced";
import { EmptyState, PageHeader, StatCard, Tabs } from "@/components/advanced/PageHeader";
import { Modal } from "@/components/Modal";
import { formatCurrencyBRL, formatDateBR, parseCurrencyToCents } from "@/utils/validators";

const CATEGORIES = [
  "Operacional",
  "Infraestrutura",
  "Equipe & Parceiros",
  "Marketing",
  "Impostos",
  "Software",
  "Outros",
];

const RECURRENCE_LABEL: Record<string, string> = {
  none: "Não recorrente",
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  overdue: "Vencida",
  paid: "Paga",
  cancelled: "Cancelada",
};

const STATUS_COLOR: Record<string, string> = {
  pending: "var(--warn)",
  overdue: "var(--bad)",
  paid: "var(--good)",
  cancelled: "var(--ink-3)",
};

function PayablesPage() {
  const { notify } = useApp();
  const [data, setData] = useState<PayablesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("payables");
  const [statusFilter, setStatusFilter] = useState("");
  const [busy, setBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState("Operacional");
  const [recurrence, setRecurrence] = useState("none");
  const [supplierId, setSupplierId] = useState("");
  const [costCenterId, setCostCenterId] = useState("");
  const [notes, setNotes] = useState("");
  const [generateRecurrences, setGenerateRecurrences] = useState(false);

  const [payModal, setPayModal] = useState<PayableRow | null>(null);
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState("pix");
  const [receiptUrl, setReceiptUrl] = useState("");
  const [uploading, setUploading] = useState(false);

  const [supplierModal, setSupplierModal] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [supplierDoc, setSupplierDoc] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");

  const [centerModal, setCenterModal] = useState(false);
  const [centerName, setCenterName] = useState("");
  const [centerCode, setCenterCode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.payables.list(statusFilter || undefined);
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar contas a pagar.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setDescription("");
    setAmountInput("");
    setDueDate(new Date().toISOString().slice(0, 10));
    setCategory("Operacional");
    setRecurrence("none");
    setSupplierId("");
    setCostCenterId("");
    setNotes("");
    setGenerateRecurrences(false);
    setModalOpen(true);
  }

  async function savePayable(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = parseCurrencyToCents(amountInput);
    if (description.trim().length < 2 || amountCents <= 0) {
      notify("Informe descrição e valor válidos.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await advancedApi.payables.create({
        description: description.trim(),
        amount_cents: amountCents,
        due_date: dueDate,
        category,
        recurrence,
        supplier_id: supplierId || null,
        cost_center_id: costCenterId || null,
        notes,
        generate_recurrences: generateRecurrences,
      });
      notify(
        res.generated > 0
          ? `Conta cadastrada e ${res.generated} recorrência(s) gerada(s).`
          : "Conta a pagar cadastrada.",
        "good",
      );
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cadastrar conta.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function uploadReceipt(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadMedia(file, "receipts");
      setReceiptUrl(res.public_url);
      notify("Comprovante anexado.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao anexar comprovante.", "bad");
    } finally {
      setUploading(false);
    }
  }

  async function confirmPay() {
    if (!payModal) return;
    setBusy(true);
    try {
      await advancedApi.payables.pay(payModal.id, {
        paid_at: paidAt,
        payment_method: paymentMethod,
        receipt_url: receiptUrl,
      });
      notify("Pagamento registrado e saída lançada no fluxo de caixa.", "good");
      setPayModal(null);
      setReceiptUrl("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar pagamento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function cancelPayable(p: PayableRow) {
    setBusy(true);
    try {
      await advancedApi.payables.cancel(p.id);
      notify("Conta cancelada.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cancelar.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function saveSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (supplierName.trim().length < 2) {
      notify("Informe o nome do fornecedor.", "warn");
      return;
    }
    setBusy(true);
    try {
      await advancedApi.payables.suppliers.create({
        name: supplierName.trim(),
        document: supplierDoc,
        email: supplierEmail,
        phone: supplierPhone,
      });
      notify("Fornecedor cadastrado.", "good");
      setSupplierModal(false);
      setSupplierName("");
      setSupplierDoc("");
      setSupplierEmail("");
      setSupplierPhone("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cadastrar fornecedor.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function saveCenter(e: React.FormEvent) {
    e.preventDefault();
    if (centerName.trim().length < 2) {
      notify("Informe o nome do centro de custo.", "warn");
      return;
    }
    setBusy(true);
    try {
      await advancedApi.payables.costCenters.create({ name: centerName.trim(), code: centerCode });
      notify("Centro de custo cadastrado.", "good");
      setCenterModal(false);
      setCenterName("");
      setCenterCode("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cadastrar centro de custo.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function removeSupplier(s: SupplierRow) {
    setBusy(true);
    try {
      await advancedApi.payables.suppliers.remove(s.id);
      notify("Fornecedor removido.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover fornecedor.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function removeCenter(c: CostCenterRow) {
    setBusy(true);
    try {
      await advancedApi.payables.costCenters.remove(c.id);
      notify("Centro de custo removido.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover centro de custo.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Contas a pagar"
        title="Despesas, fornecedores e recorrências"
        description="Cadastre fornecedores, centros de custo e despesas com vencimento, recorrência e comprovante. Ao registrar o pagamento, a saída é lançada automaticamente no fluxo de caixa."
        actions={
          <>
            <button type="button" onClick={() => setSupplierModal(true)} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              Fornecedor
            </button>
            <button type="button" onClick={() => setCenterModal(true)} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              Centro de custo
            </button>
            <button type="button" onClick={openNew} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              Nova conta
            </button>
          </>
        }
      />

      {loading || !data ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Pendentes" value={formatCurrencyBRL(data.totals.pending_cents)} tone="warn" />
            <StatCard label="Vencidas" value={formatCurrencyBRL(data.totals.overdue_cents)} tone="bad" />
            <StatCard label="Pagas" value={formatCurrencyBRL(data.totals.paid_cents)} tone="good" />
            <StatCard label="Total de contas" value={String(data.totals.count)} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              tabs={[
                { key: "payables", label: "Contas a pagar" },
                { key: "suppliers", label: "Fornecedores" },
                { key: "centers", label: "Centros de custo" },
              ]}
              active={tab}
              onChange={setTab}
            />
            {tab === "payables" ? (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="cf-input px-3 py-2 text-xs"
              >
                <option value="">Todas as situações</option>
                <option value="pending">Pendentes</option>
                <option value="overdue">Vencidas</option>
                <option value="paid">Pagas</option>
                <option value="cancelled">Canceladas</option>
              </select>
            ) : null}
          </div>

          {tab === "payables" ? (
            data.payables.length === 0 ? (
              <EmptyState
                icon={<Receipt className="w-8 h-8" />}
                title="Nenhuma conta a pagar cadastrada"
                hint="Cadastre sua primeira despesa para acompanhar vencimentos, recorrências e pagamentos."
                action={
                  <button
                    type="button"
                    onClick={openNew}
                    className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Cadastrar primeira conta
                  </button>
                }
              />
            ) : (
              <div className="cf-card p-5 overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Descrição</th>
                      <th className="py-2">Fornecedor</th>
                      <th className="py-2">Categoria</th>
                      <th className="py-2">Vencimento</th>
                      <th className="py-2 text-right">Valor</th>
                      <th className="py-2">Situação</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.payables.map((p) => (
                      <tr key={p.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2">
                          <span className="font-semibold">{p.description}</span>
                          {p.recurrence !== "none" ? (
                            <span className="block" style={{ color: "var(--ink-3)" }}>
                              {RECURRENCE_LABEL[p.recurrence]}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2">{p.cf_suppliers?.name ?? "—"}</td>
                        <td className="py-2">
                          {p.category}
                          {p.cf_cost_centers?.name ? (
                            <span className="block" style={{ color: "var(--ink-3)" }}>
                              {p.cf_cost_centers.name}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2">{formatDateBR(p.due_date)}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(p.amount_cents)}</td>
                        <td className="py-2">
                          <span className="font-semibold" style={{ color: STATUS_COLOR[p.effective_status] }}>
                            {STATUS_LABEL[p.effective_status] ?? p.effective_status}
                          </span>
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          {p.effective_status !== "paid" && p.effective_status !== "cancelled" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setPayModal(p);
                                  setPaidAt(new Date().toISOString().slice(0, 10));
                                  setPaymentMethod("pix");
                                  setReceiptUrl(p.receipt_url ?? "");
                                }}
                                className="cf-btn-primary px-2 py-1 text-[11px] mr-1 inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Pagar
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void cancelPayable(p)}
                                className="cf-btn-secondary px-2 py-1 text-[11px]"
                              >
                                Cancelar
                              </button>
                            </>
                          ) : p.receipt_url ? (
                            <a
                              href={p.receipt_url}
                              target="_blank"
                              rel="noreferrer"
                              className="cf-btn-secondary px-2 py-1 text-[11px]"
                            >
                              Comprovante
                            </a>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}

          {tab === "suppliers" ? (
            data.suppliers.length === 0 ? (
              <EmptyState
                icon={<Building2 className="w-8 h-8" />}
                title="Nenhum fornecedor cadastrado"
                hint="Cadastre fornecedores para vincular contas a pagar e manter o histórico organizado."
                action={
                  <button
                    type="button"
                    onClick={() => setSupplierModal(true)}
                    className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Cadastrar fornecedor
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {data.suppliers.map((s) => (
                  <article key={s.id} className="cf-card p-4 space-y-1 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sm">{s.name}</p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void removeSupplier(s)}
                        className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    {s.document ? <p style={{ color: "var(--ink-2)" }}>Doc.: {s.document}</p> : null}
                    {s.email ? <p style={{ color: "var(--ink-2)" }}>{s.email}</p> : null}
                    {s.phone ? <p style={{ color: "var(--ink-2)" }}>{s.phone}</p> : null}
                    <p style={{ color: s.status === "active" ? "var(--good)" : "var(--ink-3)" }}>
                      {s.status === "active" ? "Ativo" : "Inativo"}
                    </p>
                  </article>
                ))}
              </div>
            )
          ) : null}

          {tab === "centers" ? (
            data.cost_centers.length === 0 ? (
              <EmptyState
                title="Nenhum centro de custo cadastrado"
                hint="Crie centros de custo para separar despesas por área, projeto ou unidade de negócio."
                action={
                  <button
                    type="button"
                    onClick={() => setCenterModal(true)}
                    className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Criar centro de custo
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {data.cost_centers.map((c) => (
                  <article key={c.id} className="cf-card p-4 text-xs flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm">{c.name}</p>
                      {c.code ? <p style={{ color: "var(--ink-3)" }}>Código: {c.code}</p> : null}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeCenter(c)}
                      className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </article>
                ))}
              </div>
            )
          ) : null}
        </>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nova conta a pagar" size="lg">
        <form onSubmit={savePayable} className="space-y-3">
          <label className="block text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Descrição</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} className="cf-input w-full px-3 py-2" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Valor (R$)</span>
              <input value={amountInput} onChange={(e) => setAmountInput(e.target.value)} inputMode="decimal" className="cf-input w-full px-3 py-2" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Vencimento</span>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="cf-input w-full px-3 py-2" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Categoria</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="cf-input w-full px-3 py-2">
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Fornecedor</span>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="cf-input w-full px-3 py-2">
                <option value="">Sem fornecedor</option>
                {(data?.suppliers ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Centro de custo</span>
              <select value={costCenterId} onChange={(e) => setCostCenterId(e.target.value)} className="cf-input w-full px-3 py-2">
                <option value="">Sem centro de custo</option>
                {(data?.cost_centers ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Recorrência</span>
              <select value={recurrence} onChange={(e) => setRecurrence(e.target.value)} className="cf-input w-full px-3 py-2">
                {Object.entries(RECURRENCE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          {recurrence !== "none" ? (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={generateRecurrences} onChange={(e) => setGenerateRecurrences(e.target.checked)} />
              Gerar automaticamente as próximas 12 ocorrências desta conta recorrente
            </label>
          ) : null}
          <label className="block text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Observações</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} className="cf-input w-full px-3 py-2" />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="cf-btn-secondary px-4 py-2 text-xs">Cancelar</button>
            <button type="submit" disabled={busy} className="cf-btn-primary px-4 py-2 text-xs disabled:opacity-60">Salvar conta</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)} title="Registrar pagamento">
        {payModal ? (
          <div className="space-y-3 text-xs">
            <p>
              <strong>{payModal.description}</strong> · {formatCurrencyBRL(payModal.amount_cents)}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Data do pagamento</span>
                <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className="cf-input w-full px-3 py-2" />
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Forma de pagamento</span>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="cf-input w-full px-3 py-2">
                  <option value="pix">PIX</option>
                  <option value="boleto">Boleto</option>
                  <option value="cartao">Cartão</option>
                  <option value="transferencia">Transferência</option>
                  <option value="dinheiro">Dinheiro</option>
                </select>
              </label>
            </div>
            <div className="space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Comprovante (opcional)</span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="cf-btn-secondary px-3 py-2 text-[11px] inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? "Enviando…" : "Anexar comprovante"}
                  <input type="file" accept="image/*,application/pdf" onChange={uploadReceipt} className="hidden" />
                </label>
                {receiptUrl ? (
                  <a href={receiptUrl} target="_blank" rel="noreferrer" className="underline" style={{ color: "var(--info)" }}>
                    Ver comprovante
                  </a>
                ) : null}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayModal(null)} className="cf-btn-secondary px-4 py-2">Cancelar</button>
              <button type="button" disabled={busy} onClick={() => void confirmPay()} className="cf-btn-primary px-4 py-2 disabled:opacity-60">
                Confirmar pagamento
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal open={supplierModal} onClose={() => setSupplierModal(false)} title="Novo fornecedor">
        <form onSubmit={saveSupplier} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Nome</span>
            <input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} maxLength={140} className="cf-input w-full px-3 py-2" />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>CPF/CNPJ</span>
            <input value={supplierDoc} onChange={(e) => setSupplierDoc(e.target.value)} maxLength={32} className="cf-input w-full px-3 py-2" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>E-mail</span>
              <input value={supplierEmail} onChange={(e) => setSupplierEmail(e.target.value)} maxLength={140} className="cf-input w-full px-3 py-2" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Telefone</span>
              <input value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} maxLength={32} className="cf-input w-full px-3 py-2" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSupplierModal(false)} className="cf-btn-secondary px-4 py-2">Cancelar</button>
            <button type="submit" disabled={busy} className="cf-btn-primary px-4 py-2 disabled:opacity-60">Salvar</button>
          </div>
        </form>
      </Modal>

      <Modal open={centerModal} onClose={() => setCenterModal(false)} title="Novo centro de custo">
        <form onSubmit={saveCenter} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Nome</span>
            <input value={centerName} onChange={(e) => setCenterName(e.target.value)} maxLength={120} className="cf-input w-full px-3 py-2" />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Código (opcional)</span>
            <input value={centerCode} onChange={(e) => setCenterCode(e.target.value)} maxLength={40} className="cf-input w-full px-3 py-2" />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCenterModal(false)} className="cf-btn-secondary px-4 py-2">Cancelar</button>
            <button type="submit" disabled={busy} className="cf-btn-primary px-4 py-2 disabled:opacity-60">Salvar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export const Route = createFileRoute("/despesas")({
  component: () => (
    <FeatureGate featureKey="fin_payables">
      <PayablesPage />
    </FeatureGate>
  ),
});
