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
  server: { handlers: { GET: handle } },
});
