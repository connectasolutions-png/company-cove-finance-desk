import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Download, FileUp, Link2, RefreshCw, Unlink } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type BankMovement, type BankOverview } from "@/services/financeEcosystem";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";
import { downloadXlsx, downloadPdf } from "@/utils/exportFiles";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  auto_matched: "Conciliado automaticamente",
  manual_matched: "Conciliado manualmente",
  divergent: "Divergente",
  duplicate: "Duplicado",
  unidentified: "Não identificado",
  ignored: "Ignorado",
};

const KIND_LABEL: Record<string, string> = {
  pix: "PIX",
  ted: "TED",
  doc: "DOC",
  boleto: "Boleto",
  card: "Cartão",
  fee: "Tarifa",
  transfer: "Transferência",
  refund: "Estorno",
  interest: "Juros/Rendimento",
  other: "Outro",
};

function statusColor(status: string): string {
  if (status === "auto_matched" || status === "manual_matched") return "var(--good)";
  if (status === "divergent" || status === "duplicate") return "var(--bad)";
  if (status === "unidentified") return "var(--warn)";
  return "var(--ink-2)";
}

export const BankReconciliationPanel: React.FC = () => {
  const { notify } = useApp();
  const [overview, setOverview] = useState<BankOverview | null>(null);
  const [movements, setMovements] = useState<BankMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [accountForm, setAccountForm] = useState({
    name: "",
    bank_name: "",
    agency: "",
    account_number: "",
    initial_balance: "",
  });
  const [importAccount, setImportAccount] = useState("");
  const [importFormat, setImportFormat] = useState("auto");
  const [importResult, setImportResult] = useState<string>("");
  const [matchMovement, setMatchMovement] = useState("");
  const [matchCharge, setMatchCharge] = useState("");
  const [matchJustification, setMatchJustification] = useState("");
  const [charges, setCharges] = useState<Array<{ id: string; charge_code: string; title: string; amount_cents: number }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, mv] = await Promise.all([
        financeEcosystemApi.bank.overview(),
        financeEcosystemApi.bank.movements({
          status: statusFilter || undefined,
          bank_account_id: accountFilter || undefined,
        }),
      ]);
      setOverview(ov);
      setMovements(mv);
      if (!importAccount && ov.accounts.length > 0) setImportAccount(ov.accounts[0]!.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar conciliação bancária.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify, statusFilter, accountFilter, importAccount]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, accountFilter]);

  useEffect(() => {
    // Carrega cobranças em aberto para conciliação manual (via API avançada existente).
    import("@/services/advanced").then(({ advancedApi }) =>
      advancedApi.reconciliation
        .get()
        .then((d) => {
          setCharges(
            (d.charges ?? [])
              .filter((c) => c["status"] !== "cancelled" && c["status"] !== "paid")
              .map((c) => ({
                id: String(c["id"]),
                charge_code: String(c["charge_code"] ?? ""),
                title: String(c["title"] ?? ""),
                amount_cents: Number(c["amount_cents"] ?? 0),
              })),
          );
        })
        .catch(() => undefined),
    );
  }, []);

  async function createAccount() {
    if (accountForm.name.trim().length < 2) {
      notify("Informe o nome da conta.", "warn");
      return;
    }
    setBusy(true);
    try {
      await financeEcosystemApi.bank.createAccount({
        name: accountForm.name,
        bank_name: accountForm.bank_name,
        agency: accountForm.agency,
        account_number: accountForm.account_number,
        initial_balance_cents: Math.round(Number(accountForm.initial_balance.replace(",", ".") || 0) * 100),
      });
      notify("Conta bancária cadastrada.", "good");
      setShowAccountForm(false);
      setAccountForm({ name: "", bank_name: "", agency: "", account_number: "", initial_balance: "" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cadastrar conta.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file: File | null) {
    if (!file) return;
    if (!importAccount) {
      notify("Cadastre ou selecione uma conta bancária antes de importar.", "warn");
      return;
    }
    setBusy(true);
    setImportResult("");
    try {
      const content = await file.text();
      const res = await financeEcosystemApi.bank.importStatement({
        bank_account_id: importAccount,
        content,
        format: importFormat === "auto" ? undefined : importFormat,
        file_name: file.name,
      });
      const bankInfo = res.bank_name ? ` · ${res.bank_name}` : "";
      const purposeInfo = res.purpose && res.purpose !== "extrato" ? ` · finalidade: ${res.purpose}` : "";
      const lineInfo = res.line_errors && res.line_errors.length > 0
        ? ` · 1º erro na linha ${res.line_errors[0].line}: ${res.line_errors[0].message}`
        : "";
      if (res.already_imported) {
        setImportResult(`Arquivo já importado anteriormente (${res.bank_name || res.format.toUpperCase()}). Nenhuma movimentação duplicada foi criada.`);
        notify("Este arquivo já foi importado nesta conta.", "warn");
        return;
      }
      setImportResult(
        `Formato ${res.format.toUpperCase()}${res.layout ? ` (${res.layout})` : ""}${bankInfo}${purposeInfo}: ${res.imported} importada(s), ${res.duplicates} duplicada(s), ${res.errors.length} erro(s).${lineInfo}`,
      );
      notify(`${res.imported} movimentação(ões) importada(s).`, res.imported > 0 ? "good" : "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao importar extrato.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function runAuto() {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.bank.autoReconcile(accountFilter || undefined);
      notify(
        `${res.linked} conciliada(s) automaticamente · ${res.duplicates} duplicada(s) · ${res.unidentified} não identificada(s).`,
        res.linked > 0 ? "good" : "info",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro na conciliação automática.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function manualMatch() {
    if (!matchMovement || !matchCharge) {
      notify("Selecione a movimentação e a cobrança.", "warn");
      return;
    }
    if (matchJustification.trim().length < 10) {
      notify("Informe uma justificativa com pelo menos 10 caracteres.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await financeEcosystemApi.bank.manualMatch(matchMovement, matchCharge, matchJustification);
      notify(
        res.difference_cents === 0
          ? "Movimentação conciliada manualmente."
          : `Conciliada com divergência de ${formatCurrencyBRL(Math.abs(res.difference_cents))}.`,
        res.difference_cents === 0 ? "good" : "warn",
      );
      setMatchMovement("");
      setMatchCharge("");
      setMatchJustification("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro na conciliação manual.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function unmatch(id: string) {
    setBusy(true);
    try {
      await financeEcosystemApi.bank.unmatch(id);
      notify("Vínculo removido.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao desvincular.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const exportRows = useMemo<Array<Record<string, string | number>>>(
    () =>
      movements.map((m) => ({
        Data: formatDateBR(m.movement_date),
        Conta: m.cf_bank_accounts?.name ?? "",
        Tipo: m.direction === "credit" ? "Crédito" : "Débito",
        Natureza: KIND_LABEL[m.kind] ?? m.kind,
        Descrição: m.description,
        Documento: m.document,
        Valor: (m.amount_cents / 100).toFixed(2),
        Status: STATUS_LABEL[m.status] ?? m.status,
        Confiança: m.match_confidence,
        Motivo: m.match_reason,
      })),
    [movements],
  );

  function exportCsv() {
    const headers = Object.keys(exportRows[0] ?? { Data: "" });
    const csv = [headers.join(";"), ...exportRows.map((r) => headers.map((h) => String(r[h] ?? "")).join(";"))].join("\n");
    const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `conciliacao-bancaria-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const pendingMovements = movements.filter((m) => m.direction === "credit" && ["pending", "unidentified", "divergent"].includes(m.status));

  return (
    <section className="cf-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="cf-eyebrow">Fase 55 · Conciliação bancária</p>
          <h2 className="font-display text-lg font-bold tracking-tight mt-0.5">Contas, extratos e conciliação bancária</h2>
          <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
            Importe extratos em CSV, OFX ou CNAB 240/400, acompanhe saldo importado, tarifas, estornos e concilie
            movimentações com cobranças. Uma movimentação isolada nunca confirma pagamento sem correspondência confiável.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowAccountForm((v) => !v)} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" /> Nova conta
          </button>
          <button type="button" disabled={busy} onClick={() => void runAuto()} className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} /> Conciliar automaticamente
          </button>
        </div>
      </div>

      {showAccountForm ? (
        <div className="p-3 rounded-xl border grid grid-cols-1 sm:grid-cols-5 gap-2" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
          <input className="cf-input px-2 py-1.5 text-xs" placeholder="Nome da conta" value={accountForm.name} onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })} />
          <input className="cf-input px-2 py-1.5 text-xs" placeholder="Banco" value={accountForm.bank_name} onChange={(e) => setAccountForm({ ...accountForm, bank_name: e.target.value })} />
          <input className="cf-input px-2 py-1.5 text-xs" placeholder="Agência" value={accountForm.agency} onChange={(e) => setAccountForm({ ...accountForm, agency: e.target.value })} />
          <input className="cf-input px-2 py-1.5 text-xs" placeholder="Conta" value={accountForm.account_number} onChange={(e) => setAccountForm({ ...accountForm, account_number: e.target.value })} />
          <div className="flex gap-2">
            <input className="cf-input px-2 py-1.5 text-xs w-full" placeholder="Saldo inicial (R$)" value={accountForm.initial_balance} onChange={(e) => setAccountForm({ ...accountForm, initial_balance: e.target.value })} />
            <button type="button" disabled={busy} onClick={() => void createAccount()} className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-60">Salvar</button>
          </div>
        </div>
      ) : null}

      {loading || !overview ? (
        <div className="h-40 animate-pulse rounded-xl" style={{ backgroundColor: "var(--card-2)" }} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Saldo importado" value={formatCurrencyBRL(overview.summary.imported_balance_cents)} hint={`Saldo inicial ${formatCurrencyBRL(overview.summary.initial_balance_cents)}`} />
            <StatCard label="Total recebido" value={formatCurrencyBRL(overview.summary.received_cents)} tone="good" />
            <StatCard label="Total conciliado" value={formatCurrencyBRL(overview.summary.reconciled_cents)} tone="good" />
            <StatCard label="Pendente" value={formatCurrencyBRL(overview.summary.pending_cents)} tone="warn" />
            <StatCard label="Divergências" value={formatCurrencyBRL(overview.summary.divergent_cents)} tone={overview.summary.divergent_cents > 0 ? "bad" : "default"} />
            <StatCard label="Tarifas" value={formatCurrencyBRL(overview.summary.fees_cents)} />
            <StatCard label="Estornos" value={formatCurrencyBRL(overview.summary.refunds_cents)} />
            <StatCard label="Não identificadas" value={String(overview.summary.unidentified_count)} hint={`${overview.summary.duplicate_count} duplicada(s)`} tone={overview.summary.unidentified_count > 0 ? "warn" : "default"} />
          </div>

          <div className="p-3 rounded-xl border space-y-2" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
            <p className="text-xs font-semibold flex items-center gap-1.5"><FileUp className="w-3.5 h-3.5" /> Importar extrato bancário</p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select className="cf-input px-2 py-1.5 text-xs" value={importAccount} onChange={(e) => setImportAccount(e.target.value)}>
                <option value="">Selecione a conta…</option>
                {overview.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}{a.bank_name ? ` · ${a.bank_name}` : ""}</option>
                ))}
              </select>
              <select className="cf-input px-2 py-1.5 text-xs" value={importFormat} onChange={(e) => setImportFormat(e.target.value)}>
                <option value="auto">Detectar formato</option>
                <option value="csv">CSV</option>
                <option value="ofx">OFX</option>
                <option value="cnab">CNAB 240/400</option>
              </select>
              <input
                type="file"
                accept=".csv,.ofx,.txt,.rem,.ret,text/plain"
                disabled={busy}
                onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
                className="text-xs"
              />
              <div className="text-[11px] flex items-center" style={{ color: "var(--ink-3)" }}>
                {importResult || "CSV com cabeçalho ou posicional; OFX; CNAB 240 (segmento E) e 400 (tipo 1)."}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <select className="cf-input px-2 py-1.5 text-xs" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
              <option value="">Todas as contas</option>
              {overview.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
            <select className="cf-input px-2 py-1.5 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Todos os status</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button type="button" onClick={exportCsv} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"><Download className="w-3 h-3" /> CSV</button>
            <button type="button" onClick={() => downloadXlsx("conciliacao-bancaria", "Movimentações", exportRows)} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"><Download className="w-3 h-3" /> XLSX</button>
            <button type="button" onClick={() => downloadPdf("conciliacao-bancaria.pdf", "Relatório de conciliação bancária", `Gerado em ${new Date().toLocaleString("pt-BR")}`, exportRows)} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"><Download className="w-3 h-3" /> PDF</button>
          </div>

          <div className="p-3 rounded-xl border grid grid-cols-1 md:grid-cols-4 gap-2" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
            <select className="cf-input px-2 py-1.5 text-xs" value={matchMovement} onChange={(e) => setMatchMovement(e.target.value)}>
              <option value="">Movimentação de crédito…</option>
              {pendingMovements.map((m) => (
                <option key={m.id} value={m.id}>{formatDateBR(m.movement_date)} · {formatCurrencyBRL(m.amount_cents)} · {m.description.slice(0, 40)}</option>
              ))}
            </select>
            <select className="cf-input px-2 py-1.5 text-xs" value={matchCharge} onChange={(e) => setMatchCharge(e.target.value)}>
              <option value="">Cobrança em aberto…</option>
              {charges.map((c) => (
                <option key={c.id} value={c.id}>{c.charge_code} · {c.title.slice(0, 30)} · {formatCurrencyBRL(c.amount_cents)}</option>
              ))}
            </select>
            <input className="cf-input px-2 py-1.5 text-xs" placeholder="Justificativa (mín. 10 caracteres)" value={matchJustification} onChange={(e) => setMatchJustification(e.target.value)} />
            <button type="button" disabled={busy} onClick={() => void manualMatch()} className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
              <Link2 className="w-3.5 h-3.5" /> Conciliar manualmente
            </button>
          </div>

          {movements.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma movimentação importada para os filtros selecionados.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2">Data</th>
                    <th className="py-2">Conta</th>
                    <th className="py-2">Descrição</th>
                    <th className="py-2">Natureza</th>
                    <th className="py-2 text-right">Valor</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Correspondência</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {movements.slice(0, 120).map((m) => (
                    <tr key={m.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 whitespace-nowrap">{formatDateBR(m.movement_date)}</td>
                      <td className="py-2">{m.cf_bank_accounts?.name ?? "—"}</td>
                      <td className="py-2 max-w-[260px] truncate" title={m.description}>{m.description}</td>
                      <td className="py-2">{KIND_LABEL[m.kind] ?? m.kind}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: m.direction === "credit" ? "var(--good)" : "var(--bad)" }}>
                        {m.direction === "credit" ? "+" : "−"}{formatCurrencyBRL(m.amount_cents)}
                      </td>
                      <td className="py-2" style={{ color: statusColor(m.status) }}>{STATUS_LABEL[m.status] ?? m.status}</td>
                      <td className="py-2 max-w-[220px] truncate" title={m.match_reason}>
                        {m.match_reason || "—"}{m.match_confidence > 0 ? ` (${m.match_confidence}%)` : ""}
                      </td>
                      <td className="py-2 text-right">
                        {m.matched_charge_id ? (
                          <button type="button" disabled={busy} onClick={() => void unmatch(m.id)} className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1">
                            <Unlink className="w-3 h-3" /> Desvincular
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {overview.statements.length > 0 ? (
            <div>
              <p className="text-xs font-semibold mb-1.5">Últimos lotes importados</p>
              <ul className="space-y-1 text-[11px]" style={{ color: "var(--ink-2)" }}>
                {overview.statements.slice(0, 8).map((s) => (
                  <li key={s.id} className="flex flex-wrap justify-between gap-2">
                    <span>{s.source.toUpperCase()} · {s.file_name || "extrato"} · {s.imported_rows}/{s.total_rows} importadas · {s.duplicate_rows} duplicadas · {s.error_rows} erros</span>
                    <span style={{ color: "var(--ink-3)" }}>{new Date(s.created_at).toLocaleString("pt-BR")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};
