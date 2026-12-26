import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { OFFICIAL_PLANS } from "@/lib/plans";
import { FEATURE_CATALOG, OFFICIAL_PLAN_SLUGS } from "@/lib/features";
import { worstValidationStatus, type ValidationStatus } from "./validation-types";

/**
 * Etapa 46 — Testes funcionais de ponta a ponta (somente administrador global).
 * As verificações de banco são executadas de verdade (planos, matriz, RLS, isolamento,
 * tokens do portal, assinaturas). Fluxos que dependem de sessão real de cada perfil são
 * classificados como "parcial" com a evidência de código e de dados, nunca como aprovados
 * sem execução. Nenhuma operação destrutiva, nenhum pagamento e nenhum envio real.
 */

export interface FunctionalItem {
  module: string;
  scenario: string;
  expected: string;
  found: string;
  evidence: Record<string, unknown>;
  status: ValidationStatus;
  fix: string;
}

export interface FunctionalPayload {
  generated_at: string;
  run_id: string | null;
  executed_at: string | null;
  overall: ValidationStatus;
  summary: { total: number; counts: Record<ValidationStatus, number> };
  items: FunctionalItem[];
  probe: Record<string, unknown>;
  history: Array<{ id: string; overall_status: ValidationStatus; executed_at: string }>;
}

function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function summarize(items: FunctionalItem[]) {
  const counts: Record<ValidationStatus, number> = {
    approved: 0,
    reproved: 0,
    partial: 0,
    external_pending: 0,
    not_tested: 0,
  };
  for (const i of items) counts[i.status] += 1;
  return { total: items.length, counts };
}

async function loadProbe(admin: SupabaseClient): Promise<Record<string, unknown>> {
  const { data, error } = await admin.rpc("cf_functional_isolation_probe");
  if (error || !data) return { error: "probe_unavailable" };
  return rec(data);
}

async function checkOfficialPlans(admin: SupabaseClient): Promise<FunctionalItem> {
  const { data, error } = await admin
    .from("cf_platform_plans")
    .select("slug, name, monthly_price_cents, billing_type, trial_days, member_limit, client_limit, charge_limit, monthly_message_limit, is_unlimited, active")
    .in("slug", [...OFFICIAL_PLAN_SLUGS]);
  if (error) {
    return {
      module: "Planos e checkout",
      scenario: "Cinco planos oficiais preservados (preço, trial, limites e tipo de cobrança)",
      expected: "Gratuito R$ 0 (trial 7 dias), Básico R$ 29,90, Pro R$ 39,90, Business R$ 69,90, Vitalício R$ 99,90 único",
      found: "Não foi possível consultar cf_platform_plans.",
      evidence: { error: true },
      status: "not_tested",
      fix: "Verificar acesso do backend à tabela de planos.",
    };
  }
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const bySlug = new Map(rows.map((r) => [String(r["slug"]), r]));
  const divergences: string[] = [];
  for (const plan of OFFICIAL_PLANS) {
    const row = bySlug.get(plan.slug);
    if (!row) {
      divergences.push(`${plan.slug}: ausente`);
      continue;
    }
    if (num(row["monthly_price_cents"]) !== plan.priceCents)
      divergences.push(`${plan.slug}: preço ${num(row["monthly_price_cents"])} != ${plan.priceCents}`);
    if (String(row["billing_type"] ?? "") !== plan.billingType)
      divergences.push(`${plan.slug}: cobrança ${String(row["billing_type"])} != ${plan.billingType}`);
    if (plan.slug === "gratuito" && num(row["trial_days"]) !== plan.trialDays)
      divergences.push(`gratuito: trial ${num(row["trial_days"])} != ${plan.trialDays}`);
    if (plan.slug === "vitalicio" && row["is_unlimited"] !== true)
      divergences.push("vitalicio: não está ilimitado");
    if (row["active"] === false) divergences.push(`${plan.slug}: inativo`);
  }
  return {
    module: "Planos e checkout",
    scenario: "Cinco planos oficiais preservados (preço, trial, limites e tipo de cobrança)",
    expected: "Gratuito R$ 0 (trial 7 dias), Básico R$ 29,90, Pro R$ 39,90, Business R$ 69,90, Vitalício R$ 99,90 único",
    found: divergences.length === 0 ? "Os 5 planos conferem com a tabela oficial." : divergences.join("; "),
    evidence: { plans_found: rows.length, divergences },
    status: divergences.length === 0 ? "approved" : "reproved",
    fix: divergences.length === 0 ? "" : "Corrigir divergência na tabela de planos sem alterar valores comerciais.",
  };
}

