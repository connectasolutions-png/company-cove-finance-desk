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

async function handle({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ data: null, error: "Método não permitido." }), {
      status: 405,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const eventName = clean(body["name"], 40);
    if (!ALLOWED_EVENTS.has(eventName)) {
      return new Response(JSON.stringify({ data: null, error: "Evento inválido." }), {
        status: 400,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    const admin = await createAdminClient();
    const sessionId = clean(body["sessionId"], 64);
    // Rate limit simples: no máximo 60 eventos por sessão por hora.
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
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }
    const meta = body["meta"] && typeof body["meta"] === "object" ? body["meta"] : {};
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
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(JSON.stringify({ data: null, error: "Não foi possível registrar o evento." }), {
      status: 500,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
}

export const Route = createFileRoute("/api/public/cf-analytics")({
  server: { handlers: { POST: handle } },
});
