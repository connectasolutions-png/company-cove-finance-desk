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
export function isChargeReceiptPath(path: string, workspaceId: string, chargeId: string): boolean {
  return !!workspaceId && !!chargeId && path.startsWith(`${workspaceId}/receipts/${chargeId}/`) && !path.includes("..") && !path.includes("\\");
}
export function mediaObjectPath(workspaceId: string, folder: string, filename: string, chargeId: string): string {
  return folder === "receipts" && chargeId ? `${workspaceId}/receipts/${chargeId}/${filename}` : `${workspaceId}/${folder}/${filename}`;
}
const MAX_BYTES = 5 * 1024 * 1024; // 5MB

/**
 * Segurança — valida o tipo real do arquivo pelos bytes iniciais (assinatura mágica),
 * impedindo que um executável/HTML seja enviado disfarçado de imagem ou PDF.
 */
export function detectMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 5) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  // WEBP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  // PDF: "%PDF-"
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }
  return null;
}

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

    const bytes = new Uint8Array(await file.arrayBuffer());
    // Segurança — confere a assinatura real do arquivo antes de gravar no Storage.
    const detected = detectMimeFromBytes(bytes);
    if (!detected || detected !== file.type) {
      return jsonResponse(
        req,
        {
          data: null,
          error: "O conteúdo do arquivo não corresponde ao formato informado. Envie PNG, JPG, WEBP ou PDF válidos.",
        },
        400,
      );
    }

    const safeName = `${crypto.randomUUID()}.${ext}`;
    const chargeId = String(formData.get("charge_id") ?? "");
    if (folder === "receipts" && chargeId) {
      const { data: charge } = await admin.from("cf_charges").select("id").eq("id", chargeId).eq("workspace_id", auth.workspaceId).maybeSingle();
      if (!charge) return jsonResponse(req, { data: null, error: "Selecione uma cobrança válida para anexar o comprovante." }, 400);
    }
    const objectPath = mediaObjectPath(auth.workspaceId, folder, safeName, chargeId);

    const { error: uploadErr } = await admin.storage.from("cf-media").upload(objectPath, bytes, {
      contentType: detected,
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
