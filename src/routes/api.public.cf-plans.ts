import { createFileRoute } from "@tanstack/react-router";

/**
 * Etapa 34 — Matriz pública de recursos por plano.
 * Fonte única: catálogo central (cf_feature_catalog) + matriz por plano (cf_plan_features)
 * da Etapa 33. Retorna apenas recursos ativos e o estado por plano (incluído ou
 * mediante liberação administrativa). Nunca expõe overrides de empresas, justificativas
 * ou configurações internas.
 */
const PLAN_SLUGS = ["gratuito", "basico", "pro", "business", "vitalicio"] as const;

async function handle({ request }: { request: Request }) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=60",
  };
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ data: null, error: "Método não permitido." }), {
      status: 405,
      headers,
    });
  }
  try {
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    const admin = await createAdminClient();
    const [catalogRes, matrixRes, plansRes] = await Promise.all([
      admin
        .from("cf_feature_catalog")
        .select("feature_key, label, description, is_active, is_special, sort_order")
        .order("sort_order", { ascending: true }),
      admin.from("cf_plan_features").select("plan_slug, feature_key, state"),
      admin
        .from("cf_platform_plans")
        .select(
          "slug, name, description, monthly_price_cents, billing_type, trial_days, member_limit, client_limit, charge_limit, monthly_message_limit, is_unlimited, active, max_whatsapp_instances, allow_own_evolution, allow_custom_domain, allow_white_label, ai_limit_month, sort_order",
        )
        .eq("active", true)
        .order("sort_order", { ascending: true }),
    ]);
    const catalogRows = (catalogRes.data ?? []) as Array<Record<string, unknown>>;
    const matrixRows = (matrixRes.data ?? []) as Array<Record<string, unknown>>;
    const activeKeys = new Set<string>();
    const catalog: Array<{ key: string; label: string; description: string; special: boolean }> = [];
    for (const row of catalogRows) {
      if (row["is_active"] === false) continue;
      const key = String(row["feature_key"] ?? "");
      if (!key) continue;
      activeKeys.add(key);
      catalog.push({
        key,
        label: String(row["label"] ?? ""),
        description: String(row["description"] ?? ""),
        special: row["is_special"] === true,
      });
    }
    const plans: Record<string, { included: string[]; admin_only: string[] }> = {};
    for (const slug of PLAN_SLUGS) plans[slug] = { included: [], admin_only: [] };
    for (const row of matrixRows) {
      const slug = String(row["plan_slug"] ?? "");
      const key = String(row["feature_key"] ?? "");
      const state = String(row["state"] ?? "");
      if (!plans[slug] || !activeKeys.has(key)) continue;
      if (state === "included") plans[slug].included.push(key);
      else if (state === "admin_only") plans[slug].admin_only.push(key);
    }
    const configured = activeKeys.size > 0 && matrixRows.length > 0;
    // Etapa 67 — fonte única de planos: a página inicial, o checkout e a administração
    // leem os mesmos valores cadastrados em cf_platform_plans.
    const officialPlans = ((plansRes.data ?? []) as Array<Record<string, unknown>>).map((p) => ({
      slug: String(p["slug"] ?? ""),
      name: String(p["name"] ?? ""),
      description: String(p["description"] ?? ""),
      price_cents: Number(p["monthly_price_cents"] ?? 0),
      billing_type: String(p["billing_type"] ?? "monthly"),
      trial_days: Number(p["trial_days"] ?? 0),
      member_limit: p["member_limit"] === null ? null : Number(p["member_limit"]),
      client_limit: p["client_limit"] === null ? null : Number(p["client_limit"]),
      charge_limit: p["charge_limit"] === null ? null : Number(p["charge_limit"]),
      message_limit: p["monthly_message_limit"] === null ? null : Number(p["monthly_message_limit"]),
      is_unlimited: p["is_unlimited"] === true,
      max_whatsapp_instances: Number(p["max_whatsapp_instances"] ?? 1),
      allow_own_evolution: p["allow_own_evolution"] === true,
      allow_custom_domain: p["allow_custom_domain"] === true,
      allow_white_label: p["allow_white_label"] === true,
      ai_limit_month: Number(p["ai_limit_month"] ?? 0),
    }));
    return new Response(JSON.stringify({ data: { configured, plans, catalog, official_plans: officialPlans }, error: null }), {
      status: 200,
      headers,
    });
  } catch {
    return new Response(JSON.stringify({ data: null, error: null }), { status: 200, headers });
  }
}

export const Route = createFileRoute("/api/public/cf-plans")({
  server: { handlers: { GET: handle } },
});
