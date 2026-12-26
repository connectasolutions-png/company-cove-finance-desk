import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Building2,
  Users,
  ShieldCheck,
  Plug,
  Activity,
  Settings,
  CreditCard,
  Gauge,
  LifeBuoy,
  Gift,
  MessageSquareText,
  Layers,
} from "lucide-react";
import { adminRequest, centralApi, type AdminList, type AdminRow } from "@/services/admin";
import { AdminSupportPanel } from "@/components/AdminSupportPanel";
import { AdminCommercialPanel } from "@/components/AdminCommercialPanel";
import { AdminOpsPanel } from "@/components/AdminOpsPanel";
import { AdminSeoPanel } from "@/components/AdminSeoPanel";
import { AdminPartnersPanel } from "@/components/AdminPartnersPanel";
import { AdminGlobalDashboard } from "@/components/admin/AdminGlobalDashboard";
import { AdminCompaniesPanel } from "@/components/admin/AdminCompaniesPanel";
import { AdminPartnersHub } from "@/components/admin/AdminPartnersHub";
import { AdminSubscriptionsPanel } from "@/components/admin/AdminSubscriptionsPanel";
import { AdminPlatformFinancePanel } from "@/components/admin/AdminPlatformFinancePanel";
import { AdminWhiteLabelPanel } from "@/components/admin/AdminWhiteLabelPanel";
import { AdminOpsHubPanel } from "@/components/admin/AdminOpsHubPanel";
import { AdminLaunchPanel } from "@/components/admin/AdminLaunchPanel";
import { AdminReadinessPanel } from "@/components/admin/AdminReadinessPanel";
import { AdminFeaturesPanel } from "@/components/admin/AdminFeaturesPanel";
import { AdminHealthPanel } from "@/components/admin/AdminHealthPanel";
import { AdminValidationPanel } from "@/components/admin/AdminValidationPanel";
import { AdminFunctionalTestsPanel } from "@/components/admin/AdminFunctionalTestsPanel";
import { AdminDiagnosticsPanel } from "@/components/admin/AdminDiagnosticsPanel";
import { AdminBackupPanel } from "@/components/admin/AdminBackupPanel";
import { AdminAiUsagePanel } from "@/components/admin/AdminAiUsagePanel";
import { AdminCampaignsPanel } from "@/components/admin/AdminCampaignsPanel";
import { AdminMessageTemplatesPanel } from "@/components/admin/AdminMessageTemplatesPanel";
import { WhiteLabelManagerPanel } from "@/components/white-label/WhiteLabelManagerPanel";
import { WlLicensingPanel } from "@/components/white-label/WlLicensingPanel";
const sections = [
  ["overview", "Dashboard global", Activity],
  ["companies", "Empresas", Building2],
  ["users", "Usuários e acessos", Users],
  ["plans", "Planos e assinaturas", CreditCard],
  ["features", "Planos e funcionalidades", ShieldCheck],
  ["subscriptions", "Gestão de assinaturas", CreditCard],
  ["payments", "Pagamentos das assinaturas", CreditCard],
  ["finance", "Financeiro da plataforma", Gauge],
  ["commercial", "Comercial, indicações e cupons", Gift],
  ["campaigns", "Campanhas, Descontos e Indicações", Gift],
  ["messages", "Mensagens de envio", MessageSquareText],
  ["partners", "Parceiros e revendedores", Building2],
  ["whitelabel", "White label e domínios", Building2],
  ["wlmodules", "Licenças e módulos White Label", ShieldCheck],
  ["wllicensing", "Catálogo, planos e licenças WL", Layers],
  ["usage", "Utilização dos limites", Gauge],
  ["ai", "Consumo de IA", Activity],
  ["support", "Sugestões e atendimento", LifeBuoy],
  ["health", "Saúde das integrações", ShieldCheck],
  ["backup", "Backup e recuperação", ShieldCheck],
  ["ops", "Observabilidade e alertas", Activity],
  ["opshub", "Operações e suporte", LifeBuoy],
  ["launch", "Prontidão para publicação", ShieldCheck],
  ["readiness", "Homologação final", ShieldCheck],
  ["validation", "Validação de produção", ShieldCheck],
  ["functional", "Testes funcionais", ShieldCheck],
  ["diagnostics", "Diagnóstico da versão publicada", Activity],
  ["seo", "SEO e aquisição orgânica", Activity],
  ["integrations", "Integrações", Plug],
  ["settings", "Configurações gerais", Settings],
  ["audit", "Histórico administrativo", ShieldCheck],
  ["access", "Acessos a dados de clientes", ShieldCheck],
] as const;
export const Route = createFileRoute("/administracao/")({
  validateSearch: (s: Record<string, unknown>): { section?: string; page?: number } => ({
    section: typeof s.section === "string" ? s.section : "overview",
    page: Math.max(1, Math.floor(Number(s.page) || 1)),
  }),
  head: () => ({
    meta: [
      { title: "Administração | Connect Finance 2.0" },
      { name: "description", content: "Central administrativa global do Connect Finance." },
      { property: "og:title", content: "Administração | Connect Finance 2.0" },
      { property: "og:description", content: "Empresas, acessos e integrações da plataforma." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});
function AdminPage() {
  const { section = "overview", page = 1 } = Route.useSearch();
  const current =
    section === "subscriptions"
      ? "subscriptions"
      : (sections.find(([key]) => key === section)?.[0] ?? "overview");
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">PLATAFORMA · ACESSO GLOBAL</p>
        <h1 className="text-3xl font-bold">Central Administrativa</h1>
        <p className="text-muted-foreground mt-2">
          Gestão global separada da administração de cada empresa.
        </p>
        <Link to="/" className="cf-btn-secondary inline-flex px-4 py-2 text-sm mt-3">
          Alternar para o contexto da minha empresa
        </Link>
      </div>
      <nav aria-label="Áreas administrativas" className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {sections.map(([key, label, Icon]) => (
          <Link
            key={key}
            to="/administracao"
            search={{ section: key, page: 1 }}
            className={`${current === key ? "cf-btn-primary" : "cf-btn-secondary"} p-3 text-sm flex items-center gap-2`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            {label}
          </Link>
        ))}
      </nav>
      {current === "overview" ? (
        <>
          <AdminGlobalDashboard />
          <Overview />
        </>
      ) : current === "companies" ? (
        <AdminCompaniesPanel />
      ) : current === "features" ? (
        <AdminFeaturesPanel />
      ) : current === "subscriptions" ? (
        <AdminSubscriptionsPanel />
      ) : current === "finance" ? (
        <AdminPlatformFinancePanel />
      ) : current === "whitelabel" ? (
        <AdminWhiteLabelPanel />
      ) : current === "wlmodules" ? (
        <WhiteLabelManagerPanel />
      ) : current === "wllicensing" ? (
        <WlLicensingPanel />
      ) : current === "opshub" ? (
        <AdminOpsHubPanel />
      ) : current === "launch" ? (
        <AdminLaunchPanel />
      ) : current === "readiness" ? (
        <AdminReadinessPanel />
      ) : current === "validation" ? (
        <AdminValidationPanel />
      ) : current === "functional" ? (
        <AdminFunctionalTestsPanel />
      ) : current === "diagnostics" ? (
        <AdminDiagnosticsPanel />
      ) : current === "access" ? (
        <AdminAccessLogs />
      ) : current === "integrations" ? (
        <section className="cf-card p-6 space-y-4">
          <h2 className="text-xl font-bold">Integrações da plataforma</h2>
          <p>
            Configuração global e configurações isoladas por empresa, sem exibir credenciais salvas.
          </p>
          <Link
            to="/administracao/integracoes/evolution"
            className="cf-btn-primary inline-flex px-5 py-3"
          >
            Evolution API
          </Link>
        </section>
      ) : current === "settings" ? (
        <SettingsForm />
      ) : current === "usage" ? (
        <Usage />
      ) : current === "ai" ? (
        <AdminAiUsagePanel />
      ) : current === "support" ? (
        <AdminSupportPanel />
      ) : current === "commercial" ? (
        <AdminCommercialPanel />
      ) : current === "campaigns" ? (
        <AdminCampaignsPanel />
      ) : current === "messages" ? (
        <AdminMessageTemplatesPanel />
      ) : current === "health" ? (
        <AdminHealthPanel />
      ) : current === "backup" ? (
        <AdminBackupPanel />
      ) : current === "ops" ? (
        <AdminOpsPanel />
      ) : current === "seo" ? (
        <AdminSeoPanel />
      ) : current === "partners" ? (
        <div className="space-y-6">
          <AdminPartnersHub />
          <AdminPartnersPanel />
        </div>
      ) : (
        <AdminCollection section={current} page={page} />
      )}
    </div>
  );
}
function AdminAccessLogs() {
  const q = useQuery({
    queryKey: ["admin", "central-access-logs"],
    queryFn: () => centralApi.accessLogs(),
    retry: false,
  });
  return (
    <section className="cf-card p-4 space-y-2">
      <p className="text-sm font-semibold">Acessos justificados a dados financeiros de clientes</p>
      <p className="text-xs text-muted-foreground">
        Cada consulta aos dados financeiros de uma empresa cliente exige justificativa e fica
        registrada com responsável, empresa, escopo e data.
      </p>
      {q.isError ? (
        <p role="alert" className="text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar os registros."}
        </p>
      ) : null}
      {(q.data ?? []).length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhum acesso registrado.</p>
      ) : (
        <ul className="space-y-1 text-xs">
          {(q.data ?? []).map((row) => (
            <li key={String(row["id"])}>
              {new Date(String(row["created_at"])).toLocaleString("pt-BR")} · empresa{" "}
              {String(row["workspace_id"] ?? "—")} · {String(row["scope"] ?? "")} ·{" "}
              {String(row["justification"] ?? "")}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
function QueryError({ error }: { error: Error | null }) {
  return error ? (
    <p role="alert" className="cf-card p-4">
      {error.message}
    </p>
  ) : null;
}
function Overview() {
  const q = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => adminRequest<Record<string, number>>("overview"),
    retry: false,
  });
  const names: Record<string, string> = {
    companies: "Empresas cadastradas",
    users: "Usuários cadastrados",
    plans: "Planos cadastrados",
    active_subscriptions: "Assinaturas ativas",
    connected_integrations: "Instâncias conectadas",
  };
  return (
    <>
      <QueryError error={q.error} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Object.entries(names).map(([key, label]) => (
          <section className="cf-card p-6" key={key}>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-4xl font-bold mt-3">{q.isPending ? "—" : (q.data?.[key] ?? "—")}</p>
          </section>
        ))}
      </div>
    </>
  );
}
const labels: Record<string, string> = {
  id: "ID",
  name: "Nome",
  email: "E-mail",
  slug: "Identificador",
  display_name: "Usuário",
  global_role: "Papel na plataforma",
  cf_workspace_members: "Vínculos por empresa",
  role: "Papel na empresa",
  workspace_id: "Empresa (ID)",
  user_id: "Usuário (ID)",
  monthly_price_cents: "Valor mensal (centavos)",
  billing_type: "Periodicidade",
  charge_limit: "Limite de cobranças",
  trial_days: "Dias de teste",
  is_unlimited: "Ilimitado",
  price_cents: "Valor contratado (centavos)",
  next_due_at: "Próximo vencimento",
  plan_slug: "Plano (slug)",
  plan_name: "Plano",
  amount_cents: "Valor (centavos)",
  mp_payment_id: "Pagamento Mercado Pago",
  mp_status_detail: "Detalhe Mercado Pago",
  payer_email: "E-mail do pagador",
  paid_at: "Pago em",
  member_limit: "Limite de usuários",
  client_limit: "Limite de clientes",
  monthly_message_limit: "Mensagens/mês",
  active: "Ativo",
  status: "Situação",
  plan_id: "Plano (ID)",
  starts_at: "Início",
  ends_at: "Fim",
  action: "Ação",
  actor_user_id: "Responsável (ID)",
  created_at: "Data",
  updated_at: "Atualização",
  details: "Detalhes",
};
function text(value: unknown) {
  if (value === null) return "Não definido";
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "object") return JSON.stringify(value);
  if (value === "owner") return "Proprietário da empresa";
  if (value === "admin") return "Administrador da empresa";
  if (value === "operator") return "Operacional";
  return String(value);
}
function AdminCollection({ section, page }: { section: string; page: number }) {
  const q = useQuery({
    queryKey: ["admin", section, page],
    queryFn: () => adminRequest<AdminList>(section, { page }),
    retry: false,
  });
  return (
    <div className="space-y-4">
      <QueryError error={q.error} />
      {section === "users" && (
        <p>
          Estes são os vínculos operacionais por empresa; nenhum destes papéis concede administração
          global.
        </p>
      )}
      {section === "plans" && (
        <>
          <PlanForm />
          <SubscriptionForm />
          <SubscriptionList />
        </>
      )}
      {q.isPending ? (
        <p role="status">Carregando registros...</p>
      ) : !q.data?.items.length ? (
        <p className="cf-card p-6">Nenhum registro cadastrado.</p>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {q.data.items.map((row) => (
            <section key={row.id} className="cf-card p-5 space-y-2">
              {Object.entries(row).map(([key, value]) => (
                <p key={key} className="text-sm break-words">
                  <strong>{labels[key] ?? key}: </strong>
                  {text(value)}
                </p>
              ))}
              {section === "companies" && (
                <Link
                  to="/administracao/integracoes/evolution"
                  search={{ workspace_id: row.id }}
                  className="cf-btn-secondary inline-flex px-3 py-2 text-sm"
                >
                  Configurar Evolution desta empresa
                </Link>
              )}
            </section>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <span className="text-sm">
          {q.data?.total ?? 0} registros · Página {page}
        </span>
        {page > 1 && (
          <Link
            to="/administracao"
            search={{ section, page: page - 1 }}
            className="cf-btn-secondary px-3 py-2"
          >
            Anterior
          </Link>
        )}
        {page * 25 < (q.data?.total ?? 0) && (
          <Link
            to="/administracao"
            search={{ section, page: page + 1 }}
            className="cf-btn-secondary px-3 py-2"
          >
            Próxima
          </Link>
        )}
      </div>
    </div>
  );
}
function Field({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm space-y-1">
      <span>{label}</span>
      <input {...props} className="cf-input w-full px-3 py-2" />
    </label>
  );
}
function PlanForm() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("0");
  const [limits, setLimits] = useState(["", "", "", ""]);
  const [billingType, setBillingType] = useState("monthly");
  const [trialDays, setTrialDays] = useState("0");
  const m = useMutation({
    mutationFn: () =>
      adminRequest("plans", {
        method: "POST",
        body: {
          name,
          monthly_price_cents: Number(price),
          billing_type: billingType,
          trial_days: Number(trialDays) || 0,
          is_unlimited: billingType === "lifetime",
          member_limit: limits[0] === "" ? null : Number(limits[0]),
          client_limit: limits[1] === "" ? null : Number(limits[1]),
          monthly_message_limit: limits[2] === "" ? null : Number(limits[2]),
          charge_limit: limits[3] === "" ? null : Number(limits[3]),
        },
      }),
    onSuccess: () => {
      setName("");
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
  });
  return (
    <form
      className="cf-card p-5 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
    >
      <h2 className="font-bold text-xl">Cadastrar plano</h2>
      <p className="text-sm">
        Cadastro administrativo. Não realiza cobranças. Limite vazio significa não definido.
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field
          label="Nome do plano"
          value={name}
          required
          minLength={2}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label="Valor mensal em centavos"
          type="number"
          min={0}
          step={1}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <label className="block text-sm space-y-1">
          <span>Periodicidade</span>
          <select
            className="cf-input w-full px-3 py-2"
            value={billingType}
            onChange={(e) => setBillingType(e.target.value)}
          >
            <option value="trial">Trial (gratuito)</option>
            <option value="monthly">Mensal</option>
            <option value="lifetime">Pagamento único (Vitalício)</option>
          </select>
        </label>
        <Field
          label="Dias de teste (trial)"
          type="number"
          min={0}
          step={1}
          value={trialDays}
          onChange={(e) => setTrialDays(e.target.value)}
        />
        {[
          "Limite de usuários",
          "Limite de clientes",
          "Limite mensal de mensagens",
          "Limite mensal de cobranças",
        ].map(
          (label, i) => (
            <Field
              key={label}
              label={label}
              type="number"
              min={0}
              step={1}
              value={limits[i]}
              onChange={(e) =>
                setLimits((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))
              }
            />
          ),
        )}
      </div>
      <QueryError error={m.error} />
      {m.isSuccess && <p role="status">Plano cadastrado.</p>}
      <button className="cf-btn-primary px-4 py-2" disabled={m.isPending}>
        Cadastrar plano
      </button>
    </form>
  );
}
function SubscriptionForm() {
  const qc = useQueryClient();
  const [company, setCompany] = useState("");
  const [plan, setPlan] = useState("");
  const [status, setStatus] = useState("active");
  const m = useMutation({
    mutationFn: () =>
      adminRequest("subscriptions", {
        method: "PUT",
        body: { workspace_id: company, plan_id: plan, status },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
  });
  return (
    <form
      className="cf-card p-5 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
    >
      <h2 className="font-bold">Vincular plano à empresa</h2>
      <p className="text-sm">
        Copie os IDs das empresas e dos planos. Registro administrativo, sem operações financeiras.
      </p>
      <Field
        label="ID da empresa"
        value={company}
        required
        onChange={(e) => setCompany(e.target.value)}
      />
      <Field label="ID do plano" value={plan} required onChange={(e) => setPlan(e.target.value)} />
      <label className="block text-sm">
        Situação da assinatura
        <select
          className="cf-input w-full p-2"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="active">Ativa</option>
          <option value="trial">Teste</option>
          <option value="paused">Pausada</option>
          <option value="cancelled">Cancelada</option>
        </select>
      </label>
      <QueryError error={m.error} />
      {m.isSuccess && <p role="status">Assinatura atualizada.</p>}
      <button disabled={m.isPending} className="cf-btn-primary px-4 py-2">
        Salvar assinatura
      </button>
    </form>
  );
}
function SubscriptionList() {
  const q = useQuery({
    queryKey: ["admin", "subscriptions", 1],
    queryFn: () => adminRequest<AdminList>("subscriptions"),
  });
  return (
    <section className="cf-card p-5">
      <h2 className="font-bold">Assinaturas cadastradas</h2>
      <QueryError error={q.error} />
      {q.data?.items.map((row) => (
        <p key={row.id} className="text-sm break-words">
          {text(row.workspace_id)} · {text(row.status)} · Plano {text(row.plan_id)}
        </p>
      ))}
      {q.data?.total === 0 && <p>Nenhuma assinatura cadastrada.</p>}
      {(q.data?.total ?? 0) > 25 && (
        <Link to="/administracao" search={{ section: "subscriptions", page: 1 }}>
          Ver todas as assinaturas
        </Link>
      )}
    </section>
  );
}
function SettingsForm() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => adminRequest<{ support_email: string; platform_notice: string }>("settings"),
  });
  const [draft, setDraft] = useState<{ support_email: string; platform_notice: string } | null>(
    null,
  );
  const values = draft ?? q.data ?? { support_email: "", platform_notice: "" };
  const m = useMutation({
    mutationFn: () => adminRequest("settings", { method: "PUT", body: values }),
    onSuccess: () => {
      setDraft(null);
      qc.invalidateQueries({ queryKey: ["admin", "settings"] });
    },
  });
  return (
    <form
      className="cf-card p-6 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
    >
      <h2 className="text-xl font-bold">Configurações gerais</h2>
      <p className="text-sm">Informações administrativas da plataforma.</p>
      <QueryError error={q.error} />
      <Field
        label="E-mail de suporte"
        type="email"
        value={values.support_email}
        onChange={(e) => setDraft({ ...values, support_email: e.target.value })}
      />
      <Field
        label="Observação da plataforma"
        maxLength={1000}
        value={values.platform_notice}
        onChange={(e) => setDraft({ ...values, platform_notice: e.target.value })}
      />
      <QueryError error={m.error} />
      {m.isSuccess && <p role="status">Configurações salvas.</p>}
      <button
        disabled={m.isPending || q.isPending || q.isError}
        className="cf-btn-primary px-4 py-2"
      >
        Salvar configurações gerais
      </button>
    </form>
  );
}
function Usage() {
  const [company, setCompany] = useState("");
  const [selected, setSelected] = useState("");
  const q = useQuery({
    queryKey: ["admin", "usage", selected],
    queryFn: () =>
      adminRequest<{
        members: number;
        clients: number;
        monthly_messages: number;
        subscription: AdminRow | null;
      }>("usage", { workspaceId: selected }),
    enabled: Boolean(selected),
    retry: false,
  });
  const plan = q.data?.subscription?.cf_platform_plans as Record<string, unknown> | undefined;
  return (
    <section className="cf-card p-6 space-y-4">
      <h2 className="text-xl font-bold">Utilização dos limites</h2>
      <p>
        Contagens reais do mês atual; limites informativos nesta fase, sem bloquear operações
        existentes.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSelected(company);
        }}
        className="space-y-3"
      >
        <Field
          label="ID da empresa para consultar limites"
          value={company}
          required
          onChange={(e) => setCompany(e.target.value)}
        />
        <button className="cf-btn-primary px-4 py-2">Consultar utilização</button>
      </form>
      <QueryError error={q.error} />
      {q.data && (
        <>
          <p>Plano: {String(plan?.name ?? "Sem plano vinculado")}</p>
          {[
            ["members", "member_limit", "Usuários"],
            ["clients", "client_limit", "Clientes"],
            ["monthly_messages", "monthly_message_limit", "Mensagens enviadas no mês"],
          ].map(([key, limit, label]) => (
            <p key={key}>
              {label}: {q.data?.[key as "members"]} / {String(plan?.[limit] ?? "Não definido")}
            </p>
          ))}
          <p className="text-sm">
            Situação da assinatura: {String(q.data.subscription?.status ?? "Não cadastrada")}
          </p>
        </>
      )}
    </section>
  );
}
