import React, { useState } from "react";
import { Building2, MailPlus, Percent, RefreshCw, UserMinus, UserCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { partnerApi, type PartnerOverview } from "@/services/partner";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const SUB_LABEL: Record<string, string> = {
  active: "Assinatura ativa",
  trial: "Em teste",
  paused: "Pausada",
  cancelled: "Cancelada",
};

export const PartnerPortfolioPanel: React.FC<{
  data: PartnerOverview;
  onChanged: () => Promise<void> | void;
}> = ({ data, onChanged }) => {
  const { notify } = useApp();
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [planSlug, setPlanSlug] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [commissionFor, setCommissionFor] = useState<string | null>(null);
  const [baseValue, setBaseValue] = useState("");
  const [note, setNote] = useState("");

  const canManage = data.can_manage;
  const allowedPlans = data.official_plans.filter((p) => data.partner.allowed_plan_slugs.includes(p.slug));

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

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    await run("invite", async () => {
      const res = await partnerApi.inviteCompany({ company_name: companyName, email, plan_slug: planSlug });
      setLastLink(res.invite_link);
      setCompanyName("");
      setEmail("");
      setPlanSlug("");
      notify(
        res.email_sent ? "Convite enviado por e-mail." : "Convite criado. Copie o link e envie ao cliente.",
        "good",
      );
    });
  }

  async function submitCommission(linkId: string) {
    const cents = Math.round(Number(baseValue.replace(",", ".")) * 100);
    await run(`commission-${linkId}`, async () => {
      await partnerApi.createCommission({ link_id: linkId, base_cents: cents, note });
      setCommissionFor(null);
      setBaseValue("");
      setNote("");
      notify("Comissão registrada.", "good");
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Empresas na carteira" value={String(data.portfolio_summary.total)} hint={`${data.portfolio_summary.active} ativas · ${data.portfolio_summary.suspended} suspensas`} />
        <StatCard label="Assinaturas ativas" value={String(data.portfolio_summary.active_subscriptions)} tone="info" />
        <StatCard label="Receita recorrente" value={money(data.portfolio_summary.mrr_cents)} tone="good" />
        <StatCard
          label="Comissões"
          value={money(data.commission_summary.total_cents)}
          hint={`Pendente ${money(data.commission_summary.pending_cents)} · Pago ${money(data.commission_summary.paid_cents)}`}
        />
      </div>

      {canManage ? (
        <form onSubmit={invite} className="cf-card p-4 space-y-3">
          <p className="text-sm font-semibold flex items-center gap-2">
            <MailPlus className="w-4 h-4" /> Convidar empresa cliente
          </p>
          <div className="grid sm:grid-cols-3 gap-2">
            <input
              className="cf-input"
              placeholder="Nome da empresa"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              required
            />
            <input
              className="cf-input"
              type="email"
              placeholder="E-mail do responsável"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <select className="cf-input" value={planSlug} onChange={(e) => setPlanSlug(e.target.value)}>
              <option value="">Plano (opcional)</option>
              {allowedPlans.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="cf-btn-primary px-4 py-2 text-sm" disabled={busy === "invite"}>
            {busy === "invite" ? "Enviando..." : "Gerar convite"}
          </button>
          {lastLink ? (
            <p className="text-xs break-all" style={{ color: "var(--ink-2)" }}>
              Link do convite: <span className="font-mono">{lastLink}</span>
            </p>
          ) : null}
        </form>
      ) : null}

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <Building2 className="w-4 h-4" /> Empresas clientes
        </p>
        {data.companies.length === 0 ? (
          <EmptyState title="Nenhuma empresa na carteira" hint="Convide uma empresa cliente para começar." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Empresa</th>
                  <th className="py-2 pr-3">Plano</th>
                  <th className="py-2 pr-3">Assinatura</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {data.companies.map((c) => (
                  <tr key={c.link_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">
                      <p className="font-semibold">{c.company_name}</p>
                      <p className="text-xs" style={{ color: "var(--ink-3)" }}>{c.company_email}</p>
                    </td>
                    <td className="py-2 pr-3">{c.plan_name || "—"}</td>
                    <td className="py-2 pr-3">{c.subscription_status ? SUB_LABEL[c.subscription_status] ?? c.subscription_status : "—"}</td>
                    <td className="py-2 pr-3 font-mono-num">{money(c.price_cents)}</td>
                    <td className="py-2 pr-3">
                      <span
                        className="cf-status-pill"
                        style={{
                          color: c.status === "active" ? "var(--good)" : "var(--warn)",
                          backgroundColor:
                            c.status === "active"
                              ? "color-mix(in srgb, var(--good) 14%, transparent)"
                              : "color-mix(in srgb, var(--warn) 16%, transparent)",
                        }}
                      >
                        {c.status === "active" ? "Ativa" : "Suspensa"}
                      </span>
                    </td>
                    <td className="py-2">
                      {canManage ? (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            className="cf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                            disabled={busy === `status-${c.link_id}`}
                            onClick={() =>
                              run(`status-${c.link_id}`, async () => {
                                await partnerApi.setCompanyStatus(c.link_id, c.status === "active" ? "suspend" : "activate");
                                notify(c.status === "active" ? "Empresa suspensa na carteira." : "Empresa reativada.", "good");
                              })
                            }
                          >
                            {c.status === "active" ? <UserMinus className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
                            {c.status === "active" ? "Suspender" : "Ativar"}
                          </button>
                          <button
                            type="button"
                            className="cf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                            onClick={() => setCommissionFor(commissionFor === c.link_id ? null : c.link_id)}
                          >
                            <Percent className="w-3 h-3" /> Comissão
                          </button>
                        </div>
                      ) : null}
                      {commissionFor === c.link_id ? (
                        <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                          <input
                            className="cf-input w-28 text-xs"
                            placeholder="Valor base (R$)"
                            value={baseValue}
                            onChange={(e) => setBaseValue(e.target.value)}
                          />
                          <input
                            className="cf-input w-40 text-xs"
                            placeholder="Observação"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                          />
                          <button
                            type="button"
                            className="cf-btn-primary px-2 py-1 text-xs"
                            disabled={busy === `commission-${c.link_id}`}
                            onClick={() => submitCommission(c.link_id)}
                          >
                            Registrar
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
        <p className="text-sm font-semibold flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> Convites enviados
        </p>
        {data.invites.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum convite emitido.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.invites.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2" style={{ borderColor: "var(--line)" }}>
                <span>
                  <strong>{inv.company_name}</strong> · {inv.email} ·{" "}
                  <span style={{ color: "var(--ink-3)" }}>{inv.status}</span>
                </span>
                {canManage && inv.status === "pending" ? (
                  <button
                    type="button"
                    className="cf-btn-secondary px-2 py-1 text-xs"
                    onClick={() =>
                      run(`revoke-${inv.id}`, async () => {
                        await partnerApi.revokeInvite(inv.id);
                        notify("Convite revogado.", "good");
                      })
                    }
                  >
                    Revogar
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Histórico de comissões</p>
        {data.commissions.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma comissão registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Base</th>
                  <th className="py-2 pr-3">%</th>
                  <th className="py-2 pr-3">Comissão</th>
                  <th className="py-2">Situação</th>
                </tr>
              </thead>
              <tbody>
                {data.commissions.map((c) => (
                  <tr key={c.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{new Date(c.created_at).toLocaleDateString("pt-BR")}</td>
                    <td className="py-2 pr-3 font-mono-num">{money(c.base_cents)}</td>
                    <td className="py-2 pr-3">{Number(c.pct).toFixed(1)}%</td>
                    <td className="py-2 pr-3 font-mono-num">{money(c.amount_cents)}</td>
                    <td className="py-2">{c.status}</td>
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
