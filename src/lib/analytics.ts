/**
 * Fase 13 — Métricas de aquisição e conversão (sem credenciais fictícias).
 *
 * - Coleta local (localStorage) de page views, origem de tráfego, UTMs e eventos
 *   de conversão (cadastro, compra, início de teste).
 * - Envio opcional para um endpoint próprio configurado em VITE_ANALYTICS_ENDPOINT.
 * - Nenhum dado pessoal é coletado: apenas caminho, referrer, parâmetros de campanha
 *   e identificador anônimo de sessão.
 */

export type AnalyticsEventName =
  | "page_view"
  | "signup_started"
  | "signup_completed"
  | "trial_started"
  | "checkout_started"
  | "purchase_completed"
  | "cta_click";

export interface AnalyticsEvent {
  name: AnalyticsEventName;
  path: string;
  referrer: string;
  source: string;
  medium: string;
  campaign: string;
  sessionId: string;
  ts: string;
  meta?: Record<string, string | number | boolean>;
}

const STORAGE_KEY = "cf_analytics_events_v1";
const SESSION_KEY = "cf_analytics_session_v1";
const CONSENT_KEY = "cf_analytics_consent_v1";
const MAX_EVENTS = 300;

/**
 * Etapa 42 — consentimento de analytics.
 * A medição local (sem dados pessoais) é sempre anônima; o envio para um endpoint
 * externo (VITE_ANALYTICS_ENDPOINT) só acontece com consentimento explícito.
 */
export type AnalyticsConsent = "granted" | "denied" | "unknown";

export function getAnalyticsConsent(): AnalyticsConsent {
  const storage = safeStorage();
  if (!storage) return "unknown";
  try {
    const value = storage.getItem(CONSENT_KEY);
    if (value === "granted" || value === "denied") return value;
  } catch {
    // storage indisponível
  }
  return "unknown";
}

export function setAnalyticsConsent(value: "granted" | "denied"): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(CONSENT_KEY, value);
  } catch {
    // storage indisponível
  }
}

function safeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sessionId(): string {
  const storage = safeStorage();
  if (!storage) return "ssr";
  let id = storage.getItem(SESSION_KEY);
  if (!id) {
    id = `s_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    storage.setItem(SESSION_KEY, id);
  }
  return id;
}

function readEvents(): AnalyticsEvent[] {
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AnalyticsEvent[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeEvents(events: AnalyticsEvent[]) {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(events.slice(-MAX_EVENTS)));
  } catch {
    // armazenamento indisponível — ignora
  }
}

function classifySource(referrer: string, utmSource: string): string {
  if (utmSource) return utmSource;
  if (!referrer) return "direto";
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "");
    if (host.includes("google.")) return "google";
    if (host.includes("bing.")) return "bing";
    if (host.includes("duckduckgo.")) return "duckduckgo";
    if (host.includes("instagram.")) return "instagram";
    if (host.includes("facebook.")) return "facebook";
    if (host.includes("linkedin.")) return "linkedin";
    if (host.includes("whatsapp.") || host.includes("wa.me")) return "whatsapp";
    return host;
  } catch {
    return "desconhecido";
  }
}

export function trackEvent(name: AnalyticsEventName, meta?: AnalyticsEvent["meta"]): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const referrer = document.referrer || "";
  const utmSource = params.get("utm_source") ?? "";
  const event: AnalyticsEvent = {
    name,
    path: window.location.pathname,
    referrer,
    source: classifySource(referrer, utmSource),
    medium: params.get("utm_medium") ?? "",
    campaign: params.get("utm_campaign") ?? "",
    sessionId: sessionId(),
    ts: new Date().toISOString(),
    ...(meta ? { meta } : {}),
  };
  const events = readEvents();
  events.push(event);
  writeEvents(events);

  const endpoint =
    (import.meta.env?.["VITE_ANALYTICS_ENDPOINT"] as string | undefined) ?? "";
  // Etapa 42 — envio externo apenas com consentimento explícito do visitante.
  if (endpoint && getAnalyticsConsent() === "granted") {
    try {
      const body = JSON.stringify(event);
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }));
      } else {
        void fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      // envio opcional — nunca interrompe a navegação
    }
  }
}

export interface AnalyticsSummary {
  totalEvents: number;
  pageViews: number;
  uniqueSessions: number;
  bySource: Record<string, number>;
  byPath: Array<{ path: string; views: number }>;
  byCampaign: Record<string, number>;
  conversions: {
    signupStarted: number;
    signupCompleted: number;
    trialStarted: number;
    checkoutStarted: number;
    purchaseCompleted: number;
    ctaClicks: number;
  };
  signupRate: number;
  purchaseRate: number;
}

export function summarizeAnalytics(events: AnalyticsEvent[] = readEvents()): AnalyticsSummary {
  const bySource: Record<string, number> = {};
  const byPathMap: Record<string, number> = {};
  const byCampaign: Record<string, number> = {};
  const sessions = new Set<string>();
  const conversions = {
    signupStarted: 0,
    signupCompleted: 0,
    trialStarted: 0,
    checkoutStarted: 0,
    purchaseCompleted: 0,
    ctaClicks: 0,
  };
  let pageViews = 0;

  for (const event of events) {
    sessions.add(event.sessionId);
    if (event.name === "page_view") {
      pageViews += 1;
      bySource[event.source] = (bySource[event.source] ?? 0) + 1;
      byPathMap[event.path] = (byPathMap[event.path] ?? 0) + 1;
      if (event.campaign) byCampaign[event.campaign] = (byCampaign[event.campaign] ?? 0) + 1;
    }
    if (event.name === "signup_started") conversions.signupStarted += 1;
    if (event.name === "signup_completed") conversions.signupCompleted += 1;
    if (event.name === "trial_started") conversions.trialStarted += 1;
    if (event.name === "checkout_started") conversions.checkoutStarted += 1;
    if (event.name === "purchase_completed") conversions.purchaseCompleted += 1;
    if (event.name === "cta_click") conversions.ctaClicks += 1;
  }

  const byPath = Object.entries(byPathMap)
    .map(([path, views]) => ({ path, views }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

  const uniqueSessions = sessions.size || 0;
  return {
    totalEvents: events.length,
    pageViews,
    uniqueSessions,
    bySource,
    byPath,
    byCampaign,
    conversions,
    signupRate: pageViews > 0 ? conversions.signupCompleted / pageViews : 0,
    purchaseRate: pageViews > 0 ? conversions.purchaseCompleted / pageViews : 0,
  };
}

export function readAnalyticsEvents(): AnalyticsEvent[] {
  return readEvents();
}

export function clearAnalyticsEvents(): void {
  writeEvents([]);
}