async function checkFeatureMatrix(admin: SupabaseClient, probe: Record<string, unknown>): Promise<FunctionalItem[]> {
  const [catalogRes, planFeaturesRes] = await Promise.all([
    admin.from("cf_feature_catalog").select("feature_key, is_active"),
    admin.from("cf_plan_features").select("plan_slug, feature_key, state"),
  ]);
  const catalogKeys = new Set(
    ((catalogRes.data ?? []) as Array<Record<string, unknown>>).map((r) => String(r["feature_key"])),
  );
  const missingInCatalog = FEATURE_CATALOG.filter((f) => !catalogKeys.has(f.key)).map((f) => f.key);
  const gaps = num(probe["plan_matrix_gaps"]);
  const matrixItem: FunctionalItem = {
    module: "Administrador geral",
    scenario: "Matriz central de recursos completa (catálogo x planos oficiais)",
    expected: "Todos os recursos do catálogo ativos e presentes nos 5 planos, sem lacunas",
    found:
      missingInCatalog.length === 0 && gaps === 0
        ? `Catálogo com ${catalogKeys.size} recursos e nenhuma lacuna na matriz dos planos.`
        : `Recursos fora do catálogo: ${missingInCatalog.length}; lacunas na matriz: ${gaps}.`,
    evidence: {
      catalog_size: catalogKeys.size,
      code_catalog_size: FEATURE_CATALOG.length,
      missing_in_catalog: missingInCatalog.slice(0, 20),
      plan_matrix_gaps: gaps,
      plan_feature_rows: (planFeaturesRes.data ?? []).length,
    },
    status: missingInCatalog.length === 0 && gaps === 0 ? "approved" : "reproved",
    fix: missingInCatalog.length === 0 && gaps === 0 ? "" : "Executar a sincronização da matriz (migração da Etapa 33/43).",
  };
  const specialKeys = FEATURE_CATALOG.filter((f) => f.special).map((f) => f.key);
  const specialItem: FunctionalItem = {
    module: "Parceiros e sub-revendedores",
    scenario: "Recursos especiais (White Label, revenda, comissões, repasses) não liberados por suposição",
    expected: "Recursos especiais exigem autorização expressa do administrador geral (admin_only ou override)",
    found: `${specialKeys.length} recursos especiais no catálogo; liberação avaliada no servidor por assertFeature/assertPartnerFeature.`,
    evidence: { special_keys: specialKeys },
    status: "partial",
    fix: "Validação de código concluída; confirmar em sessão real de parceiro sem liberação (retorno 402/403).",
  };
  return [matrixItem, specialItem];
}

function isolationItems(probe: Record<string, unknown>): FunctionalItem[] {
  const cross = rec(probe["cross_tenant"]);
  const crossTotal = Object.values(cross).reduce<number>((acc, v) => acc + num(v), 0);
  const rlsDisabled = Array.isArray(probe["rls_disabled_tables"]) ? (probe["rls_disabled_tables"] as unknown[]) : [];
  const lifetimeRec = num(probe["lifetime_with_recurrence"]);
  const items: FunctionalItem[] = [
    {
      module: "Segurança e isolamento",
      scenario: "RLS habilitada em todas as tabelas cf_*",
      expected: "Nenhuma tabela cf_* sem Row Level Security",
      found: rlsDisabled.length === 0 ? "Todas as tabelas cf_* com RLS habilitada." : `Tabelas sem RLS: ${rlsDisabled.join(", ")}`,
      evidence: { rls_disabled_tables: rlsDisabled },
      status: rlsDisabled.length === 0 ? "approved" : "reproved",
      fix: rlsDisabled.length === 0 ? "" : "Habilitar RLS e criar policies por empresa nas tabelas listadas.",
    },
    {
      module: "Segurança e isolamento",
      scenario: "Referências cruzadas entre empresas (cobrança/cliente, contrato/cliente, pagamento/cobrança, portal/cliente, permissões órfãs, comissões fora da carteira)",
      expected: "Zero registros vinculando dados de empresas diferentes",
      found: crossTotal === 0 ? "Nenhuma referência cruzada encontrada." : `${crossTotal} inconsistências encontradas.`,
      evidence: cross,
      status: crossTotal === 0 ? "approved" : "reproved",
      fix: crossTotal === 0 ? "" : "Corrigir os vínculos apontados antes de liberar o ambiente.",
    },
    {
      module: "Planos e checkout",
      scenario: "Plano Vitalício sem cobrança recorrente",
      expected: "Assinaturas lifetime sem next_due_at e sem ends_at",
      found: lifetimeRec === 0 ? "Nenhuma assinatura vitalícia com recorrência." : `${lifetimeRec} assinaturas vitalícias com recorrência.`,
      evidence: { lifetime_with_recurrence: lifetimeRec, lifetime_subscriptions: num(probe["lifetime_subscriptions"]) },
      status: lifetimeRec === 0 ? "approved" : "reproved",
      fix: lifetimeRec === 0 ? "" : "Aplicar a normalização da Etapa 43 (trigger cf_enforce_lifetime_no_recurrence).",
    },
    {
      module: "Segurança e isolamento",
      scenario: "Usuários inativos, empresas suspensas, assinaturas vencidas e overrides expirados",
      expected: "Bloqueio no servidor (requireAuthContext, loadWorkspaceFeatureContext e subscriptionBlockReason)",
      found: `Inativos: ${num(probe["inactive_members"])}; suspensas: ${num(probe["suspended_workspaces"])}; vencidas: ${num(probe["monthly_overdue_subscriptions"])}; overrides expirados: ${num(probe["expired_overrides"])}; overrides ativos: ${num(probe["active_overrides"])}.`,
      evidence: {
        inactive_members: num(probe["inactive_members"]),
        suspended_workspaces: num(probe["suspended_workspaces"]),
        monthly_overdue_subscriptions: num(probe["monthly_overdue_subscriptions"]),
        expired_overrides: num(probe["expired_overrides"]),
        active_overrides: num(probe["active_overrides"]),
      },
      status: "partial",
      fix: "Regras verificadas no código e nos dados; confirmar com sessão real de usuário inativo e empresa suspensa (HTTP 403).",
    },
  ];
  return items;
}

