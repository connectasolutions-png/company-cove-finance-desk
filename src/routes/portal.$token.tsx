import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  LifeBuoy,
  QrCode,
  RefreshCw,
  Send,
  Upload,
  Wallet,
} from "lucide-react";
import {
  fetchPortal,
  requestPortalSupport,
  uploadPortalReceipt,
  type PortalData,
} from "@/services/collection";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "@/utils/validators";

const PERIODICITY_LABEL: Record<string, string> = {
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

function PortalPage() {
  const { token } = Route.useParams();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"open" | "paid" | "overdue" | "contracts" | "history" | "support">("open");
  const [selectedCharge, setSelectedCharge] = useState<Record<string, unknown> | null>(null);
  const [copied, setCopied] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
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

  useEffect(() => {
    void load();
  }, [load]);

  const charges = useMemo(() => (data?.charges ?? []) as Array<Record<string, unknown>>, [data]);
  const todayIso = new Date().toISOString().slice(0, 10);

  const isOverdue = (ch: Record<string, unknown>) =>
    String(ch["status"]) === "overdue" ||
    (String(ch["status"]) === "pending" && String(ch["due_date"] ?? "").slice(0, 10) < todayIso);

  const openCharges = charges.filter(
    (c) => String(c["status"]) === "pending" && !isOverdue(c),
  );
  const overdueCharges = charges.filter((c) => isOverdue(c));
  const paidCharges = charges.filter((c) => String(c["status"]) === "paid");

  const totalOpen = [...openCharges, ...overdueCharges].reduce(
    (acc, c) => acc + Number(c["amount_cents"] ?? 0) - Number(c["paid_amount_cents"] ?? 0),
    0,
  );

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback("Não foi possível copiar automaticamente. Selecione o código manualmente.");
    }
  }

  async function handleUpload(chargeId: string, file: File | null) {
    if (!file) return;
    setUploadingId(chargeId);
    setFeedback(null);
    try {
      const res = await uploadPortalReceipt(token, chargeId, file);
      setFeedback(res.message);
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Falha ao enviar comprovante.");
    } finally {
      setUploadingId(null);
    }
  }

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

  const tabs: Array<{ key: typeof tab; label: string; count?: number }> = [
    { key: "open", label: "Em aberto", count: openCharges.length },
    { key: "overdue", label: "Vencidas", count: overdueCharges.length },
    { key: "paid", label: "Pagas", count: paidCharges.length },
    { key: "contracts", label: "Contratos", count: data.contracts.length },
    { key: "history", label: "Histórico", count: data.payments.length },
    { key: "support", label: "Atendimento" },
  ];

  const renderChargeCard = (ch: Record<string, unknown>) => {
    const id = String(ch["id"]);
    const status = String(ch["status"]);
    const overdue = isOverdue(ch);
    const amount = Number(ch["amount_cents"] ?? 0);
    const paidAmount = Number(ch["paid_amount_cents"] ?? 0);
    const remaining = Math.max(0, amount - paidAmount);
    const pixCode = String(ch["pix_qr_code"] ?? "");
    const pixBase64 = String(ch["pix_qr_code_base64"] ?? "");
    const ticketUrl = String(ch["pix_ticket_url"] ?? "");
    const receiptUrl = String(ch["receipt_signed_url"] ?? "");
    const isOpen = status === "pending" || overdue;
    return (
      <article key={id} className="cf-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold truncate">{String(ch["title"] ?? "Cobrança")}</p>
            <p className="text-xs font-mono-num" style={{ color: "var(--ink-3)" }}>
              #{String(ch["charge_code"] ?? "")} · vence {formatDateBR(String(ch["due_date"] ?? ""))}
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
              {status === "paid" ? "Pago" : overdue ? "Vencido" : status === "cancelled" ? "Cancelado" : "Em aberto"}
            </span>
          </div>
        </div>

        {paidAmount > 0 && paidAmount < amount && (
          <p className="text-xs" style={{ color: "var(--ink-2)" }}>
            Pagamento parcial registrado: {formatCurrencyBRL(paidAmount)} · restante{" "}
            {formatCurrencyBRL(remaining)}
          </p>
        )}

        {isOpen && (
          <div className="flex flex-wrap gap-2">
            {pixCode && (
              <button
                type="button"
                onClick={() => setSelectedCharge(ch)}
                className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
              >
                <QrCode className="w-3.5 h-3.5" />
                Ver QR Code Pix
              </button>
            )}
            {ticketUrl && (
              <a
                href={ticketUrl}
                target="_blank"
                rel="noreferrer"
                className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
              >
                <Wallet className="w-3.5 h-3.5" />
                Link de pagamento
              </a>
            )}
            <label className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploadingId === id ? "Enviando..." : "Enviar comprovante"}
              <input
                type="file"
                className="hidden"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => void handleUpload(id, e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        )}

        {status === "paid" && receiptUrl && (
          <a
            href={receiptUrl}
            target="_blank"
            rel="noreferrer"
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Baixar recibo
          </a>
        )}
      </article>
    );
  };

  const branding = data.branding ?? null;
  const brandName = branding?.commercial_name || data.workspace.name;
  const brandAccent = branding?.accent_color || "";
  const brandPrimary = branding?.primary_color || "";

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

        {tab === "open" && (
          <section className="space-y-3">
            {openCharges.length === 0 && (
              <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                Nenhuma cobrança em aberto no momento.
              </p>
            )}
            {openCharges.map(renderChargeCard)}
          </section>
        )}

        {tab === "overdue" && (
          <section className="space-y-3">
            {overdueCharges.length === 0 && (
              <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                Você não possui cobranças vencidas.
              </p>
            )}
            {overdueCharges.map(renderChargeCard)}
          </section>
        )}

        {tab === "paid" && (
          <section className="space-y-3">
            {paidCharges.length === 0 && (
              <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                Nenhum pagamento registrado ainda.
              </p>
            )}
            {paidCharges.map(renderChargeCard)}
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

        {tab === "history" && (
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0,0,0,0.55)" }}
          onClick={() => setSelectedCharge(null)}
        >
          <div
            className="cf-card p-5 max-w-md w-full space-y-3 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display font-bold text-lg">{String(selectedCharge["title"])}</p>
                <p className="text-xs font-mono-num" style={{ color: "var(--ink-3)" }}>
                  #{String(selectedCharge["charge_code"])} · {formatCurrencyBRL(Number(selectedCharge["amount_cents"] ?? 0))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCharge(null)}
                className="cf-btn-secondary px-2.5 py-1 text-xs"
              >
                Fechar
              </button>
            </div>
            {String(selectedCharge["pix_qr_code_base64"] ?? "") && (
              <img
                src={`data:image/png;base64,${String(selectedCharge["pix_qr_code_base64"])}`}
                alt="QR Code Pix"
                className="w-56 h-56 mx-auto rounded-lg bg-white p-2"
              />
            )}
            {String(selectedCharge["pix_qr_code"] ?? "") && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                  Pix copia e cola
                </p>
                <textarea
                  readOnly
                  value={String(selectedCharge["pix_qr_code"])}
                  className="cf-input w-full px-3 py-2 text-xs font-mono-num min-h-[80px]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(String(selectedCharge["pix_qr_code"]))}
                  className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? "Copiado!" : "Copiar código Pix"}
                </button>
              </div>
            )}
            {selectedCharge["pix_expires_at"] && (
              <p className="text-xs flex items-center gap-1" style={{ color: "var(--ink-3)" }}>
                <Clock className="w-3 h-3" />
                Expira em {formatDateTimeBR(String(selectedCharge["pix_expires_at"]))}
              </p>
            )}
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              A visualização do QR Code não confirma o pagamento. A confirmação ocorre após a
              identificação do pagamento pelo Mercado Pago ou conferência do comprovante pela empresa.
            </p>
          </div>
        </div>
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
      { name: "description", content: "Consulte cobranças, contratos e envie comprovantes." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PortalPage,
});
