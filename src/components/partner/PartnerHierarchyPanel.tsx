import React, { useState } from "react";
import { Building2, Network, ShieldCheck, UserPlus } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { partnerApi, type PartnerOverview } from "@/services/partner";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

const APPROVAL_LABEL: Record<string, string> = {
  approved: "Aprovado",
  pending: "Aguardando aprovação",
  rejected: "Recusado",
};

/**
 * Etapa 37 — Hierarquia de sub-revenda no painel do parceiro.
 * Exibe o vínculo ascendente, o limite de sub-revendedores e a situação de
 * aprovação administrativa de cada sub-revendedor (sem expor dados financeiros
 * de parceiros fora do escopo autorizado).
 */
export const PartnerHierarchyPanel: React.FC<{
  data: PartnerOverview;
  onChanged: () => Promise<void> | void;
}> = ({ data, onChanged }) => {
  const { notify } = useApp();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const hierarchy = data.hierarchy ?? {
    parent_partner_id: null,
    parent_commission_pct: 0,
    max_sub_resellers: 0,
    white_label_approved: false,
    sub_resellers_count: data.sub_resellers?.length ?? 0,
  };
  const subResellers = data.sub_resellers ?? [];
  const limitReached =
    hierarchy.max_sub_resellers > 0 && hierarchy.sub_resellers_count >= hierarchy.max_sub_resellers;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      notify("Informe o nome comercial do sub-revendedor.", "bad");
      return;
    }
    setBusy(true);
    try {
      await partnerApi.createSubReseller({ commercial_name: name.trim(), contact_email: email.trim() });
      setName("");
      setEmail("");
      notify("Sub-revendedor cadastrado. Ele ficará disponível após aprovação do administrador.", "good");
      await onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível criar o sub-revendedor.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Sub-revendedores"
          value={String(hierarchy.sub_resellers_count)}
          hint={
            hierarchy.max_sub_resellers > 0
              ? `Limite autorizado: ${hierarchy.max_sub_resellers}`
              : "Sem limite definido pelo administrador"
          }
        />
        <StatCard
          label="Comissão hierárquica"
          value={`${Number(hierarchy.parent_commission_pct ?? 0).toFixed(1)}%`}
          hint="Percentual do parceiro ascendente sobre suas vendas"
          tone="info"
        />
        <StatCard
          label="White Label"
          value={hierarchy.white_label_approved ? "Autorizado" : "Não autorizado"}
          hint="Exige aprovação administrativa, domínio verificado e SSL emitido"
          tone={hierarchy.white_label_approved ? "info" : "warn"}
        />
        <StatCard
          label="Escopo de leitura"
          value={`${data.scope_partner_ids?.length ?? 1} parceiro(s)`}
          hint="Você visualiza apenas o próprio escopo e sub-revendedores vinculados"
        />
      </div>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <Network className="w-4 h-4" /> Hierarquia de sub-revenda
        </p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          Sub-revendedores criados por você passam por aprovação do administrador global antes de vender.
          Eles herdam o piso de preço e a comissão definidos pela plataforma e não podem alterar preços.
        </p>
        {data.can_create_sub_resellers ? (
          <form onSubmit={create} className="grid sm:grid-cols-3 gap-2">
            <input
              className="cf-input"
              placeholder="Nome comercial do sub-revendedor"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Nome comercial do sub-revendedor"
            />
            <input
              className="cf-input"
              type="email"
              placeholder="E-mail de contato"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="E-mail de contato do sub-revendedor"
            />
            <button
              type="submit"
              className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center justify-center gap-1.5"
              disabled={busy || limitReached}
            >
              <UserPlus className="w-4 h-4" /> {busy ? "Cadastrando..." : "Cadastrar sub-revendedor"}
            </button>
          </form>
        ) : (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            A criação de sub-revendedores não está liberada para o seu parceiro.
          </p>
        )}
        {limitReached ? (
          <p role="alert" className="text-xs" style={{ color: "var(--bad)" }}>
            Limite de {hierarchy.max_sub_resellers} sub-revendedores atingido. Solicite ao administrador
            global a ampliação do limite.
          </p>
        ) : null}
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <Building2 className="w-4 h-4" /> Sub-revendedores vinculados
        </p>
        {subResellers.length === 0 ? (
          <EmptyState
            title="Nenhum sub-revendedor vinculado"
            hint="Cadastre um sub-revendedor para ampliar sua operação comercial dentro do escopo autorizado."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Nome comercial</th>
                  <th className="py-2 pr-3">E-mail</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Aprovação</th>
                </tr>
              </thead>
              <tbody>
                {subResellers.map((row) => {
                  const id = String(row["id"] ?? "");
                  const approval = String(row["approval_status"] ?? "pending");
                  return (
                    <tr key={id} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3">{String(row["commercial_name"] ?? "—")}</td>
                      <td className="py-2 pr-3 text-xs" style={{ color: "var(--ink-2)" }}>
                        {String(row["contact_email"] ?? "—")}
                      </td>
                      <td className="py-2 pr-3">{String(row["status"] ?? "—")}</td>
                      <td className="py-2">
                        <span className="inline-flex items-center gap-1 text-xs">
                          <ShieldCheck className="w-3 h-3" />
                          {APPROVAL_LABEL[approval] ?? approval}
                        </span>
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
};
