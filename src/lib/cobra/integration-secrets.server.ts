import { decryptSecret } from "./crypto.server";
async function key() {
  const value = process.env["CF_INTEGRATION_ENCRYPTION_KEY"];
  if (!value) throw new Error("Proteção da integração indisponível.");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function sealIntegration(value: string) {
  if (!value) return "";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await key(),
      new TextEncoder().encode(value),
    ),
  );
  return `cf2:${btoa(String.fromCharCode(...iv))}:${btoa(String.fromCharCode(...data))}`;
}
export async function openIntegration(value: string) {
  if (!value) return "";
  if (!value.startsWith("cf2:")) return decryptSecret(value, "evolution");
  const [, iv, data] = value.split(":");
  const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const result = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(iv) },
    await key(),
    bytes(data),
  );
  return new TextDecoder().decode(result);
}