function portalItems(probe: Record<string, unknown>): FunctionalItem[] {
  return [
    {
      module: "Cliente final",
      scenario: "Portal do Cliente: acesso por token, expiração e revogação",
      expected: "Token expirado ou revogado retorna 401; ações sensíveis com rate limit",
      found: `Tokens ativos: ${num(probe["active_portal_tokens"])}; expirados: ${num(probe["expired_portal_tokens"])}; revogados: ${num(probe["revoked_portal_tokens"])}.`,
      evidence: {
        active_portal_tokens: num(probe["active_portal_tokens"]),
        expired_portal_tokens: num(probe["expired_portal_tokens"]),
        revoked_portal_tokens: num(probe["revoked_portal_tokens"]),
      },
      status: "partial",
      fix: "Verificação de código concluída (resolvePortalToken + portal-guard); confirmar com token expirado real (HTTP 401).",
    },
    {
      module: "Cliente final",
      scenario: "Portal do Cliente: cobranças, pagamentos, contratos, comprovantes, solicitações e atendimento controlados pela matriz",
      expected: "Recurso não habilitado não expõe dados nem ações (portal_basic, portal_charges, portal_payments, portal_contracts, portal_receipts, portal_support, portal_discount_requests, portal_due_date_requests, portal_installment_requests)",
      found: "Filtros por recurso aplicados no GET e validação por tipo de solicitação no create-request (Etapa 43).",
      evidence: {
        portal_features: FEATURE_CATALOG.filter((f) => f.key.startsWith("portal_")).map((f) => f.key),
      },
      status: "partial",
      fix: "Confirmar em sessão real de portal com plano sem o recurso (HTTP 403).",
    },
  ];
}

function employeeItems(probe: Record<string, unknown>): FunctionalItem[] {
  return [
    {
      module: "Funcionário",
      scenario: "Permissões individuais por módulo e ação (view/create/edit/delete/approve)",
      expected: "Perfil sem permissão recebe 403 mesmo acessando URL ou endpoint diretamente",
      found: `Permissões individuais de negação ativas: ${num(probe["denied_member_permissions"])}. Endpoints de leitura e escrita da API interna passaram a exigir permissão de módulo (assertCan) e perfil restrito não executa ações administrativas.`,
      evidence: { denied_member_permissions: num(probe["denied_member_permissions"]) },
      status: "partial",
      fix: "Correção aplicada no servidor (cf-api.server.ts e supabase.server.ts); confirmar com sessão real de funcionário restrito (HTTP 403).",
    },
  ];
}

