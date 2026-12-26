import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface PwaInstallState {
  /** O navegador ofereceu o prompt nativo de instalação. */
  canInstall: boolean;
  /** O app já está rodando instalado (standalone). */
  installed: boolean;
  /** Instalação disponível via instruções manuais (iOS/Safari). */
  isIos: boolean;
  /** Dispara o prompt nativo ou retorna false quando não disponível. */
  install: () => Promise<boolean>;
}

const DISMISS_KEY = "cf_pwa_install_dismissed_at";
const DISMISS_TTL_MS = 1000 * 60 * 60 * 24 * 7;

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const media = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return media || iosStandalone;
}

function detectIos(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isApple = /iPad|iPhone|iPod/.test(ua);
  const isMacTouch = /Macintosh/.test(ua) && (window.navigator.maxTouchPoints ?? 0) > 1;
  return isApple || isMacTouch;
}

function wasRecentlyDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function usePwaInstall(): PwaInstallState & { dismiss: () => void; dismissed: boolean } {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setInstalled(detectStandalone());
    setIsIos(detectIos());
    setDismissed(wasRecentlyDismissed());

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setPromptEvent(null);
      return choice.outcome === "accepted";
    } catch {
      return false;
    }
  }, [promptEvent]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignora ambientes sem localStorage
    }
  }, []);

  return {
    canInstall: Boolean(promptEvent) && !installed,
    installed,
    isIos,
    install,
    dismiss,
    dismissed,
  };
}
