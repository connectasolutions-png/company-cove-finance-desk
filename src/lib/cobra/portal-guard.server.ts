import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Etapa 21 — Proteção do Portal do Cliente.
 * Rate limiting por token (hash) e por IP, com janela deslizante curta, usando
 * a tabela cf_portal_rate_events. Falha aberta: erro de infraestrutura nunca
 * bloqueia o cliente legítimo.
 */

export interface PortalRateRule {
  scope: string;
  limit: number;
  windowSeconds: number;
}

export const PORTAL_RATE_RULES: Record<string, PortalRateRule> = {
  view: { scope: "view", limit: 120, windowSeconds: 60 },
  "generate-pix": { scope: "generate-pix", limit: 10, windowSeconds: 60 },
  "verify-pix": { scope: "verify-pix", limit: 20, windowSeconds: 60 },
  "create-request": { scope: "create-request", limit: 8, windowSeconds: 300 },
  "upload-receipt": { scope: "upload-receipt", limit: 10, windowSeconds: 300 },
  "upload-request-attachment": { scope: "upload-request-attachment", limit: 10, windowSeconds: 300 },
  "request-support": { scope: "request-support", limit: 5, windowSeconds: 600 },
  invalid_token: { scope: "invalid_token", limit: 30, windowSeconds: 300 },
};

export function clientIpFromRequest(req: Request): string {
  // Prioriza cabeçalhos definidos pela borda confiável (não falsificáveis pelo cliente).
  const edge = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "";
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  const first = fwd.split(",")[0]?.trim() ?? "";
  return (edge.trim() || first || "unknown").slice(0, 80);
}

export async function checkPortalRateLimit(
  admin: SupabaseClient,
  input: { key: string; rule: PortalRateRule },
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const { key, rule } = input;
  try {
    const since = new Date(Date.now() - rule.windowSeconds * 1000).toISOString();
    const { count } = await admin
      .from("cf_portal_rate_events")
      .select("id", { count: "exact", head: true })
      .eq("bucket_key", key)
      .eq("scope", rule.scope)
      .gte("created_at", since);
    if ((count ?? 0) >= rule.limit) {
      return { allowed: false, retryAfterSeconds: rule.windowSeconds };
    }
    await admin.from("cf_portal_rate_events").insert({ bucket_key: key, scope: rule.scope });
    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
