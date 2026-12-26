import { createHmac, createPublicKey, verify } from "node:crypto";

export function verifyCommSignature(req: Request, body: string, provider: string, creds: Record<string, unknown>): boolean {
  try {
    if (provider === "sms_twilio" || provider === "voice_twilio") {
      const token = String(creds["auth_token"] ?? "");
      const signature = req.headers.get("x-twilio-signature");
      if (!token || !signature) return false;
      const form = new URLSearchParams(body);
      const params = [...new Set(form.keys())].sort().map((key) => [...new Set(form.getAll(key))].sort().map((v) => key + v).join("")).join("");
      return createHmac("sha1", token).update(req.url + params).digest("base64") === signature;
    }
    if (provider === "whatsapp_cloud") {
      const secret = String(creds["app_secret"] ?? "");
      return !!secret && req.headers.get("x-hub-signature-256") === `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    }
    if (provider === "email_resend") {
      const secret = String(creds["webhook_secret"] ?? "");
      const id = req.headers.get("svix-id");
      const timestamp = req.headers.get("svix-timestamp");
      if (!secret || !id || !timestamp || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || !/^\d+$/.test(timestamp)) return false;
      const signature = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${timestamp}.${body}`).digest("base64");
      return (req.headers.get("svix-signature") ?? "").split(" ").includes(`v1,${signature}`);
    }
    if (provider === "email_sendgrid") {
      const key = String(creds["webhook_public_key"] ?? "");
      const timestamp = req.headers.get("x-twilio-email-event-webhook-timestamp");
      const signature = req.headers.get("x-twilio-email-event-webhook-signature");
      if (!key || !timestamp || !signature) return false;
      const publicKey = createPublicKey(key.includes("BEGIN PUBLIC KEY") ? key : `-----BEGIN PUBLIC KEY-----\n${key}\n-----END PUBLIC KEY-----`);
      return verify("sha256", Buffer.from(timestamp + body), publicKey, Buffer.from(signature, "base64"));
    }
    return false;
  } catch { return false; }
}