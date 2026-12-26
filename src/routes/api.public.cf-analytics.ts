import { createFileRoute } from "@tanstack/react-router";

const ALLOWED_EVENTS = new Set([
  "page_view",
  "signup_started",
  "signup_completed",
  "trial_started",
  "checkout_started",
  "purchase_completed",
  "cta_click",
]);

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

async function handle({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ data: null, error: "Método não permitido." }), {
      status: 405,
      headers: JSON_HEADERS,
    });
  }
  try {
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    const admin = await createAdminClient();

    // Segurança — rate limit persistente por IP (o sessionId vem do cliente e é falsificável).
    const { checkRateLimitPersistent, rateLimitKey } = await import("@/lib/cobra/rate-limit.server");
    const rl = await checkRateLimitPersistent(admin, rateLimitKey(request, "cf-analytics"), {
      limit: 120,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return new Response(JSON.stringify({ data: { accepted: false }, error: null }), {
        status: 429,
        headers: { ...JSON_HEADERS, "Retry-After": String(rl.retryAfterSeconds) },
      });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const eventName = clean(body["name"], 40);
    if (!ALLOWED_EVENTS.has(eventName)) {
      return new Response(JSON.stringify({ data: null, error: "Evento inválido." }), {
        status: 400,
        headers: JSON_HEADERS,
      });
    }
    const sessionId = clean(body["sessionId"], 64);
    // Limite adicional por sessão: no máximo 60 eventos por hora.
    if (sessionId) {
      const since = new Date(Date.now() - 3600_000).toISOString();
      const { count } = await admin
        .from("cf_seo_events")
        .select("id", { count: "exact", head: true })
        .eq("session_id", sessionId)
        .gte("created_at", since);
      if ((count ?? 0) >= 60) {
        return new Response(JSON.stringify({ data: { accepted: false }, error: null }), {
          status: 200,
          headers: JSON_HEADERS,
        });
      }
    }
    const rawMeta = body["meta"] && typeof body["meta"] === "object" ? body["meta"] : {};
    // Segurança — limita o tamanho do metadado para evitar abuso de armazenamento.
    const metaJson = JSON.stringify(rawMeta);
    const meta = metaJson.length <= 2000 ? rawMeta : {};
    const { error } = await admin.from("cf_seo_events").insert({
      event_name: eventName,
      path: clean(body["path"], 200) || "/",
      referrer_host: clean(body["referrer"], 200),
      source: clean(body["source"], 80) || "direto",
      medium: clean(body["medium"], 80),
      campaign: clean(body["campaign"], 120),
      session_id: sessionId,
      meta,
    });
    if (error) throw error;
    return new Response(JSON.stringify({ data: { accepted: true }, error: null }), {
      status: 200,
      headers: JSON_HEADERS,
    });
  } catch {
    return new Response(JSON.stringify({ data: null, error: "Não foi possível registrar o evento." }), {
      status: 500,
      headers: JSON_HEADERS,
    });
  }
}

export const Route = createFileRoute("/api/public/cf-analytics")({
  server: { handlers: { POST: handle } },
});
