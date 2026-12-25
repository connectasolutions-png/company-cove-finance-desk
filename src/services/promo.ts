/**
 * Etapa 49 — Promoções públicas (campanhas ativas, descontos por plano, aviso de indicação e avisos).
 * Consumido pela página institucional, cartões de planos e checkout. Nunca expõe dados pessoais.
 */
export interface PublicPlanPromo {
  plan_slug: string;
  original_cents: number;
  final_cents: number;
  discount_cents: number;
  saved_pct: number;
  label: string;
  promo_text: string;
  campaign_id: string;
  campaign_name: string;
  ends_at: string | null;
  accent_color: string;
}

export interface PublicBanner {
  id: string;
  kind: "campaign" | "referral";
  title: string;
  text: string;
  description: string;
  image_url: string;
  accent_color: string;
  button_label: string;
  button_url: string;
  ends_at: string | null;
  position: string;
  show_home: boolean;
  show_plans: boolean;
}

export interface PublicPromoNotice {
  id: string;
  title: string;
  body: string;
  image_url: string;
  accent_color: string;
  button_label: string;
  button_url: string;
  pages: string[];
  referral_program: boolean;
}

export interface PublicPromoPayload {
  banners: PublicBanner[];
  plan_promos: PublicPlanPromo[];
  referral: {
    enabled: boolean;
    discount_label: string;
    discount_type: string;
    discount_value: number;
    plan_slugs: string[];
    valid_until: string | null;
    auto_apply: boolean;
    promo_code: string;
    message: string;
  };
  notices: PublicPromoNotice[];
}

export const EMPTY_PROMO: PublicPromoPayload = {
  banners: [],
  plan_promos: [],
  referral: {
    enabled: false,
    discount_label: "",
    discount_type: "percent",
    discount_value: 0,
    plan_slugs: [],
    valid_until: null,
    auto_apply: true,
    promo_code: "",
    message: "",
  },
  notices: [],
};

export async function fetchPublicPromo(): Promise<PublicPromoPayload> {
  if (typeof window === "undefined") return EMPTY_PROMO;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch("/api/public/cf-promo", {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    const payload = (await resp.json().catch(() => null)) as
      | { data?: PublicPromoPayload | null }
      | null;
    const data = payload?.data;
    if (!data) return EMPTY_PROMO;
    return {
      banners: Array.isArray(data.banners) ? data.banners : [],
      plan_promos: Array.isArray(data.plan_promos) ? data.plan_promos : [],
      referral: data.referral ?? EMPTY_PROMO.referral,
      notices: Array.isArray(data.notices) ? data.notices : [],
    };
  } catch {
    return EMPTY_PROMO;
  } finally {
    window.clearTimeout(timer);
  }
}

const REF_STORAGE_KEY = "cf_ref_code";

/** Guarda o código de indicação recebido pelo link (?ref=CODIGO) para preservar a atribuição. */
export function captureReferralCodeFromUrl(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("ref") ?? params.get("indicacao") ?? "";
    const code = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
    if (code) window.localStorage.setItem(REF_STORAGE_KEY, code);
    return code || window.localStorage.getItem(REF_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function readStoredReferralCode(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(REF_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

const VISITOR_TOKEN_KEY = "cf_ref_visitor";

function getOrCreateVisitorToken(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(VISITOR_TOKEN_KEY);
    if (existing) return existing;
    const token =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_TOKEN_KEY, token);
    return token;
  } catch {
    return "";
  }
}

/**
 * Etapa 50 — registra no servidor o visitante que chegou pelo link de indicação
 * (estado "visitante identificado") e confirma se o código é válido. Nunca libera recompensa.
 */
export async function registerReferralVisitor(code: string): Promise<{ valid: boolean }> {
  if (typeof window === "undefined") return { valid: false };
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
  if (!clean) return { valid: false };
  try {
    const resp = await fetch("/api/public/cf-promo", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ code: clean, visitor_token: getOrCreateVisitorToken() }),
    });
    const payload = (await resp.json().catch(() => null)) as
      | { data?: { valid?: boolean } | null }
      | null;
    const valid = Boolean(payload?.data?.valid);
    if (!valid) {
      try {
        window.localStorage.removeItem(REF_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    return { valid };
  } catch {
    return { valid: false };
  }
}

/** Etapa 50 — marca o início do cadastro para a indicação capturada (estado "cadastro iniciado"). */
export async function markReferralSignupStarted(email: string): Promise<void> {
  if (typeof window === "undefined") return;
  const code = readStoredReferralCode();
  if (!code || !email.trim()) return;
  try {
    await fetch("/api/public/cf-promo", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        code,
        visitor_token: getOrCreateVisitorToken(),
        email: email.trim().toLowerCase(),
        stage: "signup_started",
      }),
    });
  } catch {
    // silencioso: não bloqueia o cadastro
  }
}
