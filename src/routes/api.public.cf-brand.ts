import { createFileRoute } from "@tanstack/react-router";

/**
 * Fase 14 — Resolução da marca white label pelo domínio validado.
 * O tenant é determinado exclusivamente pelo cabeçalho Host da requisição
 * (nunca por parâmetro de URL enviado pelo navegador). Só retorna marca
 * quando o domínio está verificado, com propriedade confirmada e SSL emitido.
 */
async function handle({ request }: { request: Request }) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ data: null, error: "Método não permitido." }), {
      status: 405,
      headers,
    });
  }
  try {
    const host = request.headers.get("host") ?? "";
    const { resolveBrandForHost } = await import("@/lib/cobra/advanced/partner.server");
    const brand = await resolveBrandForHost(host);
    return new Response(JSON.stringify({ data: brand, error: null }), { status: 200, headers });
  } catch {
    return new Response(JSON.stringify({ data: null, error: null }), { status: 200, headers });
  }
}

export const Route = createFileRoute("/api/public/cf-brand")({
  server: { handlers: { GET: handle } },
});
