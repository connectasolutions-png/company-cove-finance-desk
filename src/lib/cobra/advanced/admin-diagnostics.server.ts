import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";

/**
 * Etapa 40 — Diagnóstico da versão publicada (somente administrador global).
 * Somente leitura: nunca altera dados, nunca expõe valores de segredos
 * (apenas informa se a variável existe) e nunca executa pagamentos ou envios.
 */

type CheckStatus = "ok" | "attention" | "blocked" | "external";

interface DiagCheck {
  key: string;
  area: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

function envPresent(name: string): boolean {
  return String(process.env[name] ?? "").trim().length > 0;
}

function publicEnvPresent(name: string): boolean {
  const meta = import.meta as unknown as { env?: Record<string, unknown> };
  return String(meta.env?.[name] ?? "").trim().length > 0;
}

const REQUIRED_TABLES = [
  "cf_workspaces",
  "cf_workspace_members",
  "cf_clients",
  "cf_charges",
  "cf_contracts",
  "cf_plans",
  "cf_subscriptions",
  "cf_feature_catalog",
  "cf_plan_features",
  "cf_ai_provider_config",
  "cf_prod_validation_runs",
  "cf_controlled_test_runs",
  "cf_release_diagnostics",
];

async function tableCount(admin: SupabaseClient, table: string): Promise<number | null> {
  // Usa "*" porque algumas tabelas do catálogo não têm coluna "id" (ex.: cf_feature_catalog).
  const { count, error } = await admin.from(table).select("*", { count: "exact", head: true });
  if (error) return null;
  return count ?? 0;
}

async function buildChecks(admin: SupabaseClient): Promise<DiagCheck[]> {
  const checks: DiagCheck[] = [];

  checks.push({
    key: "supabase_server_env",
    area: "Supabase",
    label: "Credenciais de servidor do Supabase",
    status: envPresent("SUPABASE_URL") && envPresent("SUPABASE_SERVICE_ROLE_KEY") ? "ok" : "blocked",
    detail:
      envPresent("SUPABASE_URL") && envPresent("SUPABASE_SERVICE_ROLE_KEY")
        ? "URL e chave de serviço presentes no ambiente do servidor."
        : "Variáveis de servidor do Supabase ausentes. Reconecte o Supabase no Lovable Cloud.",
  });

  checks.push({
    key: "supabase_public_env",
    area: "Supabase",
    label: "Credenciais públicas do navegador",
    status:
      publicEnvPresent("VITE_SUPABASE_URL") && publicEnvPresent("VITE_SUPABASE_PUBLISHABLE_KEY")
        ? "ok"
        : "blocked",
    detail:
      publicEnvPresent("VITE_SUPABASE_URL") && publicEnvPresent("VITE_SUPABASE_PUBLISHABLE_KEY")
        ? "URL e chave publicável presentes no bundle do navegador."
        : "Variáveis públicas ausentes: o navegador não conseguirá autenticar nem consultar dados.",
  });

  checks.push({
    key: "public_app_url",
    area: "URLs públicas",
    label: "URL pública oficial (links de e-mail e portal)",
    status: envPresent("PUBLIC_APP_URL") || publicEnvPresent("VITE_SITE_URL") ? "ok" : "attention",
    detail:
      envPresent("PUBLIC_APP_URL") || publicEnvPresent("VITE_SITE_URL")
        ? "Endereço público configurado para links de e-mail, portal e canonical."
        : "PUBLIC_APP_URL/VITE_SITE_URL ausente: links de e-mail e canonical usam o Host da requisição.",
  });

  checks.push({
    key: "cron_secret",
    area: "Cron e automações",
    label: "Segredo do agendador externo",
    status: envPresent("LOVABLE_CRON_SECRET") ? "ok" : "attention",
    detail: envPresent("LOVABLE_CRON_SECRET")
      ? "LOVABLE_CRON_SECRET presente. O agendamento externo precisa ser confirmado no painel do agendador."
      : "LOVABLE_CRON_SECRET ausente: o endpoint de cron responde 500 e a régua automática não roda.",
  });

  checks.push({
    key: "integration_key",
    area: "Integrações",
    label: "Chave de criptografia de credenciais",
    status: envPresent("CF_INTEGRATION_ENCRYPTION_KEY") ? "ok" : "attention",
    detail: envPresent("CF_INTEGRATION_ENCRYPTION_KEY")
      ? "Chave de criptografia presente. Guarde uma cópia em cofre separado do backup do banco."
      : "CF_INTEGRATION_ENCRYPTION_KEY ausente: credenciais de Mercado Pago e Evolution não podem ser decifradas.",
  });

  const missingTables: string[] = [];
  for (const table of REQUIRED_TABLES) {
    const count = await tableCount(admin, table);
    if (count === null) missingTables.push(table);
  }
  checks.push({
    key: "schema_tables",
    area: "Banco de dados",
    label: "Tabelas essenciais da operação",
    status: missingTables.length === 0 ? "ok" : "blocked",
    detail:
      missingTables.length === 0
        ? `${REQUIRED_TABLES.length} tabelas essenciais acessíveis pelo servidor.`
        : `Tabelas inacessíveis ou ausentes: ${missingTables.join(", ")}.`,
  });

  const { data: workspaces } = await admin
    .from("cf_workspaces")
    .select("id, name, created_at")
    .order("created_at", { ascending: false })
    .limit(5);
  checks.push({
    key: "workspaces_recent",
    area: "Banco de dados",
    label: "Empresas cadastradas",
    status: (workspaces ?? []).length > 0 ? "ok" : "attention",
    detail:
      (workspaces ?? []).length > 0
        ? `${(workspaces ?? []).length} empresa(s) mais recentes consultadas com sucesso.`
        : "Nenhuma empresa encontrada: verifique se o ambiente é o mesmo do projeto publicado.",
  });

  const { data: lastRun } = await admin
    .from("cf_prod_validation_runs")
    .select("overall_status, executed_at")
    .order("executed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  checks.push({
    key: "last_validation_run",
    area: "Validação",
    label: "Última execução do checklist de prontidão (Etapa 39)",
    status: lastRun ? "ok" : "attention",
    detail: lastRun
      ? `Última execução em ${String(lastRun.executed_at)} com resultado "${String(lastRun.overall_status)}".`
      : "Nenhuma execução registrada. Rode o checklist em Validação de produção.",
  });

