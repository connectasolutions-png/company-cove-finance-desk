import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  UserPlus,
  Search,
  RefreshCw,
  KeyRound,
  Trash2,
  ShieldCheck,
  ShieldOff,
  Copy,
  Check,
  CreditCard,
} from "lucide-react";
import { centralApi, type AdminUserRow } from "@/services/admin";

function dateBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

const SUB_STATUS: Record<string, string> = {
  active: "Ativa",
  trial: "Teste",
  paused: "Pausada",
  cancelled: "Cancelada",
};

export function AdminUsersPanel() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string; plan: string } | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<AdminUserRow | null>(null);
  const [planSlug, setPlanSlug] = useState("gratuito");
  const [subStatus, setSubStatus] = useState("active");

  // Formulário de cadastro
  const [form, setForm] = useState({
    display_name: "",
    email: "",
    workspace_name: "",
    plan_slug: "gratuito",
    password: "",
  });

  const q = useQuery({
    queryKey: ["admin", "users-list", page, term],
    queryFn: () => centralApi.usersList({ page, q: term }),
    retry: false,
  });

  const plans = q.data?.plans ?? [];

  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: ["admin", "users-list"] });
    await qc.invalidateQueries({ queryKey: ["admin", "central-dashboard"] });
    await qc.invalidateQueries({ queryKey: ["admin", "central-subscriptions"] });
  };

  const create = useMutation({
    mutationFn: () => centralApi.createUser(form),
    onSuccess: async (data) => {
      setCreated({ email: data.email, password: data.password, plan: data.plan_name });
      setMessage(`Conta criada para ${data.email} no plano ${data.plan_name}.`);
      setForm({ display_name: "", email: "", workspace_name: "", plan_slug: "gratuito", password: "" });
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => centralApi.userUpdate(body),
    onSuccess: async (data) => {
      if (data.password) {
        setCreated({ email: editing?.email ?? "", password: data.password, plan: "senha redefinida" });
      }
      setMessage("Alteração aplicada e registrada na auditoria.");
      setEditing(null);
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const copyCredentials = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(
        `Acesso Connect Finance\nE-mail: ${created.email}\nSenha: ${created.password}\nPlano: ${created.plan}`,
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Usuários e planos</p>
        <p className="text-xs text-muted-foreground mt-1">
          Cadastre pessoas diretamente na plataforma, defina o plano inicial, altere plano ou situação,
          redefina senha e remova contas. Tudo fica registrado no histórico administrativo.
        </p>
      </div>

      {message ? (
        <p role="status" className="cf-card p-3 text-sm">
          {message}
        </p>
      ) : null}

      {created ? (
        <section className="cf-card p-4 space-y-2" style={{ borderColor: "var(--good)" }}>
          <p className="text-sm font-semibold">Credenciais de acesso geradas</p>
          <p className="text-xs text-muted-foreground">
            Envie estes dados para a pessoa. A senha só aparece aqui uma vez.
          </p>
          <div className="grid gap-1 text-xs font-mono-num">
            <span>
              <strong>E-mail:</strong> {created.email}
            </span>
            <span>
              <strong>Senha:</strong> {created.password}
            </span>
            <span>
              <strong>Plano:</strong> {created.plan}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyCredentials}
              className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copiado" : "Copiar credenciais"}
            </button>
            <button
              type="button"
              onClick={() => setCreated(null)}
              className="cf-btn-secondary px-3 py-1.5 text-xs"
            >
              Fechar
            </button>
          </div>
        </section>
      ) : null}

      {/* Cadastro de usuário */}
      <section className="cf-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4" />
          <h3 className="text-sm font-semibold">Cadastrar novo usuário</h3>
        </div>
        <form
          className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            setMessage(null);
            create.mutate();
          }}
        >
          <label className="text-xs space-y-1">
            <span>Nome do responsável</span>
            <input
              className="cf-input text-xs w-full"
              value={form.display_name}
              onChange={(e) => setForm({ ...form, display_name: e.target.value })}
              placeholder="Ex.: Maria Souza"
              maxLength={80}
            />
          </label>
          <label className="text-xs space-y-1">
            <span>E-mail de acesso *</span>
            <input
              className="cf-input text-xs w-full"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="pessoa@empresa.com.br"
            />
          </label>
          <label className="text-xs space-y-1">
            <span>Nome da empresa</span>
            <input
              className="cf-input text-xs w-full"
              value={form.workspace_name}
              onChange={(e) => setForm({ ...form, workspace_name: e.target.value })}
              placeholder="Ex.: Souza Serviços"
              maxLength={80}
            />
          </label>
          <label className="text-xs space-y-1">
            <span>Plano inicial</span>
            <select
              className="cf-input text-xs w-full"
              value={form.plan_slug}
              onChange={(e) => setForm({ ...form, plan_slug: e.target.value })}
            >
              {plans.map((p) => (
                <option key={String(p["slug"])} value={String(p["slug"])}>
                  {String(p["name"])}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs space-y-1">
            <span>Senha (vazio = gerar automaticamente)</span>
            <input
              className="cf-input text-xs w-full"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Mínimo 6 caracteres"
              minLength={6}
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={create.isPending || !form.email.trim()}
              className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 w-full justify-center"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {create.isPending ? "Criando..." : "Criar conta e liberar acesso"}
            </button>
          </div>
        </form>
        <p className="text-[11px] text-muted-foreground">
          A conta já é criada com e-mail confirmado e empresa própria vinculada ao plano escolhido.
        </p>
      </section>

      {/* Busca */}
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="flex flex-1 min-w-[220px] items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setTerm(search.trim());
          }}
        >
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              className="cf-input text-xs w-full pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail ou empresa"
            />
          </div>
          <button type="submit" className="cf-btn-secondary px-3 py-1.5 text-xs">
            Buscar
          </button>
        </form>
        <button
          type="button"
          onClick={() => q.refetch()}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      </div>

      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar usuários."}
        </p>
      ) : null}

      {q.isPending ? (
        <p className="text-xs text-muted-foreground">Carregando usuários...</p>
      ) : items.length === 0 ? (
        <p className="cf-card p-4 text-sm">Nenhum usuário encontrado.</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {items.map((u) => (
            <section key={u.user_id} className="cf-card p-4 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{u.display_name || u.email}</p>
                  <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                </div>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
                    u.workspace_status === "suspended"
                      ? "bg-red-500/15 text-red-600"
                      : u.member_status !== "active"
                        ? "bg-amber-500/15 text-amber-600"
                        : "bg-emerald-500/15 text-emerald-600"
                  }`}
                >
                  {u.workspace_status === "suspended"
                    ? "Suspenso"
                    : u.member_status !== "active"
                      ? "Inativo"
                      : "Ativo"}
                </span>
              </div>
              <p className="text-xs">
                Empresa: <strong>{u.workspace_name || "—"}</strong> · Plano:{" "}
                <strong>{u.plan_name}</strong>
                {u.subscription_status ? ` (${SUB_STATUS[u.subscription_status] ?? u.subscription_status})` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                Cadastro: {dateBR(u.created_at)} · Último acesso: {dateBR(u.last_sign_in_at)} · Vínculo:{" "}
                {u.member_role || "—"}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                  onClick={() => {
                    setEditing(u);
                    setPlanSlug(u.plan_slug || "gratuito");
                    setSubStatus(u.subscription_status || "active");
                    setMessage(null);
                  }}
                >
                  <CreditCard className="h-3 w-3" /> Alterar plano
                </button>
                <button
                  type="button"
                  className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                  onClick={() => {
                    setMessage(null);
                    update.mutate({ action: "reset_password", user_id: u.user_id });
                  }}
                >
                  <KeyRound className="h-3 w-3" /> Nova senha
                </button>
                {u.workspace_id ? (
                  <button
                    type="button"
                    className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                    onClick={() => {
                      setMessage(null);
                      update.mutate({
                        action: "set_workspace_status",
                        workspace_id: u.workspace_id,
                        status: u.workspace_status === "suspended" ? "active" : "suspended",
                        reason:
                          u.workspace_status === "suspended"
                            ? "Reativação administrativa"
                            : "Suspensão administrativa",
                      });
                    }}
                  >
                    {u.workspace_status === "suspended" ? (
                      <>
                        <ShieldCheck className="h-3 w-3" /> Reativar
                      </>
                    ) : (
                      <>
                        <ShieldOff className="h-3 w-3" /> Suspender
                      </>
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                  style={{ color: "var(--bad)" }}
                  onClick={() => {
                    if (typeof window !== "undefined" && !window.confirm(`Excluir a conta ${u.email}?`)) return;
                    setMessage(null);
                    update.mutate({ action: "delete_user", user_id: u.user_id });
                  }}
                >
                  <Trash2 className="h-3 w-3" /> Excluir
                </button>
              </div>
            </section>
          ))}
        </div>
      )}

      {editing ? (
        <section className="cf-card p-4 space-y-3">
          <p className="font-semibold text-sm">
            Alterar plano de {editing.display_name || editing.email}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs space-y-1">
              <span>Plano</span>
              <select
                className="cf-input text-xs w-full"
                value={planSlug}
                onChange={(e) => setPlanSlug(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={String(p["slug"])} value={String(p["slug"])}>
                    {String(p["name"])}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs space-y-1">
              <span>Situação da assinatura</span>
              <select
                className="cf-input text-xs w-full"
                value={subStatus}
                onChange={(e) => setSubStatus(e.target.value)}
              >
                <option value="active">Ativa</option>
                <option value="trial">Teste</option>
                <option value="paused">Pausada</option>
                <option value="cancelled">Cancelada</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={update.isPending || !editing.workspace_id}
              onClick={() =>
                update.mutate({
                  action: "set_plan",
                  workspace_id: editing.workspace_id,
                  plan_slug: planSlug,
                  status: subStatus,
                })
              }
              className="cf-btn-primary px-4 py-2 text-xs"
            >
              Salvar plano
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="cf-btn-secondary px-4 py-2 text-xs"
            >
              Cancelar
            </button>
          </div>
        </section>
      ) : null}

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span>
          {total} usuário(s) · Página {page}
        </span>
        {page > 1 ? (
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="cf-btn-secondary px-3 py-1.5 text-xs"
          >
            Anterior
          </button>
        ) : null}
        {page * (q.data?.per_page ?? 50) < total ? (
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            className="cf-btn-secondary px-3 py-1.5 text-xs"
          >
            Próxima
          </button>
        ) : null}
      </div>
    </div>
  );
}
