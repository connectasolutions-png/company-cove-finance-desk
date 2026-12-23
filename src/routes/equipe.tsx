import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useCallback, useEffect, useState } from "react";
import { Copy, Mail, ShieldCheck, UserPlus, UsersRound } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  advancedApi,
  type ActionKey,
  type JobRole,
  type ModuleKey,
  type TeamPayload,
} from "@/services/advanced";
import { EmptyState, PageHeader, StatCard } from "@/components/advanced/PageHeader";
import { Modal } from "@/components/Modal";
import { invalidateMemberAccess, useMemberAccess } from "@/hooks/useMemberAccess";

const ACTIONS: Array<{ key: ActionKey; label: string }> = [
  { key: "view", label: "Ver" },
  { key: "create", label: "Criar" },
  { key: "edit", label: "Editar" },
  { key: "delete", label: "Excluir" },
  { key: "approve", label: "Aprovar" },
];

const STATUS_LABEL: Record<string, string> = {
  active: "Ativo",
  inactive: "Desativado",
  pending: "Pendente",
  accepted: "Aceito",
  revoked: "Revogado",
  expired: "Expirado",
};

function TeamPage() {
  const { notify } = useApp();
  const { can } = useMemberAccess();
  const [data, setData] = useState<TeamPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<JobRole>("cobranca");
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [editing, setEditing] = useState<TeamPayload["members"][number] | null>(null);
  const [editRole, setEditRole] = useState<JobRole>("cobranca");
  const [editPermissions, setEditPermissions] = useState<Record<string, ActionKey[]>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.team.get();
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar equipe.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await advancedApi.team.invite({ email: inviteEmail.trim(), job_role: inviteRole });
      setLastLink(res.invite_link);
      notify(
        res.email_sent
          ? "Convite enviado por e-mail."
          : `Convite registrado. O e-mail não pôde ser enviado (${res.email_error ?? "serviço indisponível"}). Compartilhe o link manualmente.`,
        res.email_sent ? "good" : "warn",
      );
      setInviteEmail("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao convidar.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvite(id: string) {
    setBusy(true);
    try {
      await advancedApi.team.revokeInvite(id);
      notify("Convite revogado.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao revogar convite.", "bad");
    } finally {
      setBusy(false);
    }
  }

  function openEdit(member: TeamPayload["members"][number]) {
    setEditing(member);
    setEditRole(member.job_role);
    setEditPermissions(member.permissions as unknown as Record<string, ActionKey[]>);
  }

  function togglePermission(module: ModuleKey, action: ActionKey) {
    setEditPermissions((prev) => {
      const current = prev[module] ?? [];
      const next = current.includes(action)
        ? current.filter((a) => a !== action)
        : [...current, action];
      return { ...prev, [module]: next };
    });
  }

  async function saveMember() {
    if (!editing) return;
    setBusy(true);
    try {
      await advancedApi.team.updateMember(editing.id, {
        job_role: editRole,
        permissions: editPermissions,
      });
      invalidateMemberAccess();
      notify("Permissões atualizadas.", "good");
      setEditing(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar membro.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(member: TeamPayload["members"][number]) {
    setBusy(true);
    try {
      await advancedApi.team.updateMember(member.id, {
        status: member.status === "active" ? "inactive" : "active",
      });
      notify(member.status === "active" ? "Acesso desativado." : "Acesso reativado.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao alterar status.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(member: TeamPayload["members"][number]) {
    setBusy(true);
    try {
      await advancedApi.team.removeMember(member.id);
      notify("Membro removido da empresa.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover membro.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const pendingInvites = (data?.invites ?? []).filter((i) => i.status === "pending");

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Equipe e permissões"
        title="Usuários, perfis e acessos"
        description="Convide pessoas para a sua empresa e defina o que cada perfil pode ver e fazer em cada módulo. As permissões são validadas no servidor e respeitam o isolamento entre empresas."
        actions={
          can("team", "create") ? (
            <button
              type="button"
              onClick={() => {
                setInviteOpen(true);
                setLastLink(null);
              }}
              className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              Convidar pessoa
            </button>
          ) : null
        }
      />

      {loading || !data ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Membros ativos" value={String(data.member_count)} />
            <StatCard
              label="Limite do plano"
              value={data.member_limit === null ? "Ilimitado" : String(data.member_limit)}
              tone="info"
            />
            <StatCard label="Convites pendentes" value={String(pendingInvites.length)} tone={pendingInvites.length > 0 ? "warn" : "default"} />
            <StatCard label="Perfis disponíveis" value={String(data.roles.length)} />
          </div>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <UsersRound className="w-4 h-4" />
              Membros da empresa
            </h2>
            <div className="space-y-2">
              {data.members.map((m) => (
                <article
                  key={m.id}
                  className="p-3 rounded-xl border text-xs flex flex-wrap items-start justify-between gap-2"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm">
                      {m.display_name || m.email || "Membro"}{" "}
                      <span className="text-[11px] font-normal" style={{ color: "var(--ink-3)" }}>
                        {m.email}
                      </span>
                    </p>
                    <p style={{ color: "var(--ink-2)" }}>
                      Perfil: {data.roles.find((r) => r.key === m.job_role)?.label ?? m.job_role} ·{" "}
                      <span style={{ color: m.status === "active" ? "var(--good)" : "var(--bad)" }}>
                        {STATUS_LABEL[m.status] ?? m.status}
                      </span>
                    </p>
                  </div>
                  {can("team", "edit") && m.job_role !== "proprietario" ? (
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => openEdit(m)} className="cf-btn-secondary px-2.5 py-1 text-[11px]">
                        Permissões
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleStatus(m)}
                        className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        {m.status === "active" ? "Desativar" : "Reativar"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void removeMember(m)}
                        className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        Remover
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </section>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Convites</h2>
            {data.invites.length === 0 ? (
              <EmptyState icon={<Mail className="w-8 h-8" />} title="Nenhum convite enviado" />
            ) : (
              <div className="space-y-2">
                {data.invites.map((i) => (
                  <div
                    key={i.id}
                    className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <span>
                      <strong>{i.email}</strong> · {data.roles.find((r) => r.key === i.job_role)?.label ?? i.job_role} ·{" "}
                      {STATUS_LABEL[i.status] ?? i.status} · expira {new Date(i.expires_at).toLocaleDateString("pt-BR")}
                    </span>
                    {i.status === "pending" && can("team", "edit") ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void revokeInvite(i.id)}
                        className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        Revogar
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="cf-card p-5 space-y-2">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              Perfis e permissões padrão
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {data.roles.map((r) => (
                <div key={r.key} className="p-3 rounded-xl border" style={{ borderColor: "var(--line)" }}>
                  <p className="font-semibold">{r.label}</p>
                  <p style={{ color: "var(--ink-3)" }}>{r.description}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Convidar pessoa">
        <form onSubmit={sendInvite} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>E-mail</span>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
              className="cf-input w-full px-3 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Perfil</span>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as JobRole)}
              className="cf-input w-full px-3 py-2"
            >
              {(data?.roles ?? [])
                .filter((r) => r.key !== "proprietario")
                .map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
            </select>
          </label>
          <p style={{ color: "var(--ink-3)" }}>
            O convite expira em 7 dias. A pessoa deve entrar com o mesmo e-mail convidado para aceitar.
          </p>
          {lastLink ? (
            <div className="p-3 rounded-xl border space-y-1" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
              <p className="font-semibold">Link do convite</p>
              <p className="break-all" style={{ color: "var(--ink-2)" }}>{lastLink}</p>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(lastLink);
                  notify("Link copiado.", "good");
                }}
                className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                Copiar link
              </button>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInviteOpen(false)} className="cf-btn-secondary px-4 py-2">
              Fechar
            </button>
            <button type="submit" disabled={busy} className="cf-btn-primary px-4 py-2 disabled:opacity-60">
              Enviar convite
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Permissões do membro"
        subtitle={editing?.display_name || editing?.email}
        size="lg"
      >
        {editing ? (
          <div className="space-y-4 text-xs">
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Perfil</span>
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as JobRole)}
                className="cf-input w-full px-3 py-2"
              >
                {(data?.roles ?? [])
                  .filter((r) => r.key !== "proprietario")
                  .map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                    </option>
                  ))}
              </select>
            </label>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2">Módulo</th>
                    {ACTIONS.map((a) => (
                      <th key={a.key} className="py-2 text-center">{a.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data?.modules ?? []).map((m) => (
                    <tr key={m.key} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 font-semibold">{m.label}</td>
                      {ACTIONS.map((a) => (
                        <td key={a.key} className="py-2 text-center">
                          <input
                            type="checkbox"
                            checked={(editPermissions[m.key] ?? []).includes(a.key)}
                            onChange={() => togglePermission(m.key, a.key)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="cf-btn-secondary px-4 py-2">
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveMember()}
                className="cf-btn-primary px-4 py-2 disabled:opacity-60"
              >
                Salvar permissões
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export const Route = createFileRoute("/equipe")({
  component: () => (
    <FeatureGate featureKey="adm_users">
      <TeamPage />
    </FeatureGate>
  ),
});
