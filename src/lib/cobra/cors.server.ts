/**
 * CORS restritivo da API interna.
 * Só libera a própria origem do site (e o domínio público configurado).
 * Localhost é aceito apenas fora de produção, para desenvolvimento.
 */
function isProduction(): boolean {
  return typeof process !== "undefined" && process.env?.["NODE_ENV"] === "production";
}

function allowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(req.url).origin);
  } catch {
    // URL inválida: segue sem origem própria
  }
  if (typeof process !== "undefined") {
    for (const key of ["PUBLIC_APP_URL", "SITE_URL", "VITE_SITE_URL"]) {
      const value = process.env?.[key];
      if (!value) continue;
      try {
        allowed.add(new URL(value).origin);
      } catch {
        // valor inválido é ignorado
      }
    }
  }
  return allowed;
}

function isLocalhostOrigin(origin: string): boolean {
  return origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:");
}

export function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowed = allowedOrigins(req);
  const isAllowed =
    Boolean(origin) &&
    (allowed.has(origin) || (!isProduction() && isLocalhostOrigin(origin)));

  let fallback = "";
  try {
    fallback = new URL(req.url).origin;
  } catch {
    fallback = "";
  }

  return {
    "Access-Control-Allow-Origin": isAllowed ? origin : fallback,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-idempotency-key, x-webhook-secret",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export function jsonResponse(
  req: Request,
  body: { data: unknown; error: string | null; [key: string]: unknown },
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  return null;
}
