/**
 * Rate limiting em memória para a API interna e endpoints públicos.
 * Janela deslizante por chave (usuário autenticado ou IP). Em ambiente serverless
 * cada instância mantém seu próprio contador — suficiente para conter abuso por sessão/IP.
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
}

const buckets = new Map<string, number[]>();
const MAX_KEYS = 5000;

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
    return { allowed: false, limit, remaining: 0, retryAfterSeconds, resetAt: oldest + windowMs };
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
  };
}

/** Monta a chave de limite: usuário autenticado quando disponível, senão IP do cliente. */
export function rateLimitKey(req: Request, scope: string, userId?: string): string {
  if (userId) return `${scope}:user:${userId}`;
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const ip =
    forwarded.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    "unknown";
  return `${scope}:ip:${ip}`;
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    ...(result.allowed ? {} : { "Retry-After": String(result.retryAfterSeconds) }),
  };
}
