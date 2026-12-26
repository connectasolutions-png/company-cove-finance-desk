import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "./cors.server";
import { ResponseError } from "./supabase.server";
import type { AdvCtx } from "./advanced/context";

/**
 * Etapa 69 — Web Push real (RFC 8291 / aes128gcm + VAPID ES256).
 * Sem dependências externas: usa apenas o módulo nativo `node:crypto`.
 * Chaves de servidor: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT (mailto:...).
 * A chave pública também pode ser exposta ao navegador via VITE_VAPID_PUBLIC_KEY.
 */

export interface PushSubscriptionRow {
  id: string;
  workspace_id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  active: boolean;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

function b64url(input: Buffer | Uint8Array): string {
  return Buffer.from(input).toString("base64url");
}

function fromB64url(value: string): Buffer {
  return Buffer.from(value, "base64url");
}

export function getVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey = String(
    process.env["VAPID_PUBLIC_KEY"] ?? process.env["VITE_VAPID_PUBLIC_KEY"] ?? "",
  ).trim();
  const privateKey = String(process.env["VAPID_PRIVATE_KEY"] ?? "").trim();
  if (!publicKey || !privateKey) return null;
  const subject = String(process.env["VAPID_SUBJECT"] ?? "mailto:suporte@connectfinance.app").trim();
  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return getVapidConfig() !== null;
}

function vapidAuthorization(endpoint: string, keys: NonNullable<ReturnType<typeof getVapidConfig>>): string {
  const url = new URL(endpoint);
  const aud = `${url.protocol}//${url.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const header = b64url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = b64url(Buffer.from(JSON.stringify({ aud, exp, sub: keys.subject })));
  const signingInput = `${header}.${payload}`;
  const pub = fromB64url(keys.publicKey);
  const priv = fromB64url(keys.privateKey);
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: b64url(pub.subarray(1, 33)),
    y: b64url(pub.subarray(33, 65)),
    d: b64url(priv),
  };
  const key = crypto.createPrivateKey({ key: jwk as unknown as crypto.KeyObject, format: "jwk" });
  const signature = crypto.sign("sha256", Buffer.from(signingInput), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${signingInput}.${b64url(signature)}, k=${keys.publicKey}`;
}

function encryptPayload(payload: Buffer, p256dh: string, authSecret: string): Buffer {
  const uaPublic = fromB64url(p256dh);
  const auth = fromB64url(authSecret);
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const ikm = Buffer.from(
    crypto.hkdfSync(
      "sha256",
      shared,
      auth,
      Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]),
      32,
    ),
  );
  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(
    crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16),
  );
  const nonce = Buffer.from(
    crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12),
  );
  const plaintext = Buffer.concat([payload, Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  const header = Buffer.concat([salt, recordSize, Buffer.from([asPublic.length]), asPublic]);
  return Buffer.concat([header, ciphertext]);
}

export async function sendWebPush(
  sub: Pick<PushSubscriptionRow, "endpoint" | "p256dh" | "auth">,
  payload: PushPayload,
): Promise<{ ok: boolean; status: number; gone: boolean }> {
  const keys = getVapidConfig();
  if (!keys) return { ok: false, status: 0, gone: false };
  try {
    const body = encryptPayload(Buffer.from(JSON.stringify(payload)), sub.p256dh, sub.auth);
    const resp = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        TTL: "3600",
        Urgency: "normal",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Authorization: vapidAuthorization(sub.endpoint, keys),
      },
      body: new Uint8Array(body),
    });
    return { ok: resp.ok, status: resp.status, gone: resp.status === 404 || resp.status === 410 };
  } catch (err) {
    console.error("[push] falha ao enviar Web Push:", err instanceof Error ? err.message : err);
    return { ok: false, status: 0, gone: false };
  }
}

