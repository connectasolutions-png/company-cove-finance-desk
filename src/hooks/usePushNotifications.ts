import { useCallback, useEffect, useState } from "react";

type PushPermission = "default" | "granted" | "denied" | "unsupported";

interface PushState {
  supported: boolean;
  permission: PushPermission;
  enabled: boolean;
  busy: boolean;
  /** Ativa as notificações (pede permissão e registra assinatura push quando há chave VAPID). */
  enable: () => Promise<boolean>;
  disable: () => Promise<void>;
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

/**
 * Notificações push do PWA.
 * - Sem chave VAPID configurada: usa notificações locais do navegador (app aberto ou em segundo plano).
 * - Com VITE_VAPID_PUBLIC_KEY: registra assinatura Web Push no service worker.
 */
export function usePushNotifications(): PushState {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<PushPermission>("default");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ok = detectSupport();
    setSupported(ok);
    if (!ok) {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission as PushPermission);
    setEnabled(readPref() && Notification.permission === "granted");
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

      const vapid = (import.meta.env?.["VITE_VAPID_PUBLIC_KEY"] as string | undefined) ?? "";
      if (vapid) {
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        if (!existing) {
          await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapid) as unknown as BufferSource,
          });
        }
      }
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
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
      }
    } catch {
      // ignora falha ao cancelar assinatura
    } finally {
      setBusy(false);
    }
  }, []);

  return { supported, permission, enabled, busy, enable, disable };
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
