import { createFileRoute } from "@tanstack/react-router";

/**
 * Etapa 64 — Download protegido de arquivos de relatório por token aleatório com validade.
 * O token é único por arquivo, expira em 30 dias e não permite listar nem adivinhar outros arquivos.
 */
async function handle({ request }: { request: Request }) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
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
      },
    });
  } catch {
    return new Response(JSON.stringify({ data: null, error: "Não foi possível baixar o arquivo." }), { status: 500, headers });
  }
}

export const Route = createFileRoute("/api/public/cf-report-file")({
  server: { handlers: { GET: handle } },
});
