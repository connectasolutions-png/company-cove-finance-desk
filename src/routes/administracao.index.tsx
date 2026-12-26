import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { lazy, useState, type InputHTMLAttributes } from "react";
import { Menu, X, ArrowLeft } from "lucide-react";
import { adminRequest, centralApi, type AdminList, type AdminRow } from "@/services/admin";
import { LazyBoundary } from "@/components/LazyPanel";

// Etapa 76 — cada seção administrativa é carregada sob demanda (só o painel ativo é baixado).
const AdminSupportPanel = lazy(() =>
  import("@/components/AdminSupportPanel").then((m) => ({ default: m.AdminSupportPanel })),
);
const AdminCommercialPanel = lazy(() =>
  import("@/components/AdminCommercialPanel").then((m) => ({ default: m.AdminCommercialPanel })),
);
const AdminOpsPanel = lazy(() =>
  import("@/components/AdminOpsPanel").then((m) => ({ default: m.AdminOpsPanel })),
);
const AdminSeoPanel = lazy(() =>
  import("@/components/AdminSeoPanel").then((m) => ({ default: m.AdminSeoPanel })),
);
const AdminPartnersPanel = lazy(() =>
  import("@/components/AdminPartnersPanel").then((m) => ({ default: m.AdminPartnersPanel })),
);
const AdminGlobalDashboard = lazy(() =>
  import("@/components/admin/AdminGlobalDashboard").then((m) => ({
    default: m.AdminGlobalDashboard,
  })),
);
const AdminCompaniesPanel = lazy(() =>
  import("@/components/admin/AdminCompaniesPanel").then((m) => ({
    default: m.AdminCompaniesPanel,
  })),
);
const AdminUsersPanel = lazy(() =>
  import("@/components/admin/AdminUsersPanel").then((m) => ({ default: m.AdminUsersPanel })),
);
const AdminPartnersHub = lazy(() =>
  import("@/components/admin/AdminPartnersHub").then((m) => ({ default: m.AdminPartnersHub })),
);
const AdminSubscriptionsPanel = lazy(() =>
  import("@/components/admin/AdminSubscriptionsPanel").then((m) => ({
    default: m.AdminSubscriptionsPanel,
  })),
);
const AdminPlatformFinancePanel = lazy(() =>
  import("@/components/admin/AdminPlatformFinancePanel").then((m) => ({
    default: m.AdminPlatformFinancePanel,
  })),
);
const AdminWhiteLabelPanel = lazy(() =>
  import("@/components/admin/AdminWhiteLabelPanel").then((m) => ({
    default: m.AdminWhiteLabelPanel,
  })),
);
const AdminOpsHubPanel = lazy(() =>
  import("@/components/admin/AdminOpsHubPanel").then((m) => ({ default: m.AdminOpsHubPanel })),
);
const AdminLaunchPanel = lazy(() =>
  import("@/components/admin/AdminLaunchPanel").then((m) => ({ default: m.AdminLaunchPanel })),
);
const AdminReadinessPanel = lazy(() =>
  import("@/components/admin/AdminReadinessPanel").then((m) => ({
    default: m.AdminReadinessPanel,
  })),
);
const AdminFinalAuditPanel = lazy(() =>
  import("@/components/admin/AdminFinalAuditPanel").then((m) => ({
    default: m.AdminFinalAuditPanel,
  })),
);
const AdminFeaturesPanel = lazy(() =>
  import("@/components/admin/AdminFeaturesPanel").then((m) => ({ default: m.AdminFeaturesPanel })),
);
const AdminHealthPanel = lazy(() =>
  import("@/components/admin/AdminHealthPanel").then((m) => ({ default: m.AdminHealthPanel })),
);
const AdminValidationPanel = lazy(() =>
  import("@/components/admin/AdminValidationPanel").then((m) => ({
    default: m.AdminValidationPanel,
  })),
);
const AdminFunctionalTestsPanel = lazy(() =>
  import("@/components/admin/AdminFunctionalTestsPanel").then((m) => ({
    default: m.AdminFunctionalTestsPanel,
  })),
);
const AdminDiagnosticsPanel = lazy(() =>
  import("@/components/admin/AdminDiagnosticsPanel").then((m) => ({
    default: m.AdminDiagnosticsPanel,
  })),
);
const AdminBackupPanel = lazy(() =>
  import("@/components/admin/AdminBackupPanel").then((m) => ({ default: m.AdminBackupPanel })),
);
const AdminAiUsagePanel = lazy(() =>
  import("@/components/admin/AdminAiUsagePanel").then((m) => ({ default: m.AdminAiUsagePanel })),
);
const AdminCampaignsPanel = lazy(() =>
  import("@/components/admin/AdminCampaignsPanel").then((m) => ({
    default: m.AdminCampaignsPanel,
  })),
);
const AdminMessageTemplatesPanel = lazy(() =>
  import("@/components/admin/AdminMessageTemplatesPanel").then((m) => ({
    default: m.AdminMessageTemplatesPanel,
  })),
);
const WhiteLabelManagerPanel = lazy(() =>
  import("@/components/white-label/WhiteLabelManagerPanel").then((m) => ({
    default: m.WhiteLabelManagerPanel,
  })),
);
const WlLicensingPanel = lazy(() =>
  import("@/components/white-label/WlLicensingPanel").then((m) => ({
    default: m.WlLicensingPanel,
  })),
);
import { ADMIN_GROUPS, findAdminSection } from "@/components/admin/adminSections";
import { useGlobalAdminAccess } from "@/components/GlobalAdminAccess";
import { ADMIN_TIER_LABEL, ADMIN_TIER_CAPABILITIES, ADMIN_TIER_DESCRIPTION, canAccessAdminSection, lockedSectionsFor, type AdminTier } from "@/lib/adminTiers";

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
  const access = useGlobalAdminAccess();
  const tier: AdminTier = access.data?.admin_tier ?? "basic";
  const visibleGroups = ADMIN_GROUPS.map((g) => ({
    ...g,
    sections: g.sections.filter((s) => canAccessAdminSection(tier, s.key)),
  })).filter((g) => g.sections.length > 0);
  const requested = findAdminSection(section)?.key ?? "overview";
  const current = canAccessAdminSection(tier, requested) ? requested : "overview";
  const currentDef = findAdminSection(current);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Plataforma · Acesso global</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Central Administrativa</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Gestão global separada da administração de cada empresa: usuários, planos, assinaturas,
            parceiros, operação e publicação.
          </p>
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={{
              backgroundColor: tier === "full" ? "rgba(16,185,129,0.14)" : "rgba(245,158,11,0.14)",
              color: tier === "full" ? "#047857" : "#b45309",
            }}
          >
            {ADMIN_TIER_LABEL[tier]}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 lg:hidden"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            Áreas
          </button>
          <Link to="/" className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
            <ArrowLeft className="h-3.5 w-3.5" />
            Minha empresa
          </Link>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
        <aside
          aria-label="Áreas administrativas"
          className={`${menuOpen ? "block" : "hidden"} lg:block lg:sticky lg:top-4 lg:self-start`}
        >
          <nav className="cf-card p-2 space-y-3 max-h-[calc(100vh-2rem)] overflow-y-auto">
            {visibleGroups.map((group) => {
              const GroupIcon = group.icon;
              return (
                <div key={group.key}>
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
                    <GroupIcon className="h-3 w-3" />
                    {group.label}
                  </p>
                  <ul className="space-y-0.5">
                    {group.sections.map((s) => {
                      const Icon = s.icon;
                      const active = current === s.key;
                      return (
                        <li key={s.key}>
                          <Link
                            to="/administracao/"
                            search={{ section: s.key, page: 1 }}
                            onClick={() => setMenuOpen(false)}
                            className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                              active
                                ? "bg-primary text-primary-foreground font-semibold"
                                : "hover:bg-accent/60"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                            <span className="min-w-0">
                              <span className="block leading-tight">{s.label}</span>
                              {!active ? (
                                <span className="block text-[10px] text-muted-foreground leading-tight">
                                  {s.hint}
                                </span>
                              ) : null}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 space-y-4">
          {currentDef ? (
            <div className="flex items-center gap-2">
              <currentDef.icon className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-lg font-semibold">{currentDef.label}</h2>
              <span className="text-xs text-muted-foreground hidden sm:inline">· {currentDef.hint}</span>
            </div>
          ) : null}
          {tier === "basic" ? (
            <div className="cf-card p-4 space-y-3">
              <div>
                <strong className="block text-sm" style={{ color: "var(--ink)" }}>
                  Acesso básico à configuração da plataforma
                </strong>
                <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
                  {ADMIN_TIER_DESCRIPTION.basic}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg p-3" style={{ backgroundColor: "var(--card-2)", boxShadow: "inset 0 0 0 1px var(--line)" }}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--good)" }}>
                    Liberado no seu acesso
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs" style={{ color: "var(--ink-2)" }}>
                    {ADMIN_TIER_CAPABILITIES.basic.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg p-3" style={{ backgroundColor: "var(--card-2)", boxShadow: "inset 0 0 0 1px var(--line)" }}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--warn)" }}>
                    Exclusivo do plano White Label
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs" style={{ color: "var(--ink-2)" }}>
                    {ADMIN_TIER_CAPABILITIES.full.slice(1).map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                  <p className="text-[11px] mt-2" style={{ color: "var(--ink-3)" }}>
                    {lockedSectionsFor(tier).length} seções bloqueadas neste nível.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
          {!canAccessAdminSection(tier, requested) ? (
            <section className="cf-card p-6 space-y-3">
              <h2 className="text-lg font-bold">Seção disponível apenas no plano White Label</h2>
              <p className="text-sm" style={{ color: "var(--ink-2)" }}>
                A seção “{findAdminSection(requested)?.label ?? requested}” faz parte das
                configurações avançadas da plataforma. Contrate ou ative a licença White Label para
                liberar todas as configurações.
              </p>
              <div className="grid gap-2 sm:grid-cols-2 text-xs" style={{ color: "var(--ink-2)" }}>
                {ADMIN_TIER_CAPABILITIES.full.map((item) => (
                  <p key={item} className="inline-flex items-start gap-1.5">
                    <span aria-hidden="true" style={{ color: "var(--good)" }}>✓</span>
                    {item}
                  </p>
                ))}
              </div>
              <Link to="/assinatura" className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5">
                Ver planos e ativar White Label
              </Link>
            </section>
          ) : (
            <LazyBoundary label="Carregando seção administrativa...">
              <AdminSectionContent current={current} page={page} />
            </LazyBoundary>
          )}
        </main>
      </div>
    </div>
  );
}

function AdminSectionContent({ current, page }: { current: string; page: number }) {
  if (current === "overview")
    return (
      <>
        <AdminGlobalDashboard />
        <Overview />
      </>
    );
  if (current === "users") return <AdminUsersPanel />;
  if (current === "companies") return <AdminCompaniesPanel />;
  if (current === "plans") return <AdminFeaturesPanel />;
  if (current === "subscriptions") return <AdminSubscriptionsPanel />;
  if (current === "finance") return <AdminPlatformFinancePanel />;
  if (current === "whitelabel") return <AdminWhiteLabelPanel />;
  if (current === "wlmodules") return <WhiteLabelManagerPanel />;
  if (current === "wllicensing") return <WlLicensingPanel />;
  if (current === "opshub") return <AdminOpsHubPanel />;
  if (current === "launch") return <AdminLaunchPanel />;
  if (current === "finalaudit") return <AdminFinalAuditPanel />;
  if (current === "readiness") return <AdminReadinessPanel />;
  if (current === "validation") return <AdminValidationPanel />;
  if (current === "functional") return <AdminFunctionalTestsPanel />;
  if (current === "diagnostics") return <AdminDiagnosticsPanel />;
  if (current === "access") return <AdminAccessLogs />;
  if (current === "integrations")
    return (
      <section className="cf-card p-6 space-y-4">
        <h2 className="text-xl font-bold">Integrações da plataforma</h2>
        <p className="text-sm text-muted-foreground">
          Configuração global e configurações isoladas por empresa, sem exibir credenciais salvas.
        </p>
        <Link to="/administracao/integracoes/evolution" className="cf-btn-primary inline-flex px-5 py-3">
          Evolution API
        </Link>
      </section>
    );
  if (current === "settings") return <SettingsForm />;
  if (current === "usage") return <Usage />;
  if (current === "ai") return <AdminAiUsagePanel />;
  if (current === "support") return <AdminSupportPanel />;
  if (current === "commercial") return <AdminCommercialPanel />;
  if (current === "campaigns") return <AdminCampaignsPanel />;
  if (current === "messages") return <AdminMessageTemplatesPanel />;
  if (current === "health") return <AdminHealthPanel />;
  if (current === "backup") return <AdminBackupPanel />;
  if (current === "ops") return <AdminOpsPanel />;
  if (current === "seo") return <AdminSeoPanel />;
  if (current === "partners")
    return (
      <div className="space-y-6">
        <AdminPartnersHub />
        <AdminPartnersPanel />
      </div>
    );
  return <AdminCollection section={current} page={page} />;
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
            </section>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <span className="text-sm">
          {q.data?.total ?? 0} registros · Página {page}
        </span>
        {page > 1 && (
          <Link to="/administracao/" search={{ section, page: page - 1 }} className="cf-btn-secondary px-3 py-2">
            Anterior
          </Link>
        )}
        {page * 25 < (q.data?.total ?? 0) && (
          <Link to="/administracao/" search={{ section, page: page + 1 }} className="cf-btn-secondary px-3 py-2">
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
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm space-y-1">
      <span>{label}</span>
      <input {...props} className="cf-input w-full px-3 py-2" />
    </label>
  );
}

function SettingsForm() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => adminRequest<{ support_email: string; platform_notice: string }>("settings"),
  });
  const [draft, setDraft] = useState<{ support_email: string; platform_notice: string } | null>(null);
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
      <p className="text-sm text-muted-foreground">Informações administrativas da plataforma.</p>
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
      <button disabled={m.isPending || q.isPending || q.isError} className="cf-btn-primary px-4 py-2">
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
      <p className="text-sm text-muted-foreground">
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
