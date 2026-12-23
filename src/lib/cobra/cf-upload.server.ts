import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { requireAuthContext, ResponseError } from "./supabase.server";

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
// Etapa 17: pasta `support` (anexos de atendimento) e `portal-requests` adicionadas
// à allowlist preservando os caminhos antigos (logos, clients, charges, receipts).
export const ALLOWED_FOLDERS = new Set([
  "logos",
  "clients",
  "charges",
  "receipts",
  "support",
  "portal-requests",
]);
const MAX_BYTES = 5 * 1024 * 1024; // 5MB

/** Normaliza a pasta solicitada; qualquer valor fora da allowlist cai em `receipts`. */
export function resolveUploadFolder(raw: unknown): string {
  const folder = String(raw ?? "receipts").toLowerCase();
  return ALLOWED_FOLDERS.has(folder) ? folder : "receipts";
}

/**
 * Etapa 17 — valida que um caminho do bucket privado `cf-media` pertence à pasta
 * da própria empresa e a uma pasta permitida (`<workspaceId>/<pasta>/<arquivo>`).
 * Impede que um anexo aponte para objetos de outra empresa ou use `..`.
 */
export function isWorkspaceScopedPath(rawPath: unknown, workspaceId: string): boolean {
  const path = String(rawPath ?? "").trim();
  if (!path || !workspaceId) return false;
  if (path.startsWith("/") || path.includes("\\") || path.includes("..")) return false;
  const parts = path.split("/");
  if (parts.length < 3) return false;
  if (parts[0] !== workspaceId) return false;
  return ALLOWED_FOLDERS.has(String(parts[1] ?? "").toLowerCase());
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return jsonResponse(req, { data: null, error: "Método não permitido." }, 405);
  }

  try {
    const { auth, admin } = await requireAuthContext(req);
    const formData = await req.formData();
    const file = formData.get("file");
    const folder = resolveUploadFolder(formData.get("folder"));

    if (!(file instanceof File)) {
      return jsonResponse(req, { data: null, error: "Selecione um arquivo para envio." }, 400);
    }

    const ext = ALLOWED_MIME_EXT[file.type];
    if (!ext) {
      return jsonResponse(
        req,
        { data: null, error: "Formato não permitido. Envie PNG, JPG, WEBP ou PDF." },
        400,
      );
    }

    if (file.size > MAX_BYTES) {
      return jsonResponse(req, { data: null, error: "O arquivo excede o limite de 5 MB." }, 400);
    }

    const safeName = `${crypto.randomUUID()}.${ext}`;
    const objectPath = `${auth.workspaceId}/${folder}/${safeName}`;
    const bytes = new Uint8Array(await file.arrayBuffer());

    const { error: uploadErr } = await admin.storage.from("cf-media").upload(objectPath, bytes, {
      contentType: file.type,
      upsert: false,
    });

    if (uploadErr) {
      return jsonResponse(
        req,
        { data: null, error: "Não foi possível enviar o arquivo ao Storage." },
        500,
      );
    }

    const { data: pub, error: signError } = await admin.storage
      .from("cf-media")
      .createSignedUrl(objectPath, 3600);
    if (signError || !pub)
      return jsonResponse(req, { data: null, error: "Não foi possível abrir o arquivo." }, 500);

    return jsonResponse(
      req,
      {
        data: {
          path: objectPath,
          public_url: pub.signedUrl,
          content_type: file.type,
          size: file.size,
        },
        error: null,
      },
      201,
    );
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    return jsonResponse(req, { data: null, error: "Erro ao processar upload de mídia." }, 500);
  }
}
