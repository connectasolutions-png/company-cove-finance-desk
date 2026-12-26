import { createFileRoute } from "@tanstack/react-router";

/**
 * Etapa 69 — Configuração pública do Web Push.
 * Devolve apenas a chave pública VAPID (nunca a privada) para o navegador assinar o push.
 */
async function handle({ request }: { request: Request }) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=300",
  };
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ data: null, error: "Método não permitido." }), {
      status: 405,
      headers,
    });
  }
  try {
    const { getVapidConfig } = await import("@/lib/cobra/push.server");
    const cfg = getVapidConfig();
    return new Response(
      JSON.stringify({
        data: { configured: Boolean(cfg), public_key: cfg?.publicKey ?? "" },
        error: null,
      }),
      { status: 200, headers },
    );
  } catch {
    return new Response(
      JSON.stringify({ data: { configured: false, public_key: "" }, error: null }),
      { status: 200, headers },
    );
  }
}

export const Route = createFileRoute("/api/public/cf-push")({
  server: { handlers: { GET: handle } },
});
