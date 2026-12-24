const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function deriveAesKey(domain: string): Promise<CryptoKey> {
  const secret =
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? process.env["SUPABASE_SECRET_KEY"] ?? "";
  if (!secret) {
    throw new Error("Missing runtime service key");
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(`CobrarPix:${domain}:v1:${secret}`),
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plaintext: string, domain: string): Promise<string> {
  if (!plaintext) return "";
  const key = await deriveAesKey(domain);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(plaintext),
  );
  return `${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(encrypted))}`;
}

export async function decryptSecret(ciphertext: string, domain: string): Promise<string> {
  if (!ciphertext || !ciphertext.includes(".")) return "";
  const [ivB64, dataB64] = ciphertext.split(".");
  if (!ivB64 || !dataB64) return "";
  const key = await deriveAesKey(domain);
  const iv = new Uint8Array(base64ToBytes(ivB64));
  const data = new Uint8Array(base64ToBytes(dataB64));
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return decoder.decode(decrypted);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export function maskLast4(last4: string | null | undefined, prefix = ""): string {
  const clean = (last4 ?? "").trim();
  if (!clean) return "";
  return `${prefix}••••••••${clean}`;
}

/**
 * Validates Mercado Pago x-signature header (HMAC-SHA256) in constant time.
 * Manifest: id:${dataId};request-id:${xRequestId ?? ''};ts:${ts};
 */
export async function verifyMercadoPagoSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
  webhookSecret: string;
}): Promise<boolean> {
  if (!params.xSignature || !params.webhookSecret || !params.dataId) {
    return false;
  }
  const parts: Record<string, string> = {};
  for (const segment of params.xSignature.split(",")) {
    const [k, v] = segment.split("=").map((s) => s.trim());
    if (k && v) parts[k] = v;
  }
  const ts = parts["ts"];
  const v1 = parts["v1"];
  if (!ts || !v1) return false;

  // Etapa 44 — proteção contra replay: rejeita assinaturas antigas (mais de 30 min)
  // ou com timestamp no futuro (mais de 5 min de tolerância de relógio).
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || tsNum <= 0) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec - tsNum > 1800 || tsNum - nowSec > 300) return false;

  const manifest = `id:${params.dataId};request-id:${params.xRequestId ?? ""};ts:${ts};`;
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(params.webhookSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(manifest));
  const expectedHex = bytesToHex(new Uint8Array(sigBuf));
  return constantTimeEquals(expectedHex.toLowerCase(), v1.toLowerCase());
}