export async function savePushSubscription(
  admin: SupabaseClient,
  input: {
    workspaceId: string;
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string;
  },
): Promise<void> {
  const { error } = await admin.from("cf_push_subscriptions").upsert(
    {
      workspace_id: input.workspaceId,
      user_id: input.userId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      user_agent: (input.userAgent ?? "").slice(0, 300),
      active: true,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error) throw new ResponseError("Não foi possível salvar a assinatura de notificações.", 500);
}

export async function removePushSubscription(
  admin: SupabaseClient,
  endpoint: string,
  userId: string,
): Promise<void> {
  await admin
    .from("cf_push_subscriptions")
    .update({ active: false })
    .eq("endpoint", endpoint)
    .eq("user_id", userId);
}

/**
 * Envia push para as notificações novas da empresa (executado pelo cron).
 * Cada chave de notificação é enviada uma única vez (controle em cf_push_sent).
 */
export async function dispatchNotificationPushes(
  admin: SupabaseClient,
  workspaceId: string,
  options: { maxNotifications?: number; maxSubscriptions?: number } = {},
): Promise<{ sent: number; failed: number; skipped: number; configured: boolean }> {
  const configured = isWebPushConfigured();
  if (!configured) return { sent: 0, failed: 0, skipped: 0, configured: false };

  const { data: subsData } = await admin
    .from("cf_push_subscriptions")
    .select("id, workspace_id, user_id, endpoint, p256dh, auth, active")
    .eq("workspace_id", workspaceId)
    .eq("active", true)
    .limit(options.maxSubscriptions ?? 200);
  const subs = (subsData ?? []) as PushSubscriptionRow[];
  if (!subs.length) return { sent: 0, failed: 0, skipped: 0, configured: true };

  const { buildNotifications } = await import("./advanced/notifications.server");
  const items = await buildNotifications(admin, workspaceId, true);
  const cutoff = Date.now() - 36 * 3600 * 1000;
  const candidates = items
    .filter((n) => {
      const t = Date.parse(n.created_at);
      return Number.isFinite(t) && t >= cutoff && n.severity !== "info";
    })
    .slice(0, options.maxNotifications ?? 3);
  if (!candidates.length) return { sent: 0, failed: 0, skipped: 0, configured: true };

  const keys = candidates.map((n) => n.key);
  const { data: already } = await admin
    .from("cf_push_sent")
    .select("notification_key")
    .eq("workspace_id", workspaceId)
    .in("notification_key", keys);
  const sentSet = new Set(
    ((already ?? []) as Array<Record<string, unknown>>).map((r) => String(r["notification_key"] ?? "")),
  );
  const fresh = candidates.filter((n) => !sentSet.has(n.key));
  if (!fresh.length) return { sent: 0, failed: 0, skipped: candidates.length, configured: true };

  let sent = 0;
  let failed = 0;
  const goneIds: string[] = [];

  for (const n of fresh) {
    const payload: PushPayload = {
      title: n.title,
      body: n.body,
      url: n.link || "/",
      tag: n.key,
    };
    for (const sub of subs) {
      const res = await sendWebPush(sub, payload);
      if (res.ok) sent += 1;
      else {
        failed += 1;
        if (res.gone) goneIds.push(sub.id);
      }
    }
    await admin
      .from("cf_push_sent")
      .upsert(
        { workspace_id: workspaceId, notification_key: n.key },
        { onConflict: "workspace_id,notification_key" },
      );
  }

  if (goneIds.length) {
    await admin.from("cf_push_subscriptions").update({ active: false }).in("id", goneIds);
  }

  return { sent, failed, skipped: candidates.length - fresh.length, configured: true };
}

/** Endpoint autenticado (cf-collection → advanced → sub=push). */
export async function handlePush(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body, action } = ctx;

  if (req.method === "GET") {
    const { count } = await admin
      .from("cf_push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", auth.workspaceId)
      .eq("active", true);
    return jsonResponse(req, {
      data: {
        configured: isWebPushConfigured(),
        public_key: getVapidConfig()?.publicKey ?? "",
        active_subscriptions: count ?? 0,
      },
      error: null,
    });
  }

  if (req.method === "POST") {
    if (action === "subscribe") {
      const endpoint = String(body["endpoint"] ?? "").trim();
      const p256dh = String(body["p256dh"] ?? "").trim();
      const authSecret = String(body["auth"] ?? "").trim();
      if (!endpoint || !p256dh || !authSecret) {
        throw new ResponseError("Assinatura de notificação inválida.", 400);
      }
      await savePushSubscription(admin, {
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        endpoint: endpoint.slice(0, 2000),
        p256dh: p256dh.slice(0, 300),
        auth: authSecret.slice(0, 300),
        userAgent: String(body["user_agent"] ?? ""),
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "unsubscribe") {
      const endpoint = String(body["endpoint"] ?? "").trim();
      if (endpoint) await removePushSubscription(admin, endpoint.slice(0, 2000), auth.userId);
      return jsonResponse(req, { data: { removed: true }, error: null });
    }
    if (action === "test") {
      if (!isWebPushConfigured()) {
        throw new ResponseError(
          "Web Push não configurado no servidor (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).",
          400,
        );
      }
      const { data } = await admin
        .from("cf_push_subscriptions")
        .select("id, workspace_id, user_id, endpoint, p256dh, auth, active")
        .eq("workspace_id", auth.workspaceId)
        .eq("user_id", auth.userId)
        .eq("active", true)
        .limit(10);
      const subs = (data ?? []) as PushSubscriptionRow[];
      if (!subs.length) {
        throw new ResponseError("Nenhum dispositivo com notificações ativas para este usuário.", 400);
      }
      let sent = 0;
      for (const sub of subs) {
        const res = await sendWebPush(sub, {
          title: "Connect Finance",
          body: "Notificações ativas! Você receberá avisos de cobrança, vencimento e mensagens.",
          url: "/",
          tag: "cf-test",
        });
        if (res.ok) sent += 1;
      }
      return jsonResponse(req, { data: { sent, total: subs.length }, error: null });
    }
  }

  throw new ResponseError("Ação de notificações push não encontrada.", 404);
}
