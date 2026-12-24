import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";

/**
 * Etapa 41 — Administração global do consumo de Inteligência Artificial.
 * Somente administrador global (validado em cf-admin.server.ts).
 * Exibe consumo por empresa, por funcionalidade, provedor, requisições, tokens,
 * custo estimado, erros, limites e histórico. Nunca expõe chaves de API.
 */

const DAY = 86400_000;

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function monthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

interface UsageRow {
  workspace_id: string;
  feature: string;
  provider: string;
  model: string;
  status: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_cents: number;
  latency_ms: number;
  error_message: string;
  created_at: string;
}

async function loadUsage(admin: SupabaseClient, sinceIso: string): Promise<UsageRow[]> {
  const { data } = await admin
    .from("cf_ai_usage_logs")
    .select(
      "workspace_id, feature, provider, model, status, prompt_tokens, completion_tokens, total_tokens, estimated_cost_cents, latency_ms, error_message, created_at",
    )
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(5000);
  return (data ?? []) as UsageRow[];
}

async function loadWorkspaceNames(admin: SupabaseClient): Promise<Map<string, string>> {
  const { data } = await admin.from("cf_workspaces").select("id, name").limit(5000);
  const map = new Map<string, string>();
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    map.set(String(row["id"]), String(row["name"] ?? "Empresa"));
  }
  return map;
}

async function loadConfigs(admin: SupabaseClient): Promise<Map<string, Record<string, unknown>>> {
  const { data } = await admin
    .from("cf_ai_provider_config")
    .select(
      "workspace_id, enabled, provider, model, monthly_request_limit, cache_ttl_minutes, consent_granted, generative_assistant_enabled, whatsapp_agent_enabled, feature_limits, last_verified_at, last_verified_status",
    )
    .limit(5000);
  const map = new Map<string, Record<string, unknown>>();
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    map.set(String(row["workspace_id"]), row);
  }
  return map;
}

