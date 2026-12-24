import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  FileText,
  HandCoins,
  LifeBuoy,
  RefreshCw,
  Send,
  Wallet,
} from "lucide-react";
import {
  fetchPortal,
  requestPortalSupport,
  type PortalData,
  type PortalRequest,
} from "@/services/collection";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "@/utils/validators";
import {
  PortalInvoiceDetail,
  chargeIsOverdue,
  chargeOpenCents,
  chargeStatusLabel,
} from "@/components/portal/PortalInvoiceDetail";

const PERIODICITY_LABEL: Record<string, string> = {
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

const KIND_LABEL: Record<string, string> = {
  discount: "Desconto",
  installment: "Parcelamento",
  due_date_change: "Alteração de vencimento",
  agreement: "Proposta de acordo",
};

const REQUEST_STATUS_LABEL: Record<string, string> = {
  received: "Recebida",
  in_review: "Em análise",
  needs_info: "Aguarda informação",
  approved: "Aprovada",
  rejected: "Recusada",
  cancelled: "Cancelada",
};

type TabKey = "home" | "invoices" | "requests" | "contracts" | "history" | "support";
type InvoiceFilter = "all" | "open" | "pending" | "overdue" | "paid" | "cancelled";

const INVOICE_FILTERS: Array<{ key: InvoiceFilter; label: string }> = [
  { key: "all", label: "Todas" },
  { key: "open", label: "Em aberto" },
  { key: "pending", label: "Pendentes" },
  { key: "overdue", label: "Vencidas" },
  { key: "paid", label: "Pagas" },
  { key: "cancelled", label: "Canceladas" },
];

function requestStatusColor(status: string): string {
  if (status === "approved") return "var(--good)";
  if (status === "rejected") return "var(--bad)";
  if (status === "needs_info") return "var(--warn)";
  return "var(--info)";
}

function PortalPage() {
  const { token } = Route.useParams();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("home");
  const [filter, setFilter] = useState<InvoiceFilter>("all");
  const [selectedCharge, setSelectedCharge] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportSending, setSupportSending] = useState(false);
  const [supportProtocol, setSupportProtocol] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPortal(token);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível abrir o portal.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetchPortal(token);
      setData(res);
    } catch {
      // mantém os dados atuais em caso de falha temporária
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const charges = useMemo(() => (data?.charges ?? []) as Array<Record<string, unknown>>, [data]);
  const requests = useMemo(() => (data?.requests ?? []) as PortalRequest[], [data]);
  const notifications = data?.notifications ?? [];
  const payments = useMemo(() => (data?.payments ?? []) as Array<Record<string, unknown>>, [data]);

  const openCharges = charges.filter((c) => String(c["status"]) === "pending" && !chargeIsOverdue(c, todayIso));
  const overdueCharges = charges.filter((c) => chargeIsOverdue(c, todayIso));
  const paidCharges = charges.filter((c) => String(c["status"]) === "paid");
  const cancelledCharges = charges.filter((c) => ["cancelled", "refunded"].includes(String(c["status"])));
  const totalOpen = [...openCharges, ...overdueCharges].reduce((acc, c) => acc + chargeOpenCents(c), 0);
  const totalPaid = paidCharges.reduce((acc, c) => acc + Number(c["paid_amount_cents"] ?? c["amount_cents"] ?? 0), 0);
  const pendingRequests = requests.filter((r) => ["received", "in_review", "needs_info"].includes(r.status));
  const approvedRequests = requests.filter((r) => r.status === "approved");
  const upcoming = [...openCharges]
    .sort((a, b) => String(a["due_date"]).localeCompare(String(b["due_date"])))
    .slice(0, 4);

  const filteredCharges = useMemo(() => {
    switch (filter) {
      case "open":
        return [...openCharges, ...overdueCharges];
      case "pending":
        return openCharges;
      case "overdue":
        return overdueCharges;
      case "paid":
        return paidCharges;
      case "cancelled":
        return cancelledCharges;
      default:
        return charges;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, charges, todayIso]);

  async function handleSupport(e: React.FormEvent) {
    e.preventDefault();
    if (supportSubject.trim().length < 3 || supportMessage.trim().length < 10) {
      setFeedback("Informe um assunto e descreva sua solicitação.");
      return;
    }
    setSupportSending(true);
    setFeedback(null);
    try {
      const res = await requestPortalSupport(token, supportSubject.trim(), supportMessage.trim());
      setSupportProtocol(res.protocol);
      setSupportSubject("");
      setSupportMessage("");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Falha ao solicitar atendimento.");
    } finally {
      setSupportSending(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: "var(--bg)" }}>
        <p style={{ color: "var(--ink-2)" }}>Carregando seu portal...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4" style={{ backgroundColor: "var(--bg)" }}>
        <div className="cf-card p-8 max-w-md text-center space-y-3">
          <AlertCircle className="w-10 h-10 mx-auto" style={{ color: "var(--bad)" }} />
          <h1 className="font-display text-xl font-bold">Link indisponível</h1>
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            {error ?? "Este link do portal é inválido, expirou ou foi revogado."}
          </p>
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Solicite um novo link à empresa {data?.workspace?.name ?? "responsável"} pelo WhatsApp ou e-mail.
          </p>
        </div>
      </div>
    );
  }

  const branding = data.branding ?? null;
  const brandName = branding?.commercial_name || data.workspace.name;
  const brandAccent = branding?.accent_color || "";
  const brandPrimary = branding?.primary_color || "";

  const portalFeatures = data.features ?? {
    charges: true,
    contracts: true,
    receipts: true,
    payments: true,
    support: true,
  };
  const showCharges = portalFeatures.charges !== false;
  const showPayments = portalFeatures.payments !== false;
  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: "home", label: "Início" },
    ...(showCharges
      ? [{ key: "invoices" as TabKey, label: "Minhas faturas", count: charges.length }]
      : []),
    ...(portalFeatures.support
      ? [{ key: "requests" as TabKey, label: "Solicitações", count: pendingRequests.length }]
      : []),
    ...(portalFeatures.contracts
      ? [{ key: "contracts" as TabKey, label: "Contratos", count: data.contracts.length }]
      : []),
    ...(showPayments
      ? [{ key: "history" as TabKey, label: "Pagamentos", count: data.payments.length }]
      : []),
    ...(portalFeatures.support ? [{ key: "support" as TabKey, label: "Atendimento" }] : []),
  ];

  const renderChargeCard = (ch: Record<string, unknown>) => {
    const id = String(ch["id"]);
    const status = String(ch["status"]);
    const overdue = chargeIsOverdue(ch, todayIso);
    const amount = Number(ch["amount_cents"] ?? 0);
    const paidAmount = Number(ch["paid_amount_cents"] ?? 0);
    const remaining = chargeOpenCents(ch);
    const isOpen = status === "pending" || status === "overdue";
    const chRequests = requests.filter((r) => r.charge_id === id);
    const openRequest = chRequests.find((r) => ["received", "in_review", "needs_info"].includes(r.status));
    const approved = chRequests.find((r) => r.status === "approved");

    return (
      <article key={id} className="cf-card p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold truncate">{String(ch["title"] ?? "Cobrança")}</p>
            <p className="text-xs" style={{ color: "var(--ink-2)" }}>
              {String(ch["description"] || "Sem descrição complementar.")}
            </p>
            <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
              Empresa: {brandName} · #{String(ch["charge_code"] ?? "")} · vence{" "}
              {formatDateBR(String(ch["due_date"] ?? ""))}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="font-mono-num font-bold">{formatCurrencyBRL(remaining > 0 ? remaining : amount)}</p>
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full inline-block mt-1"
              style={{
                color:
                  status === "paid"
                    ? "var(--good)"
                    : overdue
                      ? "var(--bad)"
                      : status === "cancelled"
                        ? "var(--ink-3)"
                        : "var(--warn)",
                backgroundColor: "var(--card-3)",
              }}
            >
              {chargeStatusLabel(ch, todayIso)}
            </span>
          </div>
        </div>

        {paidAmount > 0 && paidAmount < amount && (
          <p className="text-xs" style={{ color: "var(--ink-2)" }}>
            Pagamento parcial registrado: {formatCurrencyBRL(paidAmount)} · restante {formatCurrencyBRL(remaining)}
          </p>
        )}

        {openRequest ? (
          <p className="text-[11px] font-semibold" style={{ color: "var(--info)" }}>
            Solicitação de {KIND_LABEL[openRequest.kind]?.toLowerCase() ?? openRequest.kind}:{" "}
            {REQUEST_STATUS_LABEL[openRequest.status]}
          </p>
        ) : null}
        {approved ? (
          <p className="text-[11px] font-semibold" style={{ color: "var(--good)" }}>
            Condição aprovada: {formatCurrencyBRL(approved.decided_final_cents)}
            {approved.decided_installments > 1 ? ` em ${approved.decided_installments}x` : ""}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCharge(ch)}
            className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <Wallet className="w-3.5 h-3.5" />
            {isOpen ? "Abrir fatura e pagar" : "Ver detalhes"}
          </button>
          {isOpen && String(ch["pix_ticket_url"] ?? "") ? (
            <a
              href={String(ch["pix_ticket_url"])}
              target="_blank"
              rel="noreferrer"
              className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              Link de pagamento
            </a>
          ) : null}
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}>
      <header className="border-b" style={{ borderColor: "var(--line)", backgroundColor: "var(--card)" }}>
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {branding?.logo_url ? (
              <img src={branding.logo_url} alt={brandName} className="h-10 w-10 rounded-lg object-contain" />
            ) : null}
            <div>
              <p className="cf-eyebrow">{branding?.portal_title || "Portal do cliente"}</p>
              <h1 className="font-display text-xl font-bold" style={brandPrimary ? { color: brandPrimary } : undefined}>
                {brandName}
              </h1>
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Olá, {data.client.name}
                {data.client.company_name ? ` · ${data.client.company_name}` : ""}
              </p>
            </div>
          </div>
          <div className="text-right text-xs" style={{ color: "var(--ink-2)" }}>
            <p>Total em aberto</p>
            <p className="font-display text-xl font-bold font-mono-num" style={{ color: "var(--ink)" }}>
              {formatCurrencyBRL(totalOpen)}
            </p>
            <button
              type="button"
              onClick={() => void load()}
              className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 mt-1"
            >
              <RefreshCw className="w-3 h-3" />
              Atualizar
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        {branding?.portal_welcome ? (
          <p
            className="rounded-lg p-3 text-sm"
            style={{
              backgroundColor: "var(--card-2)",
              color: "var(--ink-2)",
              borderLeft: `3px solid ${brandAccent || "var(--accent)"}`,
            }}
          >
            {branding.portal_welcome}
          </p>
        ) : null}
        {feedback && (
          <div
            className="rounded-lg p-3 text-sm flex items-start gap-2"
            style={{ backgroundColor: "var(--card-3)", color: "var(--ink)" }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--accent)" }} />
            <span>{feedback}</span>
          </div>
        )}

        <nav className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`${tab === t.key ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
            >
              {t.label}
              {t.count !== undefined ? ` (${t.count})` : ""}
            </button>
          ))}
        </nav>

        {tab === "home" && (
          <div className="space-y-5">
            <section className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="cf-card p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                  Total em aberto
                </p>
                <p className="font-display text-xl font-bold font-mono-num">{formatCurrencyBRL(totalOpen)}</p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  {openCharges.length + overdueCharges.length} fatura(s) em aberto
                </p>
              </div>
              <div className="cf-card p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                  Faturas vencidas
                </p>
                <p className="font-display text-xl font-bold font-mono-num" style={{ color: overdueCharges.length ? "var(--bad)" : "var(--ink)" }}>
                  {overdueCharges.length}
                </p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  {formatCurrencyBRL(overdueCharges.reduce((s, c) => s + chargeOpenCents(c), 0))} em atraso
                </p>
              </div>
              <div className="cf-card p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                  Próximos vencimentos
                </p>
                <p className="font-display text-xl font-bold font-mono-num">{upcoming.length}</p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  {upcoming[0] ? `Próximo em ${formatDateBR(String(upcoming[0]["due_date"] ?? ""))}` : "Nada a vencer"}
                </p>
              </div>
              <div className="cf-card p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                  Pagamentos realizados
                </p>
                <p className="font-display text-xl font-bold font-mono-num" style={{ color: "var(--good)" }}>
                  {formatCurrencyBRL(totalPaid)}
                </p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  {paidCharges.length} fatura(s) paga(s)
                </p>
              </div>
              <div className="cf-card p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                  Acordos pendentes
                </p>
                <p className="font-display text-xl font-bold font-mono-num" style={{ color: pendingRequests.length ? "var(--warn)" : "var(--ink)" }}>
                  {pendingRequests.length}
                </p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  {approvedRequests.length} aprovado(s) no histórico
                </p>
              </div>
              <div className="cf-card p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                  Solicitações em análise
                </p>
                <p className="font-display text-xl font-bold font-mono-num" style={{ color: pendingRequests.length ? "var(--info)" : "var(--ink)" }}>
                  {pendingRequests.filter((r) => r.status !== "needs_info").length}
                </p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  {pendingRequests.filter((r) => r.status === "needs_info").length} aguardando sua informação
                </p>
              </div>
            </section>

            {notifications.length > 0 && (
              <section className="cf-card p-4 space-y-2">
                <h2 className="font-display font-bold text-base flex items-center gap-1.5">
                  <Bell className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  Avisos recentes
                </h2>
                <ul className="space-y-1.5">
                  {notifications.slice(0, 4).map((n) => (
                    <li key={n.id} className="text-xs rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
                      <p>{n.message}</p>
                      <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-3)" }}>
                        {formatDateTimeBR(n.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {showCharges && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-base">Próximos vencimentos</h2>
                <button
                  type="button"
                  onClick={() => {
                    setFilter("open");
                    setTab("invoices");
                  }}
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                >
                  Ver todas as faturas
                </button>
              </div>
              {upcoming.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                  Nenhuma fatura em aberto no momento.
                </p>
              ) : (
                upcoming.map(renderChargeCard)
              )}
            </section>
            )}

            {showCharges && overdueCharges.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display font-bold text-base" style={{ color: "var(--bad)" }}>
                  Faturas vencidas
                </h2>
                {overdueCharges.slice(0, 3).map(renderChargeCard)}
              </section>
            )}
          </div>
        )}

        {tab === "invoices" && showCharges && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {INVOICE_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  className={`${filter === f.key ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <section className="space-y-3">
              {filteredCharges.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                  Nenhuma fatura nesta situação.
                </p>
              ) : (
                filteredCharges.map(renderChargeCard)
              )}
            </section>
          </div>
        )}

        {tab === "requests" && (
          <section className="space-y-3">
            {requests.length === 0 ? (
              <div className="cf-card p-6 text-center space-y-1">
                <HandCoins className="w-6 h-6 mx-auto" style={{ color: "var(--ink-3)" }} />
                <p className="text-sm font-semibold">Nenhuma solicitação registrada</p>
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Abra uma fatura em aberto e use "Solicitar desconto", "Parcelar", "Alterar vencimento" ou
                  "Proposta de acordo".
                </p>
              </div>
            ) : (
              requests.map((r) => {
                const ch = charges.find((c) => String(c["id"]) === r.charge_id);
                return (
                  <article key={r.id} className="cf-card p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">
                          {KIND_LABEL[r.kind] ?? r.kind}
                          {ch ? ` · fatura #${String(ch["charge_code"] ?? "")}` : ""}
                        </p>
                        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                          Aberta em {formatDateBR(r.created_at.slice(0, 10))}
                          {r.decided_at ? ` · decidida em ${formatDateBR(r.decided_at.slice(0, 10))}` : ""}
                        </p>
                      </div>
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: "var(--card-3)", color: requestStatusColor(r.status) }}
                      >
                        {REQUEST_STATUS_LABEL[r.status] ?? r.status}
                      </span>
                    </div>
                    <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                      Valor original {formatCurrencyBRL(r.original_amount_cents)} · em aberto{" "}
                      {formatCurrencyBRL(r.open_amount_cents)}
                      {r.requested_discount_cents > 0
                        ? ` · desconto pedido ${formatCurrencyBRL(r.requested_discount_cents)}`
                        : ""}
                      {r.requested_installments > 1 ? ` · ${r.requested_installments}x` : ""}
                      {r.requested_due_date ? ` · novo vencimento ${formatDateBR(r.requested_due_date)}` : ""}
                    </p>
                    <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                      Justificativa: {r.justification}
                    </p>
                    {r.status === "needs_info" && r.info_request ? (
                      <p className="text-xs rounded-lg p-2.5" style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}>
                        A empresa pediu uma informação: {r.info_request}
                      </p>
                    ) : null}
                    {r.status === "approved" ? (
                      <p className="text-xs rounded-lg p-2.5" style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}>
                        Aprovada: valor final {formatCurrencyBRL(r.decided_final_cents)}
                        {r.decided_discount_cents > 0
                          ? ` (desconto ${formatCurrencyBRL(r.decided_discount_cents)})`
                          : ""}
                        {r.decided_installments > 1
                          ? ` em ${r.decided_installments}x, 1ª parcela em ${formatDateBR(String(r.decided_first_due_date ?? ""))}`
                          : `, vencimento em ${formatDateBR(String(r.decided_first_due_date ?? ""))}`}
                        {r.decision_reason ? ` · ${r.decision_reason}` : ""}
                      </p>
                    ) : null}
                    {r.status === "rejected" ? (
                      <p className="text-xs rounded-lg p-2.5" style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}>
                        Recusada: {r.decision_reason || "sem motivo informado"}
                      </p>
                    ) : null}
                    {ch ? (
                      <button
                        type="button"
                        onClick={() => setSelectedCharge(ch)}
                        className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Abrir fatura
                      </button>
                    ) : null}
                  </article>
                );
              })
            )}
          </section>
        )}

        {tab === "contracts" && (
          <section className="space-y-3">
            {data.contracts.length === 0 && (
              <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                Nenhum contrato ativo cadastrado.
              </p>
            )}
            {data.contracts.map((c) => (
              <article key={String(c["id"])} className="cf-card p-4 flex flex-wrap justify-between gap-3">
                <div>
                  <p className="font-semibold">{String(c["name"])}</p>
                  <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                    {String(c["description"] || "Contrato de prestação de serviços")}
                  </p>
                  <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
                    {PERIODICITY_LABEL[String(c["periodicity"])] ?? String(c["periodicity"])} · vencimento dia{" "}
                    {String(c["due_day"])} · início {formatDateBR(String(c["start_date"]))}
                    {c["next_billing_date"] ? ` · próxima cobrança ${formatDateBR(String(c["next_billing_date"]))}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono-num font-bold">{formatCurrencyBRL(Number(c["amount_cents"] ?? 0))}</p>
                  <span className="text-[11px] font-semibold" style={{ color: "var(--good)" }}>
                    {String(c["status"]) === "active" ? "Ativo" : String(c["status"])}
                  </span>
                </div>
              </article>
            ))}
          </section>
        )}

        {tab === "history" && showPayments && (
          <section className="cf-card p-4 overflow-x-auto">
            {data.payments.length === 0 ? (
              <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                Nenhum pagamento registrado.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs" style={{ color: "var(--ink-3)" }}>
                    <th className="pb-2 pr-3">Data</th>
                    <th className="pb-2 pr-3">Valor</th>
                    <th className="pb-2 pr-3">Forma</th>
                    <th className="pb-2 pr-3">Situação</th>
                    <th className="pb-2">Comprovante</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((p) => (
                    <tr key={String(p["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3 font-mono-num text-xs">{formatDateBR(String(p["paid_at"] ?? ""))}</td>
                      <td className="py-2 pr-3 font-mono-num font-semibold">
                        {formatCurrencyBRL(Number(p["amount_cents"] ?? 0))}
                      </td>
                      <td className="py-2 pr-3 text-xs uppercase">{String(p["method"])}</td>
                      <td className="py-2 pr-3 text-xs">
                        {String(p["status"]) === "confirmed"
                          ? "Confirmado"
                          : String(p["status"]) === "pending_review"
                            ? "Aguardando conferência"
                            : "Recusado"}
                      </td>
                      <td className="py-2 text-xs">
                        {p["receipt_signed_url"] ? (
                          <a
                            href={String(p["receipt_signed_url"])}
                            target="_blank"
                            rel="noreferrer"
                            className="underline inline-flex items-center gap-1"
                          >
                            <FileText className="w-3 h-3" />
                            Abrir
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {tab === "support" && (
          <section className="cf-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-5 h-5" style={{ color: "var(--accent)" }} />
              <h2 className="font-display font-bold text-lg">Solicitar atendimento</h2>
            </div>
            {supportProtocol && (
              <div className="rounded-lg p-3 text-sm" style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}>
                Solicitação registrada! Protocolo <strong className="font-mono-num">{supportProtocol}</strong>.
              </div>
            )}
            <form onSubmit={handleSupport} className="space-y-3">
              <label className="block text-sm space-y-1">
                <span>Assunto</span>
                <input
                  value={supportSubject}
                  onChange={(e) => setSupportSubject(e.target.value)}
                  className="cf-input w-full px-3 py-2"
                  placeholder="Ex.: Dúvida sobre cobrança de setembro"
                  maxLength={140}
                />
              </label>
              <label className="block text-sm space-y-1">
                <span>Descrição</span>
                <textarea
                  value={supportMessage}
                  onChange={(e) => setSupportMessage(e.target.value)}
                  className="cf-input w-full px-3 py-2 min-h-[110px]"
                  placeholder="Descreva o que você precisa..."
                  maxLength={3000}
                />
              </label>
              <button
                type="submit"
                disabled={supportSending}
                className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5"
              >
                <Send className="w-4 h-4" />
                {supportSending ? "Enviando..." : "Enviar solicitação"}
              </button>
            </form>
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Contato direto: {data.workspace.phone || "—"} · {data.workspace.email || "—"}
            </p>
          </section>
        )}
      </main>

      {selectedCharge && (
        <PortalInvoiceDetail
          token={token}
          charge={selectedCharge}
          companyName={brandName}
          payments={payments}
          requests={requests}
          settings={data.settings ?? null}
          todayIso={todayIso}
          onClose={() => setSelectedCharge(null)}
          onRefresh={refresh}
          onFeedback={(message) => setFeedback(message)}
        />
      )}

      {branding?.document_footer ? (
        <footer className="max-w-5xl mx-auto px-4 pb-8 text-center text-[11px]" style={{ color: "var(--ink-3)" }}>
          {branding.document_footer}
        </footer>
      ) : null}
    </div>
  );
}

export const Route = createFileRoute("/portal/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Portal do Cliente | Connect Finance" },
      { name: "description", content: "Consulte faturas, pague com Pix, solicite descontos e acompanhe acordos." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PortalPage,
});
