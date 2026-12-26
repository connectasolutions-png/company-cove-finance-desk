import { createFileRoute } from "@tanstack/react-router";

/**
 * Etapa 64 — Download protegido de arquivos de relatório por token aleatório com validade.
 * O token é único por arquivo, expira em 30 dias e não permite listar nem adivinhar outros arquivos.
 * Segurança: rate limit por IP, allowlist de MIME e download sempre como anexo (nunca renderizado).
 */
const ALLOWED_MIME = new Set([
  "application/pdf",
  "text/csv",
  "text/plain",
  "application/json",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

async function handle({ request }: { request: Request }) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ data: null, error: "Método não permitido." }), { status: 405, headers });
  }
  const url = new URL(request.url);
  const token = (url.searchParams.get("token") ?? "").trim();
  if (!/^[a-f0-9]{32,64}$/.test(token)) {
    return new Response(JSON.stringify({ data: null, error: "Token inválido." }), { status: 400, headers });
  }
  try {
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    const admin = await createAdminClient();

    // Segurança — limita tentativas de adivinhação de token por IP.
    const { checkRateLimitPersistent, rateLimitKey } = await import("@/lib/cobra/rate-limit.server");
    const rl = await checkRateLimitPersistent(admin, rateLimitKey(request, "cf-report-file"), {
      limit: 30,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return new Response(JSON.stringify({ data: null, error: "Muitas tentativas. Aguarde instantes." }), {
        status: 429,
        headers: { ...headers, "Retry-After": String(rl.retryAfterSeconds) },
      });
    }

    const { data: artifact } = await admin
      .from("cf_report_artifacts")
      .select("filename, mime_type, content_text, expires_at")
      .eq("access_token", token)
      .maybeSingle();
    if (!artifact) {
      return new Response(JSON.stringify({ data: null, error: "Arquivo não encontrado." }), { status: 404, headers });
    }
    if (new Date(String(artifact.expires_at)).getTime() < Date.now()) {
      return new Response(JSON.stringify({ data: null, error: "Link expirado. Solicite um novo envio." }), { status: 410, headers });
    }
    const mime = String(artifact.mime_type);
    if (!ALLOWED_MIME.has(mime)) {
      return new Response(JSON.stringify({ data: null, error: "Formato de arquivo não permitido." }), { status: 415, headers });
    }
    const content = String(artifact.content_text);
    let bytes: Uint8Array;
    if (mime.includes("spreadsheetml")) {
      const binary = atob(content);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    } else {
      bytes = new TextEncoder().encode(content);
    }
    return new Response(new Blob([bytes as unknown as BlobPart]), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename="${String(artifact.filename).replace(/[^a-zA-Z0-9._-]/g, "-")}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return new Response(JSON.stringify({ data: null, error: "Não foi possível baixar o arquivo." }), { status: 500, headers });
  }
}

export const Route = createFileRoute("/api/public/cf-report-file")({
  server: { handlers: { GET: handle } },
});
