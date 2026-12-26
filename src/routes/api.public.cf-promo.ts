import { createFileRoute } from "@tanstack/react-router";

/**
 * Etapa 49 — Promoções públicas: banners de campanha ativa, descontos por plano,
 * aviso do programa de indicação e avisos promocionais. Nunca expõe dados pessoais.
 */
async function handle({ request }: { request: Request }) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=30",
  };
  if (request.method === "POST") {
    // Rate limiting por IP para conter abuso em endpoints públicos de indicação.
    // Etapa 72 — contador persistente no banco (compartilhado entre instâncias serverless),
    // com fallback automático para memória caso a função SQL não responda.
    const { checkRateLimitPersistent, rateLimitKey } = await import("@/lib/cobra/rate-limit.server");
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    let rateAdmin: Awaited<ReturnType<typeof createAdminClient>> | null = null;
    try {
      rateAdmin = await createAdminClient();
    } catch {
      rateAdmin = null;
    }
    const rl = await checkRateLimitPersistent(rateAdmin, rateLimitKey(request, "cf-promo"), {
      limit: 60,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return new Response(
        JSON.stringify({ data: null, error: "Muitas requisições. Tente novamente em instantes." }),
        {
          status: 429,
          headers: {
            ...headers,
            "Retry-After": String(rl.retryAfterSeconds),
            "Cache-Control": "no-store",
          },
        },
      );
    }
    // Etapa 50 — registra o visitante que chegou pelo link de indicação (?ref=CODIGO)
    // no início do funil (visitor_identified), sem liberar qualquer recompensa.
    try {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      // Segurança — limita o tamanho dos campos recebidos de visitantes anônimos.
      const code = String(body["code"] ?? "").trim().slice(0, 40);
      const visitorToken = String(body["visitor_token"] ?? "").trim().slice(0, 80);
      const stage = String(body["stage"] ?? "").trim().slice(0, 40);
      const email = String(body["email"] ?? "").trim().slice(0, 160);
      if (!code) {
        return new Response(JSON.stringify({ data: { valid: false }, error: null }), {
          status: 200,
          headers: { ...headers, "Cache-Control": "no-store" },
        });
      }
      const { createAdminClient } = await import("@/lib/cobra/supabase.server");
      const { recordReferralVisitor, markReferralSignupStarted } = await import(
        "@/lib/cobra/advanced/campaigns.server"
      );
      const admin = await createAdminClient();
      if (stage === "signup_started" && email) {
        await markReferralSignupStarted(admin, { code, email, visitorToken });
        return new Response(JSON.stringify({ data: { valid: true, registered: true }, error: null }), {
          status: 200,
          headers: { ...headers, "Cache-Control": "no-store" },
        });
      }
      const result = await recordReferralVisitor(admin, { code, visitorToken });
      return new Response(
        JSON.stringify({ data: { valid: result.valid, registered: result.ok }, error: null }),
        { status: 200, headers: { ...headers, "Cache-Control": "no-store" } },
      );
    } catch {
      return new Response(JSON.stringify({ data: { valid: false }, error: null }), {
        status: 200,
        headers: { ...headers, "Cache-Control": "no-store" },
      });
    }
  }
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ data: null, error: "Método não permitido." }), {
      status: 405,
      headers,
    });
  }
  try {
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    const { loadPublicPromo } = await import("@/lib/cobra/advanced/campaigns.server");
    const admin = await createAdminClient();
    const data = await loadPublicPromo(admin);
    return new Response(JSON.stringify({ data, error: null }), { status: 200, headers });
  } catch {
    return new Response(
      JSON.stringify({
        data: { banners: [], plan_promos: [], referral: { enabled: false }, notices: [] },
        error: null,
      }),
      { status: 200, headers },
    );
  }
}

export const Route = createFileRoute("/api/public/cf-promo")({
  server: { handlers: { GET: handle, POST: handle } },
});
