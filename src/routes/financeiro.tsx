import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import type { FinancialTransaction } from "../types";
import {
  buildTransactionsCsv,
  computeCategoryBreakdown,
  computeMonthlyCashflow,
} from "../utils/finance";
import { formatCurrencyBRL, formatDateBR, parseCurrencyToCents } from "../utils/validators";

const INCOME_CATEGORIES = [
  "Cobrança PIX",
  "Recorrência",
  "Consultoria",
  "Serviços",
  "Vendas",
  "Outros",
];
const EXPENSE_CATEGORIES = [
  "Operacional",
  "Infraestrutura",
  "Equipe & Parceiros",
  "Marketing",
  "Impostos",
  "Outros",
];

const FinancialPage: React.FC = () => {
  const { notify } = useApp();
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [pagedTx, setPagedTx] = useState<FinancialTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);

  // Form
  const [txType, setTxType] = useState<"income" | "expense">("income");
  const [category, setCategory] = useState("Serviços");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState("pix");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [uploading, setUploading] = useState(false);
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
      .listTransactions()
      .then(setTransactions)
      .catch((err) =>
        notify(err instanceof Error ? err.message : "Erro ao carregar financeiro.", "bad"),
      )
      .finally(() => setLoading(false));
  }, [notify]);

  const loadPagedTx = useCallback(async () => {
    setTableLoading(true);
    try {
      const res = await api.listTransactionsPage({
        page,
        limit,
        type: typeFilter,
        search: debouncedSearch,
      });
      setPagedTx(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao paginar movimentações.", "bad");
    } finally {
      setTableLoading(false);
    }
  }, [page, limit, typeFilter, debouncedSearch, notify]);

  useEffect(() => {
    void loadPagedTx();
  }, [loadPagedTx]);

  const activeTx = transactions.filter((t) => t.status !== "cancelled");
  const totalIncome = activeTx
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + t.amount_cents, 0);
  const totalExpense = activeTx
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + t.amount_cents, 0);
  const netBalance = totalIncome - totalExpense;
  const marginPct = totalIncome > 0 ? Math.round((netBalance / totalIncome) * 100) : 0;

  const monthly = computeMonthlyCashflow(transactions, 6);
  const expenseBreakdown = computeCategoryBreakdown(transactions, "expense");
  const incomeBreakdown = computeCategoryBreakdown(transactions, "income");

  const filtered = pagedTx;

  function openNewModal(defaultType: "income" | "expense") {
    setTxType(defaultType);
    setCategory(defaultType === "income" ? "Serviços" : "Operacional");
    setDescription("");
    setAmountInput("");
    setOccurredAt(new Date().toISOString().slice(0, 10));
    setPaymentMethod("pix");
    setAttachmentUrl("");
    setModalOpen(true);
  }

  async function handleUploadReceipt(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadMedia(file, "receipts");
      setAttachmentUrl(res.public_url);
      notify("Comprovante anexado no Storage!", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao anexar comprovante.", "bad");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = parseCurrencyToCents(amountInput);
    if (description.trim().length < 2 || amountCents <= 0) {
      notify("Informe descrição e valor positivo válido.", "warn");
      return;
    }
    setSaving(true);
    try {
      const created = await api.createTransaction({
        type: txType,
        category,
        description: description.trim(),
        amount_cents: amountCents,
        occurred_at: occurredAt,
        payment_method: paymentMethod,
        attachment_url: attachmentUrl,
      });
      setTransactions((prev) => [created, ...prev]);
      void loadPagedTx();
      setModalOpen(false);
      notify(
        txType === "income" ? "Entrada registrada no caixa!" : "Saída registrada no caixa!",
        "good",
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar lançamento.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(tx: FinancialTransaction) {
    try {
      await api.deleteTransaction(tx.id);
      setTransactions((prev) => prev.filter((item) => item.id !== tx.id));
      notify("Lançamento removido.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao excluir lançamento.", "bad");
    }
  }

  function handleExportCsv() {
    const csv = buildTransactionsCsv(filtered);
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Connect Finance 2.0-financeiro-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Relatório CSV exportado!", "good");
  }

  return (
    <div className="space-y-6">
      {/* KPIs Financeiros */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="cf-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs" style={{ color: "var(--ink-3)" }}>
              Total de Entradas
            </span>
            <ArrowUpRight className="w-4 h-4" style={{ color: "var(--good)" }} />
          </div>
          <p className="font-mono-num text-2xl font-bold mt-2" style={{ color: "var(--good)" }}>
            {formatCurrencyBRL(totalIncome)}
          </p>
        </div>

        <div className="cf-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs" style={{ color: "var(--ink-3)" }}>
              Total de Saídas
            </span>
            <ArrowDownLeft className="w-4 h-4" style={{ color: "var(--bad)" }} />
          </div>
          <p className="font-mono-num text-2xl font-bold mt-2" style={{ color: "var(--bad)" }}>
            {formatCurrencyBRL(totalExpense)}
          </p>
        </div>

        <div className="cf-card p-5">
          <span className="text-xs" style={{ color: "var(--ink-3)" }}>
            Saldo Líquido
          </span>
          <p
            className="font-mono-num text-2xl font-bold mt-2"
            style={{ color: netBalance >= 0 ? "var(--ink)" : "var(--bad)" }}
          >
            {formatCurrencyBRL(netBalance)}
          </p>
        </div>

        <div className="cf-card p-5">
          <span className="text-xs" style={{ color: "var(--ink-3)" }}>
            Margem Operacional
          </span>
          <p
            className="font-mono-num text-2xl font-bold mt-2"
            style={{ color: marginPct >= 0 ? "var(--good)" : "var(--bad)" }}
          >
            {marginPct}%
          </p>
        </div>
      </div>

      {/* Análises por Categoria + DRE Mensal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 cf-card p-5 space-y-4">
          <h2 className="font-display text-base font-bold">Composição de Receitas & Despesas</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold" style={{ color: "var(--good)" }}>
                Entradas por categoria
              </p>
              {incomeBreakdown.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Sem entradas registradas.
                </p>
              ) : (
                incomeBreakdown.slice(0, 5).map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate">{item.category}</span>
                      <span className="font-mono-num font-semibold">{item.percent}%</span>
                    </div>
                    <div
                      className="h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: "var(--card-3)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${item.percent}%`, backgroundColor: "var(--good)" }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
                Saídas por categoria
              </p>
              {expenseBreakdown.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Sem saídas registradas.
                </p>
              ) : (
                expenseBreakdown.slice(0, 5).map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate">{item.category}</span>
                      <span className="font-mono-num font-semibold">{item.percent}%</span>
                    </div>
                    <div
                      className="h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: "var(--card-3)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${item.percent}%`, backgroundColor: "var(--accent)" }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 cf-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Resumo Mensal (DRE Simplificado)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  className="border-b"
                  style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
                >
                  <th className="py-2">Mês</th>
                  <th className="py-2 text-right">Entradas</th>
                  <th className="py-2 text-right">Saídas</th>
                  <th className="py-2 text-right">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((m) => (
                  <tr
                    key={m.monthKey}
                    className="border-b last:border-b-0"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <td className="py-2 font-semibold">{m.label}</td>
                    <td className="py-2 text-right font-mono-num" style={{ color: "var(--good)" }}>
                      {formatCurrencyBRL(m.incomeCents)}
                    </td>
                    <td className="py-2 text-right font-mono-num" style={{ color: "var(--bad)" }}>
                      {formatCurrencyBRL(m.expenseCents)}
                    </td>
                    <td className="py-2 text-right font-mono-num font-semibold">
                      {formatCurrencyBRL(m.netCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Controles do Livro Caixa */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center p-1 rounded-xl"
            style={{ backgroundColor: "var(--card)" }}
          >
            {(
              [
                { id: "all", label: "Todos" },
                { id: "income", label: "Entradas" },
                { id: "expense", label: "Saídas" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTypeFilter(t.id);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors"
                style={{
                  backgroundColor: typeFilter === t.id ? "var(--accent)" : "transparent",
                  color: typeFilter === t.id ? "#ffffff" : "var(--ink-2)",
                }}
              >
                {t.label}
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
              placeholder="Buscar lançamento..."
              className="cf-input pl-8 pr-3 py-2 text-xs w-52"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => openNewModal("expense")}
            className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Saída
          </button>
          <button
            type="button"
            onClick={() => openNewModal("income")}
            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Entrada
          </button>
        </div>
      </div>

      {/* Tabela de Lançamentos */}
      <div className="cf-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr
                className="border-b text-[11px] font-semibold"
                style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
              >
                <th className="py-3 px-5">Data</th>
                <th className="py-3 px-4">Descrição</th>
                <th className="py-3 px-4">Categoria</th>
                <th className="py-3 px-4">Método</th>
                <th className="py-3 px-4 text-right">Valor</th>
                <th className="py-3 px-5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading || tableLoading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-sm"
                    style={{ color: "var(--ink-3)" }}
                  >
                    Carregando movimentações...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center">
                    <div className="mx-auto max-w-sm space-y-2">
                      <p className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
                        {search.trim() || typeFilter !== "all"
                          ? "Nenhum lançamento encontrado com esses filtros."
                          : "Seu livro caixa ainda está vazio."}
                      </p>
                      <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                        {search.trim() || typeFilter !== "all"
                          ? "Ajuste a busca ou volte para todos os lançamentos."
                          : "Registre a primeira entrada ou saída para acompanhar fluxo de caixa, DRE e margem operacional."}
                      </p>
                      <div className="pt-2">
                        {search.trim() || typeFilter !== "all" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearch("");
                              setTypeFilter("all");
                              setPage(1);
                            }}
                            className="cf-btn-secondary px-4 py-2 text-xs"
                          >
                            Limpar filtros
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openNewModal("income")}
                            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Registrar primeira entrada
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr
                    key={tx.id}
                    className="border-b last:border-b-0"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <td className="py-3.5 px-5 text-xs font-mono-num">
                      {formatDateBR(tx.occurred_at)}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-sm font-semibold">{tx.description}</p>
                      {tx.notes && (
                        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                          {tx.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs" style={{ color: "var(--ink-2)" }}>
                      {tx.category}
                    </td>
                    <td
                      className="py-3.5 px-4 text-xs uppercase font-mono-num"
                      style={{ color: "var(--ink-3)" }}
                    >
                      {tx.payment_method}
                    </td>
                    <td
                      className="py-3.5 px-4 text-sm font-mono-num font-bold text-right"
                      style={{ color: tx.type === "income" ? "var(--good)" : "var(--bad)" }}
                    >
                      {tx.type === "income" ? "+" : "-"} {formatCurrencyBRL(tx.amount_cents)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {tx.attachment_url && (
                          <a
                            href={tx.attachment_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Ver comprovante"
                            className="cf-btn-secondary p-1.5"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(tx)}
                          aria-label={`Excluir lançamento ${tx.description}`}
                          className="cf-btn-secondary p-1.5"
                          style={{ color: "var(--bad)" }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          loading={loading || tableLoading}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />
      </div>

      {/* Modal Novo Lançamento */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={txType === "income" ? "Registrar Entrada" : "Registrar Saída"}
        subtitle="Atualiza o fluxo de caixa e relatórios em tempo real"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div
            className="grid grid-cols-2 p-1 rounded-xl"
            style={{ backgroundColor: "var(--card-2)" }}
          >
            <button
              type="button"
              onClick={() => {
                setTxType("income");
                setCategory("Serviços");
              }}
              className="py-2 text-xs font-semibold rounded-lg"
              style={{
                backgroundColor: txType === "income" ? "var(--good)" : "transparent",
                color: txType === "income" ? "#ffffff" : "var(--ink-2)",
              }}
            >
              Entrada (Receita)
            </button>
            <button
              type="button"
              onClick={() => {
                setTxType("expense");
                setCategory("Operacional");
              }}
              className="py-2 text-xs font-semibold rounded-lg"
              style={{
                backgroundColor: txType === "expense" ? "var(--bad)" : "transparent",
                color: txType === "expense" ? "#ffffff" : "var(--ink-2)",
              }}
            >
              Saída (Despesa)
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
              Descrição
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                txType === "income"
                  ? "Ex.: Projeto consultoria mensal"
                  : "Ex.: Servidor Evolution API"
              }
              className="cf-input w-full px-3.5 py-2.5 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Valor (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="450,00"
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Data
              </label>
              <input
                type="date"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              >
                {(txType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Forma de pagamento
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="cf-input w-full px-3.5 py-2.5 text-sm"
              >
                <option value="pix">PIX</option>
                <option value="cartao">Cartão</option>
                <option value="boleto">Boleto</option>
                <option value="transferencia">Transferência</option>
                <option value="dinheiro">Dinheiro</option>
              </select>
            </div>
          </div>

          <div
            className="p-3 rounded-xl border flex items-center justify-between gap-2"
            style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
          >
            <span className="text-xs" style={{ color: "var(--ink-2)" }}>
              {attachmentUrl ? "Comprovante anexado" : "Comprovante / Nota fiscal (opcional)"}
            </span>
            <label className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? "Enviando..." : "Enviar arquivo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={handleUploadReceipt}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="cf-btn-secondary px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="cf-btn-primary px-5 py-2 text-sm">
              {saving ? "Salvando..." : "Salvar Lançamento"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const Route = createFileRoute("/financeiro")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Financeiro | Connect Finance 2.0" },
      {
        name: "description",
        content: "Financeiro e gestão financeira da sua empresa no Connect Finance 2.0.",
      },
      { property: "og:title", content: "Financeiro | Connect Finance 2.0" },
      { property: "og:description", content: "Financeiro e gestão financeira da sua empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FinancialPage,
});
