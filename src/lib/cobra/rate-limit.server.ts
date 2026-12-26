import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Rate limiting da API interna e endpoints públicos.
 * Etapa 69 — além do contador em memória (fallback), usa contador persistente no banco
 * (função cf_rate_limit_hit) compartilhado entre instâncias serverless, com limite
 * diferente por plano da empresa.
 */
export interface RateLimitOptions {
  /** Máximo de requisições dentro da janela. */
  limit: number;
  /** Tamanho da janela em milissegundos. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
  /** Origem do contador: banco compartilhado ou memória local. */
  source?: "database" | "memory";
}

const buckets = new Map<string, number[]>();
const MAX_KEYS = 5000;

/** Limite de requisições por minuto na API interna conforme o plano contratado. */
export const PLAN_RATE_LIMITS: Record<string, number> = {
  gratuito: 60,
  basico: 180,
  pro: 300,
  business: 600,
  vitalicio: 1200,
};

export function planRateLimit(planSlug: string | null | undefined): number {
  const slug = String(planSlug ?? "").toLowerCase().trim();
  return PLAN_RATE_LIMITS[slug] ?? PLAN_RATE_LIMITS["gratuito"]!;
}

function prune(now: number, windowMs: number, hits: number[]): number[] {
  const cutoff = now - windowMs;
  return hits.filter((t) => t > cutoff);
}

export function checkRateLimit(key: string, options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const windowMs = Math.max(1000, options.windowMs);
  const limit = Math.max(1, options.limit);
  const hits = prune(now, windowMs, buckets.get(key) ?? []);

  if (hits.length >= limit) {
    const oldest = hits[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, hits);
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds,
      resetAt: oldest + windowMs,
      source: "memory",
    };
  }

  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > MAX_KEYS) {
    for (const [k, v] of buckets) {
      if (prune(now, windowMs, v).length === 0) buckets.delete(k);
    }
  }

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - hits.length),
    retryAfterSeconds: 0,
    resetAt: now + windowMs,
    source: "memory",
  };
}

/**
 * Contador persistente no banco (compartilhado entre instâncias).
 * Se a função SQL não existir ou falhar, cai automaticamente para o contador em memória.
 */
export async function checkRateLimitPersistent(
  admin: SupabaseClient | null,
  key: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const windowMs = Math.max(1000, options.windowMs);
  const limit = Math.max(1, options.limit);
  if (admin) {
    try {
      const { data, error } = await admin.rpc("cf_rate_limit_hit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: Math.ceil(windowMs / 1000),
      });
      if (!error && data && typeof data === "object") {
        const row = data as Record<string, unknown>;
        const allowed = row["allowed"] === true;
        const count = Number(row["count"] ?? 0);
        const retryAfterSeconds = Math.max(0, Math.ceil(Number(row["retry_after"] ?? 0)));
        const resetRaw = row["reset_at"] ? Date.parse(String(row["reset_at"])) : NaN;
        return {
          allowed,
          limit,
          remaining: allowed ? Math.max(0, limit - count) : 0,
          retryAfterSeconds: allowed ? 0 : Math.max(1, retryAfterSeconds),
          resetAt: Number.isFinite(resetRaw) ? resetRaw : Date.now() + windowMs,
          source: "database",
        };
      }
    } catch {
      // fallback silencioso para memória
    }
  }
  return checkRateLimit(key, options);
}

/** Descobre o plano da empresa para aplicar o limite correspondente. */
export async function resolveWorkspacePlanSlug(
  admin: SupabaseClient | null,
  workspaceId: string,
): Promise<string> {
  if (!admin || !workspaceId) return "gratuito";
  try {
    const { data } = await admin
      .from("cf_workspace_subscriptions")
      .select("cf_platform_plans(slug)")
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    const plan = (data as Record<string, unknown> | null)?.["cf_platform_plans"] as
      | Record<string, unknown>
      | null
      | undefined;
    return String(plan?.["slug"] ?? "gratuito");
  } catch {
    return "gratuito";
  }
}

/** Monta a chave de limite: usuário autenticado quando disponível, senão IP do cliente. */
export function rateLimitKey(req: Request, scope: string, userId?: string): string {
  if (userId) return `${scope}:user:${userId}`;
  // Prioriza cabeçalhos de borda confiável; x-forwarded-for só como último recurso.
  const edge = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "";
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const ip = edge.trim() || forwarded.split(",")[0]?.trim() || "unknown";
  return `${scope}:ip:${ip}`;
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    ...(result.allowed ? {} : { "Retry-After": String(result.retryAfterSeconds) }),
  };
}