  checks.push({
    key: "external_scheduler",
    area: "Cron e automações",
    label: "Agendador externo confirmado",
    status: "external",
    detail:
      "Não é possível confirmar pelo código se o agendador externo está ativo. Confirme no painel do agendador.",
  });

  checks.push({
    key: "backup_restore",
    area: "Backup e recuperação",
    label: "Restauração testada em ambiente separado",
    status: "external",
    detail:
      "Registros no banco não comprovam backup real. A restauração precisa ser testada em ambiente separado.",
  });

  return checks;
}

function summarize(checks: DiagCheck[]): CheckStatus {
  if (checks.some((c) => c.status === "blocked")) return "blocked";
  if (checks.some((c) => c.status === "attention" || c.status === "external")) return "attention";
  return "ok";
}

export async function handleAdminDiagnostics(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  if (req.method !== "GET") throw new ResponseError("Método não permitido.", 405);
  const action = url.searchParams.get("action") ?? "central-diagnostics";

  if (action === "central-diagnostics-history") {
    const { data, error } = await admin
      .from("cf_release_diagnostics")
      .select("id, environment, app_url, status, summary, executed_at")
      .order("executed_at", { ascending: false })
      .limit(10);
    if (error) throw new ResponseError("Não foi possível consultar o histórico de diagnósticos.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  const checks = await buildChecks(admin);
  const status = summarize(checks);
  const summary = {
    ok: checks.filter((c) => c.status === "ok").length,
    attention: checks.filter((c) => c.status === "attention").length,
    blocked: checks.filter((c) => c.status === "blocked").length,
    external: checks.filter((c) => c.status === "external").length,
  };
  const appUrl = String(process.env["PUBLIC_APP_URL"] ?? "").replace(/\/+$/, "");

  const { data: saved } = await admin
    .from("cf_release_diagnostics")
    .insert({
      environment: "production",
      app_url: appUrl,
      status,
      summary,
      checks,
      executed_by: userId,
    })
    .select("id, executed_at")
    .maybeSingle();

  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: userId,
    action: "release.diagnostics_run",
    details: { status, summary },
  });

  return jsonResponse(req, {
    data: {
      status,
      summary,
      checks,
      executed_at: saved?.executed_at ?? new Date().toISOString(),
      run_id: saved?.id ?? null,
    },
    error: null,
  });
}
