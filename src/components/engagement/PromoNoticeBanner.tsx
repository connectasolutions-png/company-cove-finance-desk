import React, { useEffect, useState } from "react";
import { ArrowRight, Gift, Megaphone } from "lucide-react";
import { useNavigate } from "@/lib/router-compat";
import { usePublicPromo } from "@/hooks/usePublicPromo";
import { commercialApi, type PromoNoticeRow } from "@/services/commercial";

/**
 * Etapa 49 — aviso promocional exibido na área autenticada (dashboard, planos, Indique e Ganhe).
 * Combina os avisos públicos (audience public/both) com os avisos exclusivos da área autenticada
 * (audience authenticated/both), sempre filtrados pela página configurada pelo Administrador Geral.
 */
export const PromoNoticeBanner: React.FC<{ page: "dashboard" | "plans" | "referral" }> = ({ page }) => {
  const promo = usePublicPromo();
  const navigate = useNavigate();
  const [authNotices, setAuthNotices] = useState<PromoNoticeRow[]>([]);

  useEffect(() => {
    let alive = true;
    commercialApi
      .promoNotices()
      .then((res) => {
        if (alive && Array.isArray(res?.notices)) setAuthNotices(res.notices);
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);

  const merged = new Map<string, PromoNoticeRow>();
  for (const n of promo.notices) {
    merged.set(n.id, {
      id: n.id,
      title: n.title,
      body: n.body,
      image_url: n.image_url,
      accent_color: n.accent_color,
      button_label: n.button_label,
      button_url: n.button_url,
      pages: n.pages,
      referral_program: n.referral_program,
    });
  }
  for (const n of authNotices) merged.set(n.id, n);

  const notices = Array.from(merged.values()).filter(
    (n) => Array.isArray(n.pages) && n.pages.includes(page) && (n.title || n.body),
  );
  if (notices.length === 0) return null;

  return (
    <div className="space-y-2">
      {notices.map((n) => {
        const accent = /^#[0-9a-fA-F]{6}$/.test(n.accent_color) ? n.accent_color : "#2563eb";
        const url = n.button_url || "";
        const external = /^https?:\/\//i.test(url);
        return (
          <section
            key={n.id}
            aria-label={n.title || "Aviso promocional"}
            className="cf-card p-4 flex flex-wrap items-center gap-3"
            style={{ borderColor: `${accent}55`, background: `linear-gradient(135deg, ${accent}14 0%, var(--card) 70%)` }}
          >
            <span
              className="size-9 rounded-full inline-flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${accent}22`, color: accent }}
            >
              {n.referral_program ? <Gift className="size-4" /> : <Megaphone className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              {n.title ? <p className="font-display font-semibold text-sm">{n.title}</p> : null}
              {n.body ? (
                <p className="text-xs mt-0.5" style={{ color: "var(--ink-2)" }}>
                  {n.body}
                </p>
              ) : null}
            </div>
            {url ? (
              external ? (
                <a href={url} target="_blank" rel="noreferrer" className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5" style={{ backgroundColor: accent }}>
                  {n.button_label || "Ver oferta"} <ArrowRight className="size-3.5" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(url)}
                  className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  style={{ backgroundColor: accent }}
                >
                  {n.button_label || "Ver oferta"} <ArrowRight className="size-3.5" />
                </button>
              )
            ) : null}
          </section>
        );
      })}
    </div>
  );
};
