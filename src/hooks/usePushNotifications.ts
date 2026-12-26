import { useCallback, useEffect, useState } from "react";
import { engagementApi } from "@/services/engagement";

type PushPermission = "default" | "granted" | "denied" | "unsupported";

interface PushState {
  supported: boolean;
  permission: PushPermission;
  enabled: boolean;
  busy: boolean;
  /** Indica se o servidor tem Web Push (VAPID) configurado. */
  webPush: boolean;
  /** Ativa as notificações (pede permissão e registra assinatura push quando há chave VAPID). */
  enable: () => Promise<boolean>;
  disable: () => Promise<void>;
  /** Envia uma notificação de teste para os dispositivos do usuário. */
  sendTest: () => Promise<{ sent: number; total: number }>;
}

const PREF_KEY = "cf_push_enabled";

function detectSupport(): boolean {
  if (typeof window === "undefined") return false;
  return "Notification" in window && "serviceWorker" in navigator;
}

function readPref(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PREF_KEY) === "1";
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function bufToB64(buf: ArrayBuffer | null): string {
  if (!buf) return "";
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return window.btoa(binary);
}

/** Busca a chave pública VAPID no servidor (ou usa a variável pública do build). */
async function resolveVapidKey(): Promise<string> {
  const envKey = (import.meta.env?.["VITE_VAPID_PUBLIC_KEY"] as string | undefined) ?? "";
  if (envKey) return envKey;
  try {
    const resp = await fetch("/api/public/cf-push", { headers: { Accept: "application/json" } });
    if (!resp.ok) return "";
    const payload = (await resp.json()) as { data?: { public_key?: string } };
    return String(payload.data?.public_key ?? "");
  } catch {
    return "";
  }
}

async function registerSubscription(vapid: string): Promise<boolean> {
  if (!vapid || !("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    let sub = await registration.pushManager.getSubscription();
    if (!sub) {
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid) as unknown as BufferSource,
      });
    }
    const json = sub.toJSON();
    const p256dh = json.keys?.["p256dh"] ?? bufToB64(sub.getKey("p256dh"));
    const auth = json.keys?.["auth"] ?? bufToB64(sub.getKey("auth"));
    if (!json.endpoint || !p256dh || !auth) return false;
    await engagementApi.push.subscribe({
      endpoint: json.endpoint,
      p256dh,
      auth,
      user_agent: navigator.userAgent,
    });
    return true;
  } catch {
    return false;
  }
}

async function unregisterSubscription(): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => undefined);
    await engagementApi.push.unsubscribe(endpoint).catch(() => undefined);
  } catch {
    // ignora falha ao cancelar assinatura
  }
}

/**
 * Notificações push do PWA.
 * - Sem chave VAPID configurada: usa notificações locais do navegador (app aberto ou em segundo plano).
 * - Com VAPID (servidor ou VITE_VAPID_PUBLIC_KEY): registra assinatura Web Push no service worker
 *   e salva no servidor para envio mesmo com o app fechado.
 */
export function usePushNotifications(): PushState {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<PushPermission>("default");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [webPush, setWebPush] = useState(false);

  useEffect(() => {
    const ok = detectSupport();
    setSupported(ok);
    if (!ok) {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission as PushPermission);
    setEnabled(readPref() && Notification.permission === "granted");
    void resolveVapidKey().then((key) => setWebPush(Boolean(key)));
  }, []);

  const enable = useCallback(async (): Promise<boolean> => {
    if (!detectSupport()) return false;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result as PushPermission);
      if (result !== "granted") {
        setEnabled(false);
        return false;
      }
      try {
        window.localStorage.setItem(PREF_KEY, "1");
      } catch {
        // preferência apenas em memória
      }
      setEnabled(true);

      const vapid = await resolveVapidKey();
      setWebPush(Boolean(vapid));
      if (vapid) await registerSubscription(vapid);
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      window.localStorage.removeItem(PREF_KEY);
      setEnabled(false);
      await unregisterSubscription();
    } catch {
      // ignora falha ao cancelar assinatura
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTest = useCallback(async () => {
    setBusy(true);
    try {
      return await engagementApi.push.test();
    } finally {
      setBusy(false);
    }
  }, []);

  return { supported, permission, enabled, busy, webPush, enable, disable, sendTest };
}

/** Dispara uma notificação local pelo service worker (quando permitido). */
export async function showLocalNotification(input: {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
}): Promise<void> {
  if (typeof window === "undefined") return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if (readPref() === false) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(input.title, {
      body: input.body ?? "",
      icon: "/icon-192.svg",
      badge: "/icon-192.svg",
      tag: input.tag ?? "cf-local",
      data: { url: input.url ?? "/" },
    });
  } catch {
    // silencioso: notificação é complementar
  }
}
