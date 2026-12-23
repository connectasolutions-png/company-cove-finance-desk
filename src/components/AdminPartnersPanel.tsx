import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminPartnerApi, type AdminPartnersPayload } from "@/services/partner";
import { OFFICIAL_PLANS } from "@/lib/plans";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const EMPTY_FORM = {
  commercial_name: "",
  legal_name: "",
  contact_email: "",
  kind: "partner",
  parent_partner_id: "",
  license_cost_cents: "0",
  commission_pct: "10",
  max_discount_pct: "0",
  max_client_companies: "0",
  can_set_prices: false,
  can_create_offers: false,
  can_create_sub_resellers: false,
  allowed_plan_slugs: [] as string[],
};

export function AdminPartnersPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberPartner, setMemberPartner] = useState("");
  const [memberRole, setMemberRole] = useState("owner");
  const [assignPartner, setAssignPartner] = useState("");
  const [assignWorkspace, setAssignWorkspace] = useState("");
  const [domainPartner, setDomainPartner] = useState("");
  const [domainName, setDomainName] = useState("");

  const q = useQuery({
    queryKey: ["admin", "partners"],
    queryFn: () => adminPartnerApi.list(),
    retry: false,
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["admin", "partners"] });
  };

  const createPartner = useMutation({
    mutationFn: () =>
      adminPartnerApi.create({
        commercial_name: form.commercial_name,
        legal_name: form.legal_name,
        contact_email: form.contact_email,
        kind: form.kind,
        parent_partner_id: form.parent_partner_id || undefined,
        license_cost_cents: Math.round(Number(form.license_cost_cents.replace(",", ".")) * 100),
        commission_pct: Number(form.commission_pct.replace(",", ".")),
        max_discount_pct: Number(form.max_discount_pct.replace(",", ".")),
        max_client_companies: Number(form.max_client_companies) || 0,
        can_set_prices: form.can_set_prices,
        can_create_offers: form.can_create_offers,
        can_create_sub_resellers: form.can_create_sub_resellers,
        allowed_plan_slugs: form.allowed_plan_slugs,
      }),
    onSuccess: async () => {
      setMessage("Parceiro criado.");
      setForm(EMPTY_FORM);
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const updatePartner = useMutation({
    mutationFn: (input: { partner_id: string; status?: string; commission_pct?: number; can_set_prices?: boolean }) =>
      adminPartnerApi.update(input),
    onSuccess: async () => {
      setMessage("Parceiro atualizado.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const linkMember = useMutation({
    mutationFn: () => adminPartnerApi.linkMember({ partner_id: memberPartner, email: memberEmail, role: memberRole }),
    onSuccess: async () => {
      setMessage("Usuário vinculado ao parceiro.");
      setMemberEmail("");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const assignCompany = useMutation({
    mutationFn: () => adminPartnerApi.assignCompany({ partner_id: assignPartner, workspace_id: assignWorkspace }),
    onSuccess: async () => {
      setMessage("Empresa vinculada ao parceiro.");
      setAssignWorkspace("");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const transferCompany = useMutation({
    mutationFn: (input: { link_id: string; target_partner_id: string }) => adminPartnerApi.transferCompany(input),
    onSuccess: async () => {
      setMessage("Carteira transferida.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const unassignCompany = useMutation({
    mutationFn: (link_id: string) => adminPartnerApi.unassignCompany(link_id),
    onSuccess: async () => {
      setMessage("Empresa desvinculada do parceiro.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const addDomain = useMutation({
    mutationFn: () => adminPartnerApi.addDomain({ partner_id: domainPartner, domain: domainName }),
    onSuccess: async () => {
      setMessage("Domínio cadastrado para o parceiro.");
      setDomainName("");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const setSsl = useMutation({
    mutationFn: (input: { domain_id: string; ssl_status: string }) => adminPartnerApi.setDomainSsl(input),
    onSuccess: async () => {
      setMessage("Status de SSL atualizado.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const setCommissionStatus = useMutation({
    mutationFn: (input: { commission_id: string; status: string }) => adminPartnerApi.setCommissionStatus(input),
    onSuccess: async () => {
      setMessage("Comissão atualizada.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  // Etapa 37 — hierarquia, estorno tipificado, White Label e comprovante de repasse.
  const [hierPartner, setHierPartner] = useState("");
  const [hierParent, setHierParent] = useState("");
  const [hierParentPct, setHierParentPct] = useState("0");
  const [hierMaxSubs, setHierMaxSubs] = useState("0");
  const [wlPartner, setWlPartner] = useState("");
  const [wlNote, setWlNote] = useState("");
  const [reverseFor, setReverseFor] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseKind, setReverseKind] = useState("manual");
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [receiptRef, setReceiptRef] = useState("");
  const [receiptUrl, setReceiptUrl] = useState("");

  const updateHierarchy = useMutation({
    mutationFn: () =>
      adminPartnerApi.updateHierarchy({
        partner_id: hierPartner,
        parent_partner_id: hierParent || null,
        parent_commission_pct: Number(hierParentPct.replace(",", ".")) || 0,
        max_sub_resellers: Math.round(Number(hierMaxSubs) || 0),
      }),
    onSuccess: async () => {
      setMessage("Hierarquia comercial atualizada.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const reverseCommission = useMutation({
    mutationFn: (input: { commission_id: string; reason: string; kind: string }) =>
      adminPartnerApi.reverseCommission(input),
    onSuccess: async () => {
      setMessage("Comissão estornada com registro no histórico.");
      setReverseFor(null);
      setReverseReason("");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const reviewWhiteLabel = useMutation({
    mutationFn: (input: { partner_id: string; decision: "approved" | "rejected" | "revoked"; note?: string }) =>
      adminPartnerApi.reviewWhiteLabel(input),
    onSuccess: async () => {
      setMessage("Análise de White Label registrada.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const confirmReceipt = useMutation({
    mutationFn: (input: { request_id: string; transfer_reference: string; receipt_url?: string }) =>
      adminPartnerApi.confirmPayoutReceipt(input),
    onSuccess: async () => {
      setMessage("Comprovante de repasse confirmado.");
      setReceiptFor(null);
      setReceiptRef("");
      setReceiptUrl("");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const setApproval = useMutation({
    mutationFn: (input: { partner_id: string; decision: "approved" | "rejected" | "pending"; note?: string }) =>
      adminPartnerApi.setApproval(input),
    onSuccess: async () => {
      setMessage("Aprovação do parceiro atualizada.");
      await refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const data: AdminPartnersPayload | undefined = q.data;
  const partners = data?.partners ?? [];
  const partnerName = (id: string) => partners.find((p) => p.id === id)?.commercial_name ?? id.slice(0, 8);

  function togglePlan(slug: string) {
    setForm((prev) => ({
      ...prev,
      allowed_plan_slugs: prev.allowed_plan_slugs.includes(slug)
        ? prev.allowed_plan_slugs.filter((s) => s !== slug)
        : [...prev.allowed_plan_slugs, slug],
    }));
  }

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Parceiros, revendedores e white label</p>
        <p className="text-xs text-muted-foreground mt-1">
          Hierarquia: administrador global → parceiro → sub-revendedor → empresa cliente → usuários. O parceiro
          visualiza apenas a própria carteira e os sub-revendedores; os cinco planos oficiais e seus preços não
          são alterados aqui.
        </p>
        {message ? <p className="text-xs mt-2" role="status">{message}</p> : null}
      </div>

      {q.isError ? (
        <div className="cf-card p-4 text-sm">
          <p className="font-semibold">Não foi possível carregar os parceiros</p>
          <p className="text-xs text-muted-foreground mt-1">{(q.error as Error).message}</p>
        </div>
      ) : null}

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Novo parceiro / sub-revendedor</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <input className="cf-input" placeholder="Nome comercial" value={form.commercial_name} onChange={(e) => setForm({ ...form, commercial_name: e.target.value })} />
          <input className="cf-input" placeholder="Razão social" value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} />
          <input className="cf-input" placeholder="E-mail de contato" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} />
          <select className="cf-input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="partner">Parceiro / revendedor</option>
            <option value="sub_reseller">Sub-revendedor</option>
          </select>
          {form.kind === "sub_reseller" ? (
            <select className="cf-input" value={form.parent_partner_id} onChange={(e) => setForm({ ...form, parent_partner_id: e.target.value })}>
              <option value="">Parceiro principal</option>
              {partners.filter((p) => p.kind === "partner").map((p) => (
                <option key={p.id} value={p.id}>{p.commercial_name}</option>
              ))}
            </select>
          ) : null}
          <input className="cf-input" placeholder="Custo de licença (R$)" value={form.license_cost_cents} onChange={(e) => setForm({ ...form, license_cost_cents: e.target.value })} />
          <input className="cf-input" placeholder="Comissão (%)" value={form.commission_pct} onChange={(e) => setForm({ ...form, commission_pct: e.target.value })} />
          <input className="cf-input" placeholder="Desconto máximo (%)" value={form.max_discount_pct} onChange={(e) => setForm({ ...form, max_discount_pct: e.target.value })} />
          <input className="cf-input" placeholder="Máx. empresas clientes (0 = sem limite)" value={form.max_client_companies} onChange={(e) => setForm({ ...form, max_client_companies: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          {OFFICIAL_PLANS.map((plan) => (
            <label key={plan.slug} className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={form.allowed_plan_slugs.includes(plan.slug)} onChange={() => togglePlan(plan.slug)} />
              {plan.name}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={form.can_set_prices} onChange={(e) => setForm({ ...form, can_set_prices: e.target.checked })} />
            Pode definir preços de revenda
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={form.can_create_offers} onChange={(e) => setForm({ ...form, can_create_offers: e.target.checked })} />
            Pode criar ofertas próprias
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={form.can_create_sub_resellers} onChange={(e) => setForm({ ...form, can_create_sub_resellers: e.target.checked })} />
            Pode criar sub-revendedores
          </label>
        </div>
        <button
          type="button"
          className="cf-btn-primary px-4 py-2 text-sm"
          disabled={createPartner.isPending || form.commercial_name.trim().length < 2}
          onClick={() => createPartner.mutate()}
        >
          {createPartner.isPending ? "Criando..." : "Criar parceiro"}
        </button>
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Parceiros cadastrados</p>
        {partners.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum parceiro cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2 pr-3">Parceiro</th>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Licença</th>
                  <th className="py-2 pr-3">Comissão</th>
                  <th className="py-2 pr-3">Empresas</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-2 pr-3">
                      <p className="font-semibold">{p.commercial_name}</p>
                      <p className="text-xs text-muted-foreground">{p.contact_email || p.slug}</p>
                    </td>
                    <td className="py-2 pr-3">{p.kind === "partner" ? "Parceiro" : "Sub-revendedor"}</td>
                    <td className="py-2 pr-3">
                      {p.status}
                      {String((p as unknown as Record<string, unknown>)["approval_status"] ?? "approved") !== "approved"
                        ? ` · ${String((p as unknown as Record<string, unknown>)["approval_status"])}`
                        : ""}
                    </td>
                    <td className="py-2 pr-3 font-mono-num">{money(p.license_cost_cents)}</td>
                    <td className="py-2 pr-3">{Number(p.commission_pct).toFixed(1)}%</td>
                    <td className="py-2 pr-3">{p.companies_count}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          className="cf-btn-secondary px-2 py-1 text-xs"
                          onClick={() => updatePartner.mutate({ partner_id: p.id, status: p.status === "active" ? "suspended" : "active" })}
                        >
                          {p.status === "active" ? "Suspender" : "Reativar"}
                        </button>
                        <button
                          type="button"
                          className="cf-btn-secondary px-2 py-1 text-xs"
                          onClick={() => updatePartner.mutate({ partner_id: p.id, can_set_prices: !p.can_set_prices })}
                        >
                          {p.can_set_prices ? "Revogar preço próprio" : "Autorizar preço próprio"}
                        </button>
                        {String((p as unknown as Record<string, unknown>)["approval_status"] ?? "approved") !== "approved" ? (
                          <>
                            <button
                              type="button"
                              className="cf-btn-primary px-2 py-1 text-xs"
                              disabled={setApproval.isPending}
                              onClick={() => setApproval.mutate({ partner_id: p.id, decision: "approved" })}
                            >
                              Aprovar
                            </button>
                            <button
                              type="button"
                              className="cf-btn-secondary px-2 py-1 text-xs"
                              disabled={setApproval.isPending}
                              onClick={() => setApproval.mutate({ partner_id: p.id, decision: "rejected" })}
                            >
                              Recusar
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Vincular usuário ao parceiro</p>
        <div className="grid sm:grid-cols-4 gap-2">
          <select className="cf-input" value={memberPartner} onChange={(e) => setMemberPartner(e.target.value)}>
            <option value="">Parceiro</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>{p.commercial_name}</option>
            ))}
          </select>
          <input className="cf-input" placeholder="E-mail do usuário cadastrado" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} />
          <select className="cf-input" value={memberRole} onChange={(e) => setMemberRole(e.target.value)}>
            <option value="owner">Proprietário</option>
            <option value="manager">Gestor</option>
            <option value="viewer">Somente leitura</option>
          </select>
          <button
            type="button"
            className="cf-btn-primary px-4 py-2 text-sm"
            disabled={linkMember.isPending || !memberPartner || !memberEmail}
            onClick={() => linkMember.mutate()}
          >
            Vincular
          </button>
        </div>
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Carteira: vincular empresa a parceiro</p>
        <div className="grid sm:grid-cols-3 gap-2">
          <select className="cf-input" value={assignPartner} onChange={(e) => setAssignPartner(e.target.value)}>
            <option value="">Parceiro</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>{p.commercial_name}</option>
            ))}
          </select>
          <input className="cf-input" placeholder="ID da empresa (workspace)" value={assignWorkspace} onChange={(e) => setAssignWorkspace(e.target.value)} />
          <button
            type="button"
            className="cf-btn-primary px-4 py-2 text-sm"
            disabled={assignCompany.isPending || !assignPartner || !assignWorkspace}
            onClick={() => assignCompany.mutate()}
          >
            Vincular empresa
          </button>
        </div>
        {(data?.links ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma empresa vinculada a parceiros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2 pr-3">Empresa</th>
                  <th className="py-2 pr-3">Parceiro</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {(data?.links ?? []).map((l) => {
                  const link = l as Record<string, unknown>;
                  const ws = link["cf_workspaces"] as { name?: string } | null;
                  return (
                    <tr key={String(link["id"])} className="border-t">
                      <td className="py-2 pr-3">{ws?.name ?? String(link["workspace_id"])}</td>
                      <td className="py-2 pr-3">{partnerName(String(link["partner_id"]))}</td>
                      <td className="py-2 pr-3">{String(link["status"])}</td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <select
                            className="cf-input text-xs py-1"
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                transferCompany.mutate({ link_id: String(link["id"]), target_partner_id: e.target.value });
                              }
                            }}
                          >
                            <option value="">Transferir para...</option>
                            {partners.filter((p) => p.id !== link["partner_id"]).map((p) => (
                              <option key={p.id} value={p.id}>{p.commercial_name}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="cf-btn-secondary px-2 py-1 text-xs"
                            onClick={() => unassignCompany.mutate(String(link["id"]))}
                          >
                            Desvincular
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Domínios dos parceiros e SSL</p>
        <div className="grid sm:grid-cols-3 gap-2">
          <select className="cf-input" value={domainPartner} onChange={(e) => setDomainPartner(e.target.value)}>
            <option value="">Parceiro</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>{p.commercial_name}</option>
            ))}
          </select>
          <input className="cf-input" placeholder="app.parceiro.com.br" value={domainName} onChange={(e) => setDomainName(e.target.value)} />
          <button
            type="button"
            className="cf-btn-primary px-4 py-2 text-sm"
            disabled={addDomain.isPending || !domainPartner || domainName.trim().length < 4}
            onClick={() => addDomain.mutate()}
          >
            Adicionar domínio
          </button>
        </div>
        {(data?.domains ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum domínio cadastrado.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {(data?.domains ?? []).map((d) => (
              <li key={d.id} className="border-t pt-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{d.domain}</strong> · {partnerName(d.partner_id)} · {d.status} · SSL {d.ssl_status}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className="cf-btn-secondary px-2 py-1 text-xs"
                    disabled={!d.ownership_verified || d.ssl_status === "issued"}
                    onClick={() => setSsl.mutate({ domain_id: d.id, ssl_status: "issued" })}
                  >
                    Marcar SSL emitido
                  </button>
                  <button
                    type="button"
                    className="cf-btn-secondary px-2 py-1 text-xs"
                    onClick={() => setSsl.mutate({ domain_id: d.id, ssl_status: "failed" })}
                  >
                    Marcar SSL com falha
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Comissões dos parceiros</p>
        {(data?.commissions ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma comissão registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2 pr-3">Parceiro</th>
                  <th className="py-2 pr-3">Base</th>
                  <th className="py-2 pr-3">%</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {(data?.commissions ?? []).map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="py-2 pr-3">{partnerName(c.partner_id)}</td>
                    <td className="py-2 pr-3 font-mono-num">{money(c.base_cents)}</td>
                    <td className="py-2 pr-3">{Number(c.pct).toFixed(1)}%</td>
                    <td className="py-2 pr-3 font-mono-num">{money(c.amount_cents)}</td>
                    <td className="py-2 pr-3">{c.status}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1.5">
                        {["approved", "paid", "cancelled"].map((status) => (
                          <button
                            key={status}
                            type="button"
                            className="cf-btn-secondary px-2 py-1 text-xs"
                            disabled={c.status === status}
                            onClick={() => setCommissionStatus.mutate({ commission_id: c.id, status })}
                          >
                            {status === "approved" ? "Aprovar" : status === "paid" ? "Pagar" : "Cancelar"}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="cf-btn-secondary px-2 py-1 text-xs"
                          disabled={c.status === "reversed" || c.status === "paid"}
                          onClick={() => {
                            setReverseFor(reverseFor === c.id ? null : c.id);
                            setReverseReason("");
                            setReverseKind("manual");
                          }}
                        >
                          Estornar
                        </button>
                      </div>
                      {reverseFor === c.id ? (
                        <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                          <select
                            className="cf-input text-xs py-1"
                            value={reverseKind}
                            onChange={(e) => setReverseKind(e.target.value)}
                            aria-label="Motivo do estorno"
                          >
                            <option value="manual">Ajuste administrativo</option>
                            <option value="refund">Reembolso</option>
                            <option value="cancellation">Cancelamento</option>
                            <option value="chargeback">Chargeback</option>
                            <option value="delinquency">Inadimplência</option>
                          </select>
                          <input
                            className="cf-input text-xs py-1"
                            placeholder="Motivo do estorno"
                            value={reverseReason}
                            onChange={(e) => setReverseReason(e.target.value)}
                            aria-label="Motivo do estorno"
                          />
                          <button
                            type="button"
                            className="cf-btn-primary px-2 py-1 text-xs"
                            disabled={reverseCommission.isPending || reverseReason.trim().length < 3}
                            onClick={() =>
                              reverseCommission.mutate({
                                commission_id: c.id,
                                reason: reverseReason.trim(),
                                kind: reverseKind,
                              })
                            }
                          >
                            Confirmar estorno
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Hierarquia comercial e comissão do ascendente</p>
        <p className="text-xs text-muted-foreground">
          Define o parceiro ascendente, o percentual de comissão hierárquica sobre vendas do sub-revendedor e o
          limite de sub-revendedores. Sub-revendedores criados pelo parceiro dependem de aprovação administrativa.
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <select
            className="cf-input"
            value={hierPartner}
            onChange={(e) => {
              const id = e.target.value;
              setHierPartner(id);
              const p = partners.find((x) => x.id === id);
              setHierParent(String((p as unknown as Record<string, unknown> | undefined)?.["parent_partner_id"] ?? ""));
              setHierParentPct(String((p as unknown as Record<string, unknown> | undefined)?.["parent_commission_pct"] ?? 0));
              setHierMaxSubs(String((p as unknown as Record<string, unknown> | undefined)?.["max_sub_resellers"] ?? 0));
            }}
            aria-label="Parceiro"
          >
            <option value="">Parceiro</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>{p.commercial_name}</option>
            ))}
          </select>
          <select className="cf-input" value={hierParent} onChange={(e) => setHierParent(e.target.value)} aria-label="Parceiro ascendente">
            <option value="">Sem ascendente</option>
            {partners.filter((p) => p.kind === "partner" && p.id !== hierPartner).map((p) => (
              <option key={p.id} value={p.id}>{p.commercial_name}</option>
            ))}
          </select>
          <input className="cf-input" placeholder="Comissão do ascendente (%)" value={hierParentPct} onChange={(e) => setHierParentPct(e.target.value)} aria-label="Comissão do ascendente" />
          <input className="cf-input" placeholder="Máx. sub-revendedores (0 = sem limite)" value={hierMaxSubs} onChange={(e) => setHierMaxSubs(e.target.value)} aria-label="Máximo de sub-revendedores" />
          <button
            type="button"
            className="cf-btn-primary px-4 py-2 text-sm"
            disabled={updateHierarchy.isPending || !hierPartner}
            onClick={() => updateHierarchy.mutate()}
          >
            Salvar hierarquia
          </button>
        </div>
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">White Label — autorização administrativa</p>
        <p className="text-xs text-muted-foreground">
          A aprovação exige parceiro aprovado e ativo, domínio com propriedade verificada e SSL emitido. Sem esses
          requisitos o White Label não é liberado.
        </p>
        <div className="grid sm:grid-cols-3 gap-2">
          <select className="cf-input" value={wlPartner} onChange={(e) => setWlPartner(e.target.value)} aria-label="Parceiro White Label">
            <option value="">Parceiro</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>{p.commercial_name}</option>
            ))}
          </select>
          <input className="cf-input" placeholder="Observação da análise" value={wlNote} onChange={(e) => setWlNote(e.target.value)} aria-label="Observação da análise" />
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              className="cf-btn-primary px-3 py-2 text-xs"
              disabled={reviewWhiteLabel.isPending || !wlPartner}
              onClick={() => reviewWhiteLabel.mutate({ partner_id: wlPartner, decision: "approved", note: wlNote })}
            >
              Autorizar
            </button>
            <button
              type="button"
              className="cf-btn-secondary px-3 py-2 text-xs"
              disabled={reviewWhiteLabel.isPending || !wlPartner}
              onClick={() => reviewWhiteLabel.mutate({ partner_id: wlPartner, decision: "rejected", note: wlNote })}
            >
              Recusar
            </button>
            <button
              type="button"
              className="cf-btn-secondary px-3 py-2 text-xs"
              disabled={reviewWhiteLabel.isPending || !wlPartner}
              onClick={() => reviewWhiteLabel.mutate({ partner_id: wlPartner, decision: "revoked", note: wlNote })}
            >
              Revogar
            </button>
          </div>
        </div>
        {(data?.white_label_approvals ?? []).length > 0 ? (
          <ul className="space-y-1 text-xs">
            {(data?.white_label_approvals ?? []).map((a) => (
              <li key={a.id}>
                <strong>{partnerName(a.partner_id)}</strong> · {a.status}
                {a.note ? ` · ${a.note}` : ""}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Solicitações de repasse e comprovantes</p>
        {(data?.payout_requests ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma solicitação de repasse registrada.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {(data?.payout_requests ?? []).map((r) => (
              <li key={r.id} className="border-t pt-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>{partnerName(r.partner_id)}</strong> · {money(r.amount_cents)} · {r.status}
                    {r.transfer_reference ? ` · Ref. ${r.transfer_reference}` : ""}
                    {r.receipt_confirmed_at ? " · Comprovante confirmado" : ""}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {r.status === "requested" ? (
                      <>
                        <button
                          type="button"
                          className="cf-btn-secondary px-2 py-1 text-xs"
                          onClick={() => adminPartnerApi.reviewPayoutRequest({ request_id: r.id, decision: "approved" }).then(refresh).catch((e: Error) => setMessage(e.message))}
                        >
                          Aprovar
                        </button>
                        <button
                          type="button"
                          className="cf-btn-secondary px-2 py-1 text-xs"
                          onClick={() => adminPartnerApi.reviewPayoutRequest({ request_id: r.id, decision: "rejected" }).then(refresh).catch((e: Error) => setMessage(e.message))}
                        >
                          Rejeitar
                        </button>
                      </>
                    ) : null}
                    {r.status === "approved" ? (
                      <button
                        type="button"
                        className="cf-btn-secondary px-2 py-1 text-xs"
                        onClick={() => {
                          const ref = window.prompt("Identificador da operação externa (transferência já realizada):");
                          if (ref && ref.trim().length >= 3) {
                            adminPartnerApi
                              .reviewPayoutRequest({ request_id: r.id, decision: "paid", external_reference: ref.trim() })
                              .then(refresh)
                              .catch((e: Error) => setMessage(e.message));
                          }
                        }}
                      >
                        Registrar como pago
                      </button>
                    ) : null}
                    {r.status === "paid" && !r.receipt_confirmed_at ? (
                      <button
                        type="button"
                        className="cf-btn-secondary px-2 py-1 text-xs"
                        onClick={() => {
                          setReceiptFor(receiptFor === r.id ? null : r.id);
                          setReceiptRef("");
                          setReceiptUrl("");
                        }}
                      >
                        Confirmar comprovante
                      </button>
                    ) : null}
                  </div>
                </div>
                {receiptFor === r.id ? (
                  <div className="flex flex-wrap gap-1.5 items-center">
                    <input
                      className="cf-input text-xs py-1"
                      placeholder="Identificador da transferência externa"
                      value={receiptRef}
                      onChange={(e) => setReceiptRef(e.target.value)}
                      aria-label="Identificador da transferência externa"
                    />
                    <input
                      className="cf-input text-xs py-1"
                      placeholder="URL do comprovante (https://...)"
                      value={receiptUrl}
                      onChange={(e) => setReceiptUrl(e.target.value)}
                      aria-label="URL do comprovante"
                    />
                    <button
                      type="button"
                      className="cf-btn-primary px-2 py-1 text-xs"
                      disabled={confirmReceipt.isPending || receiptRef.trim().length < 3}
                      onClick={() =>
                        confirmReceipt.mutate({
                          request_id: r.id,
                          transfer_reference: receiptRef.trim(),
                          receipt_url: receiptUrl.trim() || undefined,
                        })
                      }
                    >
                      Salvar comprovante
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
