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
                    <td className="py-2 pr-3">{p.status}</td>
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
