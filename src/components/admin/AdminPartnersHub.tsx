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
    </div>
  );
}
