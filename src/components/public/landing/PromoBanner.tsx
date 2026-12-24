import React from "react";
import { ArrowRight, CalendarClock, Gift, Sparkles } from "lucide-react";
import type { PublicBanner, PublicPlanPromo } from "@/services/promo";

function daysLeft(endsAt: string | null): number | null {
  if (!endsAt) return null;
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil((end - Date.now()) / 86400000));
}

function isExternal(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

interface PromoBannerProps {
  banners: PublicBanner[];
  planPromos?: PublicPlanPromo[];
  placement: "home" | "plans";
  onCta?: (url: string) => void;
}

/**
 * Etapa 49 — banner promocional premium e responsivo da página institucional/planos.
 * Exibe apenas campanhas ativas devolvidas pelo servidor; some automaticamente quando pausada,
 * encerrada ou expirada.
 */
export const PromoBanner: React.FC<PromoBannerProps> = ({ banners, planPromos = [], placement, onCta }) => {
  const visible = banners.filter((b) => {
    if (placement === "home" && !b.show_home) return false;
    if (placement === "plans" && !b.show_plans) return false;
    if (placement === "home" && b.position === "plans") return false;
    if (placement === "plans" && b.position === "top") return false;
    return true;
  });
  if (visible.length === 0) return null;

  return (
    <div className="cf-landing-container space-y-4 py-6">
      {visible.map((banner) => {
        const accent = /^#[0-9a-fA-F]{6}$/.test(banner.accent_color) ? banner.accent_color : "#2563eb";
        const days = daysLeft(banner.ends_at);
        const isReferral = banner.kind === "referral";
        const cta = banner.button_url || (isReferral ? "#planos" : "#planos");
        const promos = isReferral ? [] : planPromos.filter((p) => p.campaign_id === banner.id);
        return (
          <section
            key={banner.id}
            aria-label={banner.title || "Promoção"}
            className="relative overflow-hidden rounded-2xl border p-5 sm:p-7"
            style={{
              borderColor: `${accent}55`,
              background: `linear-gradient(135deg, ${accent}1f 0%, var(--card) 55%, ${accent}12 100%)`,
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full blur-3xl opacity-30"
              style={{ backgroundColor: accent }}
            />
            <div className="relative grid gap-5 lg:grid-cols-12 items-center">
              <div className="lg:col-span-8 min-w-0 space-y-2">
                <span
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full"
                  style={{ backgroundColor: `${accent}22`, color: accent }}
                >
                  {isReferral ? <Gift className="size-3.5" /> : <Sparkles className="size-3.5" />}
                  {isReferral ? "Programa de indicação" : "Oferta especial"}
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  {banner.title}
                </h2>
                {banner.text ? (
                  <p className="text-sm sm:text-base" style={{ color: "var(--ink-2)" }}>
                    {banner.text}
                  </p>
                ) : null}
                {banner.description ? (
                  <p className="text-xs sm:text-sm" style={{ color: "var(--ink-3)" }}>
                    {banner.description}
                  </p>
                ) : null}
                {promos.length > 0 ? (
                  <ul className="flex flex-wrap gap-2 pt-1">
                    {promos.map((p) => (
                      <li
                        key={p.plan_slug}
                        className="text-xs font-semibold px-2.5 py-1 rounded-lg border"
                        style={{ borderColor: `${accent}44`, backgroundColor: "var(--card)" }}
                      >
                        {p.plan_slug.charAt(0).toUpperCase() + p.plan_slug.slice(1)}: {p.label}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {days !== null ? (
                  <p className="text-xs inline-flex items-center gap-1.5 pt-1" style={{ color: "var(--ink-3)" }}>
                    <CalendarClock className="size-3.5" />
                    {days === 0
                      ? "Último dia da promoção."
                      : `Condição válida por mais ${days} dia${days > 1 ? "s" : ""}.`}
                  </p>
                ) : null}
              </div>
              <div className="lg:col-span-4 flex lg:justify-end">
                {isExternal(cta) ? (
                  <a
                    href={cta}
                    target="_blank"
                    rel="noreferrer"
                    className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                    style={{ backgroundColor: accent }}
                  >
                    {banner.button_label || "Aproveitar oferta"} <ArrowRight className="size-4" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (onCta) onCta(cta);
                      else if (typeof document !== "undefined") {
                        const target = cta.startsWith("#") ? cta.slice(1) : "planos";
                        document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                    }}
                    className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                    style={{ backgroundColor: accent }}
                  >
                    {banner.button_label || "Aproveitar oferta"} <ArrowRight className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
};
