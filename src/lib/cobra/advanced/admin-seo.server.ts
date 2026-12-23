import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";

const WINDOW_DAYS = 30;

interface SeoEventRow {
  event_name: string;
  path: string;
  source: string;
  campaign: string;
  session_id: string;
}

function topEntries(map: Map<string, number>, key: string, limit = 10) {
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, count]) => ({ [key]: value, views: count }));
}

/**
 * Fase 13 — Indicadores agregados de aquisição orgânica e conversão.
 * Somente administradores globais (validação feita em requireGlobalAdmin).
 * Lê apenas eventos anônimos; nenhum dado pessoal é armazenado.
 */
export async function handleAdminSeo(admin: SupabaseClient, req: Request): Promise<Response> {
  const since = new Date(Date.now() - WINDOW_DAYS * 86400_000).toISOString();
  const { data, error } = await admin
    .from("cf_seo_events")
    .select("event_name, path, source, campaign, session_id")
    .gte("created_at", since)
    .limit(20000);
  if (error) {
    return jsonResponse(req, { data: null, error: "Não foi possível carregar as métricas de SEO." }, 500);
  }
  const rows = (data ?? []) as SeoEventRow[];
  const bySource = new Map<string, number>();
  const byPath = new Map<string, number>();
  const byCampaign = new Map<string, number>();
  const sessions = new Set<string>();
  const conversions = {
    signup_started: 0,
    signup_completed: 0,
    trial_started: 0,
    checkout_started: 0,
    purchase_completed: 0,
    cta_click: 0,
  };
  let pageViews = 0;

  for (const row of rows) {
    if (row.session_id) sessions.add(row.session_id);
    if (row.event_name === "page_view") {
      pageViews += 1;
      bySource.set(row.source || "direto", (bySource.get(row.source || "direto") ?? 0) + 1);
      byPath.set(row.path || "/", (byPath.get(row.path || "/") ?? 0) + 1);
      if (row.campaign) byCampaign.set(row.campaign, (byCampaign.get(row.campaign) ?? 0) + 1);
    }
    if (row.event_name in conversions) {
      conversions[row.event_name as keyof typeof conversions] += 1;
    }
  }

  return jsonResponse(req, {
    data: {
      window_days: WINDOW_DAYS,
      page_views: pageViews,
      unique_sessions: sessions.size,
      by_source: topEntries(bySource, "source"),
      by_path: topEntries(byPath, "path"),
      by_campaign: topEntries(byCampaign, "campaign"),
      conversions,
      signup_rate: pageViews > 0 ? conversions.signup_completed / pageViews : 0,
      purchase_rate: pageViews > 0 ? conversions.purchase_completed / pageViews : 0,
    },
    error: null,
  });
}