export async function handleAdminAi(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  _userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-ai-usage";
  if (req.method !== "GET") throw new ResponseError("Método não permitido.", 405);

  if (action === "central-ai-usage") {
    const days = Math.max(1, Math.min(90, Math.round(num(url.searchParams.get("days")) || 30)));
    const since = new Date(Date.now() - days * DAY).toISOString();
    const monthStart = monthStartIso();
    const [rows, names, configs] = await Promise.all([
      loadUsage(admin, since),
      loadWorkspaceNames(admin),
      loadConfigs(admin),
    ]);

    const byWorkspace = new Map<
      string,
      {
        workspace_id: string;
        workspace_name: string;
        requests: number;
        cached: number;
        errors: number;
        blocked: number;
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
        estimated_cost_cents: number;
        month_requests: number;
        monthly_limit: number;
        provider: string;
        model: string;
        enabled: boolean;
        consent_granted: boolean;
        last_activity_at: string;
      }
    >();
    const byFeature = new Map<
      string,
      { feature: string; requests: number; errors: number; total_tokens: number; estimated_cost_cents: number }
    >();
    const byProvider = new Map<string, { provider: string; requests: number; total_tokens: number; estimated_cost_cents: number }>();
    const byStatus = new Map<string, number>();

    for (const r of rows) {
      const wsId = String(r.workspace_id);
      const cfg = configs.get(wsId);
      const entry =
        byWorkspace.get(wsId) ??
        {
          workspace_id: wsId,
          workspace_name: names.get(wsId) ?? "Empresa",
          requests: 0,
          cached: 0,
          errors: 0,
          blocked: 0,
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
          estimated_cost_cents: 0,
          month_requests: 0,
          monthly_limit: num(cfg?.["monthly_request_limit"]),
          provider: String(cfg?.["provider"] ?? r.provider ?? ""),
          model: String(cfg?.["model"] ?? r.model ?? ""),
          enabled: cfg?.["enabled"] === true,
          consent_granted: cfg?.["consent_granted"] === true,
          last_activity_at: String(r.created_at),
        };
      const status = String(r.status);
      if (status === "ok") entry.requests += 1;
      else if (status === "cached") entry.cached += 1;
      else if (status === "error") entry.errors += 1;
      else entry.blocked += 1;
      if (String(r.created_at) >= monthStart && status === "ok") entry.month_requests += 1;
      entry.prompt_tokens += num(r.prompt_tokens);
      entry.completion_tokens += num(r.completion_tokens);
      entry.total_tokens += num(r.total_tokens) || num(r.prompt_tokens) + num(r.completion_tokens);
      entry.estimated_cost_cents += num(r.estimated_cost_cents);
      if (String(r.created_at) > entry.last_activity_at) entry.last_activity_at = String(r.created_at);
      byWorkspace.set(wsId, entry);

      const f = byFeature.get(r.feature) ?? {
        feature: r.feature,
        requests: 0,
        errors: 0,
        total_tokens: 0,
        estimated_cost_cents: 0,
      };
      if (status === "ok") f.requests += 1;
      if (status === "error") f.errors += 1;
      f.total_tokens += num(r.total_tokens) || num(r.prompt_tokens) + num(r.completion_tokens);
      f.estimated_cost_cents += num(r.estimated_cost_cents);
      byFeature.set(r.feature, f);

      const p = byProvider.get(r.provider) ?? {
        provider: r.provider,
        requests: 0,
        total_tokens: 0,
        estimated_cost_cents: 0,
      };
      if (status === "ok") p.requests += 1;
      p.total_tokens += num(r.total_tokens) || num(r.prompt_tokens) + num(r.completion_tokens);
      p.estimated_cost_cents += num(r.estimated_cost_cents);
      byProvider.set(r.provider, p);

      byStatus.set(status, (byStatus.get(status) ?? 0) + 1);
    }

    const workspaces = Array.from(byWorkspace.values()).sort(
      (a, b) => b.estimated_cost_cents - a.estimated_cost_cents || b.requests - a.requests,
    );
    const totals = {
      requests: workspaces.reduce((s, w) => s + w.requests, 0),
      cached: workspaces.reduce((s, w) => s + w.cached, 0),
      errors: workspaces.reduce((s, w) => s + w.errors, 0),
      blocked: workspaces.reduce((s, w) => s + w.blocked, 0),
      total_tokens: workspaces.reduce((s, w) => s + w.total_tokens, 0),
      estimated_cost_cents: workspaces.reduce((s, w) => s + w.estimated_cost_cents, 0),
      companies_with_ai: configs.size,
      companies_enabled: Array.from(configs.values()).filter((c) => c["enabled"] === true).length,
      companies_with_consent: Array.from(configs.values()).filter((c) => c["consent_granted"] === true).length,
    };

    return jsonResponse(req, {
      data: {
        generated_at: new Date().toISOString(),
        window_days: days,
        totals,
        workspaces,
        by_feature: Array.from(byFeature.values()).sort((a, b) => b.requests - a.requests),
        by_provider: Array.from(byProvider.values()).sort((a, b) => b.requests - a.requests),
        by_status: Object.fromEntries(byStatus.entries()),
      },
      error: null,
    });
  }

  if (action === "central-ai-usage-detail") {
    const workspaceId = String(url.searchParams.get("workspace_id") ?? "").trim();
    if (!workspaceId) throw new ResponseError("Informe a empresa.", 400);
    const [rows, cfgRes, wsRes] = await Promise.all([
      admin
        .from("cf_ai_usage_logs")
        .select(
          "id, feature, provider, model, status, prompt_tokens, completion_tokens, total_tokens, estimated_cost_cents, latency_ms, error_message, consent_version, created_at",
        )
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(200),
      admin
        .from("cf_ai_provider_config")
        .select(
          "enabled, provider, model, monthly_request_limit, cache_ttl_minutes, consent_granted, consent_granted_at, consent_version, generative_assistant_enabled, whatsapp_agent_enabled, feature_limits, input_cost_per_1m_cents, output_cost_per_1m_cents, last_verified_at, last_verified_status, last_verified_message",
        )
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin.from("cf_workspaces").select("id, name").eq("id", workspaceId).maybeSingle(),
    ]);
    return jsonResponse(req, {
      data: {
        workspace: wsRes.data ?? null,
        config: cfgRes.data ?? null,
        history: rows.data ?? [],
      },
      error: null,
    });
  }

  throw new ResponseError("Recurso de IA administrativo inválido.", 400);
}
