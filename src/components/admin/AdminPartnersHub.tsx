import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminPartnerApi, type AdminPartnerRow } from "@/services/partner";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const APPROVAL_LABEL: Record<string, string> = {
  pending: "Aguardando aprovação",
  approved: "Aprovado",
  rejected: "Rejeitado",
};

export function AdminPartnersHub() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [payoutPartner, setPayoutPartner] = useState("");
  const [payoutMethod, setPayoutMethod] = useState("manual");
  const [payoutRef, setPayoutRef] = useState("");

  const q = useQuery({
    queryKey: ["admin", "partners"],
    queryFn: () => adminPartnerApi.list(),
    retry: false,
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["admin", "partners"] });
    await qc.invalidateQueries({ queryKey: ["admin", "central-finance"] });
  };

  const approval = useMutation({
    mutationFn: (input: { partner_id: string; decision: "approved" | "rejected" | "pending" }) =>
      adminPartnerApi.setApproval({ ...input, note }),
    onSuccess: async () => {
      setMessage("Aprovação do parceiro atualizada.");
      setNote("");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const payout = useMutation({
    mutationFn: () =>
      adminPartnerApi.registerPayout({
        partner_id: payoutPartner,
        method: payoutMethod,
        reference: payoutRef,
        note,
      }),
    onSuccess: async () => {
      setMessage("Repasse registrado e comissões pendentes marcadas como pagas.");
      setPayoutRef("");
      setNote("");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const review = useMutation({
    mutationFn: (input: {
      request_id: string;
      decision: "approved" | "rejected" | "paid";
      note?: string;
      external_reference?: string;
      method?: string;
    }) => adminPartnerApi.reviewPayoutRequest(input),
    onSuccess: async () => {
      setMessage("Solicitação de repasse atualizada.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const partners = (q.data?.partners ?? []) as Array<AdminPartnerRow & { approval_status?: string; approval_note?: string }>;
  const links = q.data?.links ?? [];

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Painel de parceiros e revendedores</p>
        <p className="text-xs text-muted-foreground mt-1">
          Cadastro, aprovação, carteira de empresas, comissões e histórico de repasses. O repasse é
          apenas um registro administrativo — nenhuma transferência real é feita pelo sistema.
        </p>
      </div>

      {message ? (
        <p role="status" className="cf-card p-3 text-sm">
          {message}
        </p>
      ) : null}
      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar parceiros."}
        </p>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {partners.map((p) => {
          const companies = links.filter((l) => String(l["partner_id"]) === p.id);
          const approvalStatus = p.approval_status ?? "approved";
          return (
            <section key={p.id} className="cf-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{p.commercial_name || p.legal_name || p.slug}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.kind === "sub_reseller" ? "Sub-revendedor" : "Parceiro / revendedor"} · {p.slug} ·{" "}
                    {p.contact_email || "sem e-mail"}
                  </p>
                </div>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full ${
                    approvalStatus === "approved"
                      ? "bg-emerald-500/15 text-emerald-600"
                      : approvalStatus === "pending"
                        ? "bg-amber-500/15 text-amber-600"
                        : "bg-red-500/15 text-red-600"
                  }`}
                >
                  {APPROVAL_LABEL[approvalStatus] ?? approvalStatus}
                </span>
              </div>
              <p className="text-xs">
                Situação: <strong>{p.status}</strong> · Carteira: <strong>{companies.length}</strong> empresa(s) ·{" "}
                Comissão: <strong>{Number(p.commission_pct ?? 0).toFixed(1)}%</strong>
              </p>
              <p className="text-xs">
                Comissões — pendente: <strong>{money(p.commission_summary.pending_cents)}</strong> · aprovada:{" "}
                <strong>{money(p.commission_summary.approved_cents)}</strong> · paga:{" "}
                <strong>{money(p.commission_summary.paid_cents)}</strong>
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {approvalStatus !== "approved" ? (
                  <button
                    className="cf-btn-primary px-3 py-1.5 text-xs"
                    disabled={approval.isPending}
                    onClick={() => approval.mutate({ partner_id: p.id, decision: "approved" })}
                  >
                    Aprovar parceiro
                  </button>
                ) : null}
                {approvalStatus !== "rejected" ? (
                  <button
                    className="cf-btn-secondary px-3 py-1.5 text-xs"
                    disabled={approval.isPending}
                    onClick={() => approval.mutate({ partner_id: p.id, decision: "rejected" })}
                  >
                    Rejeitar
                  </button>
                ) : null}
                <button
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                  onClick={() => {
                    setPayoutPartner(p.id);
                    setMessage(null);
                  }}
                >
                  Registrar repasse
                </button>
              </div>
            </section>
          );
        })}
        {q.data && partners.length === 0 ? (
          <p className="cf-card p-4 text-sm">Nenhum parceiro cadastrado.</p>
        ) : null}
      </div>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Aprovação e repasse</p>
        <label className="block text-sm space-y-1">
          <span>Observação / referência do repasse</span>
          <input
            className="cf-input w-full px-3 py-2 text-sm"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex.: Aprovação comercial ou comprovante do repasse"
          />
        </label>
        <div className="grid gap-2 sm:grid-cols-3">
          <select
            className="cf-input px-3 py-2 text-sm"
            value={payoutPartner}
            onChange={(e) => setPayoutPartner(e.target.value)}
          >
            <option value="">Selecione o parceiro</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.commercial_name || p.slug}
              </option>
            ))}
          </select>
          <select
            className="cf-input px-3 py-2 text-sm"
            value={payoutMethod}
            onChange={(e) => setPayoutMethod(e.target.value)}
          >
            <option value="manual">Manual</option>
            <option value="pix">PIX</option>
            <option value="transferencia">Transferência</option>
            <option value="credito">Crédito</option>
          </select>
          <input
            className="cf-input px-3 py-2 text-sm"
            placeholder="Referência (ex.: PIX 1234)"
            value={payoutRef}
            onChange={(e) => setPayoutRef(e.target.value)}
          />
        </div>
        <button
          className="cf-btn-primary px-4 py-2 text-sm"
          disabled={!payoutPartner || payout.isPending}
          onClick={() => payout.mutate()}
        >
          Registrar repasse das comissões pendentes
        </button>
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Solicitações de repasse dos parceiros</p>
        <p className="text-xs text-muted-foreground">
          Aprove, rejeite ou marque como pago somente após a operação externa. Para marcar como pago é
          obrigatório informar o identificador da operação (ex.: ID do PIX ou da transferência).
        </p>
        {(q.data?.payout_requests ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma solicitação de repasse registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2 pr-3">Parceiro</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Método</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Referência</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {(q.data?.payout_requests ?? []).map((r) => {
                  const partnerName =
                    partners.find((p) => p.id === r.partner_id)?.commercial_name || r.partner_id;
                  const closed = ["paid", "rejected", "cancelled"].includes(r.status);
                  return (
                    <tr key={r.id} className="border-t">
                      <td className="py-2 pr-3">{partnerName}</td>
                      <td className="py-2 pr-3 font-mono-num">{money(r.amount_cents)}</td>
                      <td className="py-2 pr-3">{r.method}</td>
                      <td className="py-2 pr-3">{r.status}</td>
                      <td className="py-2 pr-3 text-xs">{r.external_reference || r.review_note || "—"}</td>
                      <td className="py-2">
                        {closed ? (
                          <span className="text-xs text-muted-foreground">Encerrada</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {r.status === "requested" ? (
                              <button
                                className="cf-btn-secondary px-2 py-1 text-xs"
                                disabled={review.isPending}
                                onClick={() =>
                                  review.mutate({ request_id: r.id, decision: "approved", note })
                                }
                              >
                                Aprovar
                              </button>
                            ) : null}
                            <button
                              className="cf-btn-primary px-2 py-1 text-xs"
                              disabled={review.isPending}
                              onClick={() => {
                                const ref = window.prompt("Identificador da operação externa (obrigatório):", payoutRef);
                                if (!ref || !ref.trim()) return;
                                review.mutate({
                                  request_id: r.id,
                                  decision: "paid",
                                  note,
                                  external_reference: ref.trim(),
                                  method: r.method,
                                });
                              }}
                            >
                              Marcar como pago
                            </button>
                            <button
                              className="cf-btn-secondary px-2 py-1 text-xs"
                              disabled={review.isPending}
                              onClick={() =>
                                review.mutate({ request_id: r.id, decision: "rejected", note })
                              }
                            >
                              Rejeitar
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
