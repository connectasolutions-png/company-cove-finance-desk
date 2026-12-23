import { useEffect, useState } from "react";

export interface PublicBrand {
  /** Etapa 29 — origem da marca resolvida pelo Host: parceiro ou empresa cliente. */
  scope?: "partner" | "workspace";
  partner_id: string | null;
  workspace_id?: string | null;
  commercial_name: string;
  logo_url: string;
  favicon_url: string;
  primary_color: string;
  accent_color: string;
  surface_color: string;
  institutional_headline: string;
  institutional_text: string;
  plans_headline: string;
  portal_title: string;
  portal_welcome: string;
  portal_logo_url: string;
  email_sender_name: string;
  email_footer: string;
}

/**
 * Fase 14 — marca white label resolvida no servidor pelo domínio validado (Host).
 * O navegador nunca informa o tenant: apenas consulta /api/public/cf-brand, que
 * só devolve marca para domínio verificado, com propriedade confirmada e SSL emitido.
 */
export function usePublicBrand() {
  const [brand, setBrand] = useState<PublicBrand | null>(null);

  useEffect(() => {
    let alive = true;
    // Etapa 40 — limite de tempo: a marca white label não pode atrasar a página pública.
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    fetch("/api/public/cf-brand", { headers: { Accept: "application/json" }, signal: controller.signal })
      .then((r) => r.json())
      .then((payload: { data?: PublicBrand | null }) => {
        if (!alive || !payload?.data) return;
        const b = payload.data;
        setBrand(b);
        const root = document.documentElement;
        if (/^#[0-9a-fA-F]{6}$/.test(b.accent_color)) {
          root.style.setProperty("--accent", b.accent_color);
          root.style.setProperty("--accent-2", b.accent_color);
        }
        if (/^#[0-9a-fA-F]{6}$/.test(b.primary_color)) {
          root.style.setProperty("--ink", b.primary_color);
        }
        if (/^#[0-9a-fA-F]{6}$/.test(b.surface_color)) {
          root.style.setProperty("--card", b.surface_color);
        }
        if (b.favicon_url) {
          const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
          if (link) link.href = b.favicon_url;
        }
        if (b.commercial_name) {
          document.title = `${b.commercial_name} | ${document.title.split(" | ").slice(1).join(" | ") || "Gestão financeira"}`;
        }
      })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timer));
    return () => {
      alive = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return brand;
}
