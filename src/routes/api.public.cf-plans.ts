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
    const [catalogRes, matrixRes] = await Promise.all([
      admin
        .from("cf_feature_catalog")
        .select("feature_key, label, description, is_active, is_special, sort_order")
        .order("sort_order", { ascending: true }),
      admin.from("cf_plan_features").select("plan_slug, feature_key, state"),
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
    return new Response(JSON.stringify({ data: { configured, plans, catalog }, error: null }), {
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