function partnerItems(probe: Record<string, unknown>): FunctionalItem[] {
  const cross = rec(probe["cross_tenant"]);
  const outside = num(cross["partner_commissions_outside_portfolio"]);
  return [
    {
      module: "Parceiros e sub-revendedores",
      scenario: "Comissões restritas à carteira do parceiro e recursos do painel controlados pela matriz",
      expected: "Nenhuma comissão fora da carteira; painel, repasses, marca, domínios, ofertas e sub-revenda exigem recurso habilitado",
      found: outside === 0 ? "Nenhuma comissão fora da carteira do parceiro." : `${outside} comissões fora da carteira.`,
      evidence: { partner_commissions_outside_portfolio: outside },
      status: outside === 0 ? "partial" : "reproved",
      fix: outside === 0 ? "Confirmar em sessão real de parceiro sem recurso liberado (HTTP 402/403)." : "Revisar vínculo das comissões com cf_partner_workspaces.",
    },
  ];
}

function automatedItems(): FunctionalItem[] {
  return [
    {
      module: "Testes automatizados",
      scenario: "TypeScript, ESLint, Build e Vitest",
      expected: "Execução real no ambiente local/CI sem erros",
      found: "Execução não disponível neste ambiente de servidor; o workflow .github/workflows/ci.yml executa typecheck, lint, build e vitest.",
      evidence: { runner: "ci.yml", executed_here: false },
      status: "not_tested",
      fix: "Executar localmente (tsc --noEmit, eslint, vite build, vitest run) ou acompanhar o workflow de CI.",
    },
    {
      module: "Testes automatizados",
      scenario: "Testes de endpoints e RLS com sessões reais dos cinco perfis",
      expected: "Cobertura de login, CRUD, portal, parceiro e checkout com usuários de teste",
      found: "Depende de usuários de teste e sessões reais; não executado neste ambiente.",
      evidence: { executed_here: false },
      status: "external_pending",
      fix: "Executar roteiro de homologação com usuários de teste em ambiente separado.",
    },
  ];
}

export async function buildFunctionalItems(admin: SupabaseClient): Promise<{
  items: FunctionalItem[];
  probe: Record<string, unknown>;
}> {
  const probe = await loadProbe(admin);
  const [plans, matrix] = await Promise.all([checkOfficialPlans(admin), checkFeatureMatrix(admin, probe)]);
  const items: FunctionalItem[] = [
    plans,
    ...matrix,
    ...isolationItems(probe),
    ...employeeItems(probe),
    ...portalItems(probe),
    ...partnerItems(probe),
    ...automatedItems(),
  ];
  return { items, probe };
}

async function loadHistory(admin: SupabaseClient) {
  const { data } = await admin
    .from("cf_functional_test_runs")
    .select("id, overall_status, executed_at")
    .order("executed_at", { ascending: false })
    .limit(10);
  return (data ?? []) as Array<{ id: string; overall_status: ValidationStatus; executed_at: string }>;
}

export async function loadFunctionalPayload(admin: SupabaseClient): Promise<FunctionalPayload> {
  const { items, probe } = await buildFunctionalItems(admin);
  const history = await loadHistory(admin);
  const latest = history[0] ?? null;
  return {
    generated_at: new Date().toISOString(),
    run_id: latest?.id ?? null,
    executed_at: latest?.executed_at ?? null,
    overall: worstValidationStatus(items.map((i) => i.status)),
    summary: summarize(items),
    items,
    probe,
    history,
  };
}

export async function handleAdminFunctional(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-functional";

  if (req.method === "GET" && action === "central-functional") {
    return jsonResponse(req, { data: await loadFunctionalPayload(admin), error: null });
  }

  if (req.method === "POST" && action === "central-functional-run") {
    const { items, probe } = await buildFunctionalItems(admin);
    const summary = summarize(items);
    const overall = worstValidationStatus(items.map((i) => i.status));
    const { data: run, error } = await admin
      .from("cf_functional_test_runs")
      .insert({ scope: "platform", overall_status: overall, summary, executed_by: userId })
      .select("id, executed_at")
      .single();
    if (error || !run) throw new ResponseError("Não foi possível registrar a execução dos testes funcionais.", 500);
    const rows = items.map((i, idx) => ({
      run_id: run.id,
      module: i.module,
      scenario: i.scenario,
      expected: i.expected,
      found: i.found.slice(0, 2000),
      evidence: i.evidence,
      status: i.status,
      fix: i.fix.slice(0, 1000),
      sort_order: idx,
    }));
    if (rows.length) await admin.from("cf_functional_test_items").insert(rows);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "functional_tests.run",
      details: { overall, summary, run_id: run.id },
    });
    const payload = await loadFunctionalPayload(admin);
    return jsonResponse(req, { data: { ...payload, probe }, error: null });
  }

  throw new ResponseError("Operação de testes funcionais inválida.", 400);
}
