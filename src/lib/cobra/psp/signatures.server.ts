import { createHash, createHmac, createPublicKey, verify } from "node:crypto";
import { verifyMercadoPagoSignature } from "../crypto.server";
import type { PspCredentials } from "./types";

export async function verifyPspSignature(req: Request, body: string, provider: string, creds: PspCredentials, chargeId: string): Promise<boolean> {
  try {
    const secret = creds["webhook_secret"] ?? "";
    if (provider === "mercadopago") {
      return !!secret && await verifyMercadoPagoSignature({ xSignature: req.headers.get("x-signature"), xRequestId: req.headers.get("x-request-id"), dataId: chargeId, webhookSecret: secret });
    }
    if (provider === "asaas") return !!secret && req.headers.get("asaas-access-token") === secret;
    if (provider === "stripe") {
      const fields = (req.headers.get("stripe-signature") ?? "").split(",");
      const timestamp = fields.find((field) => field.startsWith("t="))?.slice(2) ?? "";
      if (!secret || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
      const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
      return fields.includes(`v1=${signature}`);
    }
    if (provider === "pagarme") {
      const key = secret || creds["secret_key"] || "";
      const signature = req.headers.get("x-hub-signature")?.replace(/^sha1=/i, "");
      return !!key && !!signature && signature === createHmac("sha1", key).update(body).digest("hex");
    }
    if (provider === "pagbank") {
      const publicKey = creds["webhook_public_key"];
      const signature = req.headers.get("x-payload-signature");
      if (publicKey && signature) {
        const key = createPublicKey(publicKey.includes("BEGIN PUBLIC KEY") ? publicKey : `-----BEGIN PUBLIC KEY-----\n${publicKey}\n-----END PUBLIC KEY-----`);
        return signature.split(",").some((sig) => verify("sha256", Buffer.from(body), key, Buffer.from(sig.trim(), "base64")));
      }
      const token = creds["token"] ?? "";
      return !!token && req.headers.get("x-authenticity-token") === createHash("sha256").update(`${token}-${body}`).digest("hex");
    }
    // Efí deliveries forwarded by a trusted mTLS receiver must carry its HMAC.
    return provider === "efi" && !!secret && req.headers.get("x-signature") === createHmac("sha256", secret).update(body).digest("hex");
  } catch { return false; }
}