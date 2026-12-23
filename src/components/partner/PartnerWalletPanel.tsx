import React, { useState } from "react";
import { ArrowDownToLine, BadgeCheck, Clock, RotateCcw, TrendingUp, Wallet } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { partnerApi, type PartnerOverview } from "@/services/partner";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dateBR(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR");
}

const COMMISSION_STATUS: Record<string, string> = {
  pending: "Pendente",
  approved: "Liberada",
  paid: "Paga",
  cancelled: "Cancelada",
  reversed: "Estornada",
};

const REQUEST_STATUS: Record<string, string> = {
  requested: "Em análise",
  approved: "Aprovada",
  rejected: "Rejeitada",
  paid: "Paga",
  cancelled: "Cancelada",
};

const SOURCE_LABEL: Record<string, string> = {
  link: "Link de indicação",
  offer: "Oferta de revenda",
  invite: "Convite de empresa",
  manual: "Vínculo manual",
};

export const PartnerWalletPanel: React.FC<{
  data: PartnerOverview;
  onChanged: () => Promise<void> | void;
}> = ({ data, onChanged }) => {
  const { notify } = useApp();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("pix");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const summary = data.wallet_summary ?? {
    attributions: 0,
    converted: 0,
    conversion_rate: 0,
    pending_cents: 0,
    approved_cents: 0,
    available_cents: 0,
    paid_cents: 0,
    reversed_cents: 0,
  };
  const commissions = data.commissions ?? [];
  const requests = data.payout_requests ?? [];
  const payouts = data.payouts ?? [];
  const attributions = data.attributions ?? [];
  const pendingRequestsCents = requests
    .filter((r) => r.status === "requested" || r.status === "approved")
    .reduce((acc, r) => acc + Number(r.amount_cents ?? 0), 0);
  const requestableCents = Math.max(0, summary.available_cents - pendingRequestsCents);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
      await onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível concluir a ação.", "bad");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Comissões pendentes" value={money(summary.pending_cents)} hint="Aguardando aprovação" tone="warn" />
        <StatCard label="Comissões liberadas" value={money(summary.approved_cents)} hint="Aprovadas pela plataforma" tone="info" />
        <StatCard label="Disponível para repasse" value={money(requestableCents)} hint="Liberadas e fora da janela de liquidação" />
        <StatCard label="Já repassado" value={money(summary.paid_cents)} hint="Repasses confirmados" />
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <StatCard label="Atribuições registradas" value={String(summary.attributions)} hint="Cliques e vendas rastreadas" />
        <StatCard label="Vendas confirmadas" value={String(summary.converted)} hint="Pagamentos aprovados" tone="info" />
        <StatCard label="Taxa de conversão" value={`${summary.conversion_rate.toFixed(1)}%`} hint="Vendas ÷ atribuições" tone="info" />
      </div>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <ArrowDownToLine className="w-4 h-4" /> Solicitar repasse
        </p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          A solicitação é apenas um registro administrativo. O repasse só é marcado como pago depois da
          conferência e da confirmação do administrador global — nenhuma transferência é feita pelo sistema.
        </p>
        {!data.can_manage ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Somente o proprietário ou gestor do parceiro pode solicitar repasse.
          </p>
        ) : (
          <div className="grid sm:grid-cols-4 gap-2">
            <input
              className="cf-input"
              placeholder={`Valor (máx. ${money(requestableCents)})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <select className="cf-input" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="pix">PIX</option>
              <option value="transferencia">Transferência</option>
              <option value="credito">Crédito</option>
              <option value="manual">Manual</option>
            </select>
            <input
              className="cf-input"
              placeholder="Observação (opcional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button
              type="button"
              className="cf-btn-primary px-4 py-2 text-sm"
              disabled={busy === "request" || requestableCents <= 0}
              onClick={() =>
                run("request", async () => {
                  const cents = Math.round(Number(amount.replace(",", ".")) * 100);
                  if (!Number.isFinite(cents) || cents <= 0) {
                    notify("Informe um valor válido para o repasse.", "bad");
                    return;
                  }
                  await partnerApi.requestPayout({ amount_cents: cents, method, note });
                  setAmount("");
                  setNote("");
                  notify("Solicitação de repasse registrada para análise.", "good");
                })
              }
            >
              Solicitar
            </button>
          </div>
        )}
        {requests.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma solicitação de repasse registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Método</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Referência</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{dateBR(r.created_at)}</td>
                    <td className="py-2 pr-3 font-mono-num">{money(r.amount_cents)}</td>
                    <td className="py-2 pr-3">{r.method}</td>
                    <td className="py-2 pr-3">{REQUEST_STATUS[r.status] ?? r.status}</td>
                    <td className="py-2 pr-3 text-xs" style={{ color: "var(--ink-2)" }}>
                      {r.external_reference || r.review_note || "—"}
                    </td>
                    <td className="py-2">
                      {r.status === "requested" && data.can_manage ? (
                        <button
                          type="button"
                          className="cf-btn-secondary px-2 py-1 text-xs"
                          disabled={busy === `cancel-${r.id}`}
                          onClick={() =>
                            run(`cancel-${r.id}`, async () => {
                              await partnerApi.cancelPayoutRequest(r.id);
                              notify("Solicitação cancelada.", "good");
                            })
                          }
                        >
                          Cancelar
                        </button>
                      ) : (
                        <span style={{ color: "var(--ink-3)" }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <Wallet className="w-4 h-4" /> Comissões
        </p>
        {commissions.length === 0 ? (
          <EmptyState
            title="Nenhuma comissão registrada"
            hint="As comissões são geradas automaticamente quando um pagamento vinculado ao parceiro é aprovado."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Origem</th>
                  <th className="py-2 pr-3">Base</th>
                  <th className="py-2 pr-3">%</th>
                  <th className="py-2 pr-3">Comissão</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Regra</th>
                </tr>
              </thead>
              <tbody>
                {commissions.map((c) => (
                  <tr key={c.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{dateBR(c.created_at)}</td>
                    <td className="py-2 pr-3 text-xs">
                      {c.reference_type}
                      {c.hierarchy_level === "upline" ? " · hierárquica" : ""}
                    </td>
                    <td className="py-2 pr-3 font-mono-num">{money(c.gross_cents ?? c.base_cents)}</td>
                    <td className="py-2 pr-3 font-mono-num">{Number(c.pct).toFixed(1)}%</td>
                    <td className="py-2 pr-3 font-mono-num">{money(c.amount_cents)}</td>
                    <td className="py-2 pr-3">
                      <span className="inline-flex items-center gap-1 text-xs">
                        {c.status === "reversed" ? <RotateCcw className="w-3 h-3" /> : null}
                        {c.status === "paid" ? <BadgeCheck className="w-3 h-3" /> : null}
                        {c.status === "pending" ? <Clock className="w-3 h-3" /> : null}
                        {COMMISSION_STATUS[c.status] ?? c.status}
                      </span>
                    </td>
                    <td className="py-2 text-xs" style={{ color: "var(--ink-2)" }}>
                      {c.rule || c.note || "—"}
                      {c.reversal_reason ? ` · ${c.reversal_reason}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <TrendingUp className="w-4 h-4" /> Origem das contratações
        </p>
        {attributions.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Nenhuma atribuição registrada. Compartilhe seu link de indicação ou suas ofertas para começar a rastrear vendas.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Código</th>
                  <th className="py-2 pr-3">Origem</th>
                  <th className="py-2 pr-3">Convertida</th>
                </tr>
              </thead>
              <tbody>
                {attributions.slice(0, 50).map((a) => (
                  <tr key={a.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{dateBR(a.created_at)}</td>
                    <td className="py-2 pr-3 font-mono-num">{a.code || "—"}</td>
                    <td className="py-2 pr-3">
                      {SOURCE_LABEL[a.source] ?? a.source}
                      {a.plan_slug ? ` · ${a.plan_slug}` : ""}
                    </td>
                    <td className="py-2 pr-3">
                      {a.status === "reversed"
                        ? "Estornada"
                        : a.converted
                          ? "Sim"
                          : "Aguardando pagamento"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Histórico de repasses</p>
        {payouts.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum repasse confirmado até o momento.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Comissões</th>
                  <th className="py-2 pr-3">Método</th>
                  <th className="py-2">Referência</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{dateBR(p.paid_at)}</td>
                    <td className="py-2 pr-3 font-mono-num">{money(p.amount_cents)}</td>
                    <td className="py-2 pr-3">{p.commissions_count}</td>
                    <td className="py-2 pr-3">{p.method}</td>
                    <td className="py-2 text-xs" style={{ color: "var(--ink-2)" }}>{p.reference || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
