import React from "react";
import {
  CheckCircle2,
  MinusCircle,
  ShieldCheck,
  Sparkles,
  Users,
  UserRound,
  Receipt,
  MessageSquareText,
  ArrowRight,
  BrainCircuit,
  Palette,
  MessageCircle,
} from "lucide-react";
import { formatPlanLimit, getOfficialPlan, type OfficialPlan } from "@/lib/plans";
import {
  PLAN_NOTES,
  planBlockedSummary,
  planHighlightsFor,
  type PlanFeatureMatrix,
  type PublicCatalogEntry,
} from "@/lib/planComparison";
import type { PublicPlanPromo } from "@/services/promo";
import { formatCurrencyBRL } from "@/utils/validators";

interface PlanCardProps {
  plan: OfficialPlan;
  matrix: PlanFeatureMatrix;
  catalog?: PublicCatalogEntry[] | null;
  highlight: boolean;
  onPurchase: (slug: string) => void;
  promo?: PublicPlanPromo | null;
}

function limitLabel(value: number | null): string {
  return value === null ? "Ilimitado" : formatPlanLimit(value);
}

function aiLabel(plan: OfficialPlan): string {
  if (plan.isUnlimited) return "Ilimitado";
  if (!plan.aiLimitMonth) return "Não incluído";
  return `${formatPlanLimit(plan.aiLimitMonth)}/mês`;
}

export const PlanCard: React.FC<PlanCardProps> = ({
  plan,
  matrix,
  catalog,
  highlight,
  onPurchase,
  promo = null,
}) => {
  const { included, conditional } = planHighlightsFor(matrix, plan.slug);
  const blocked = planBlockedSummary(matrix, plan.slug, 4, catalog);
  const note = PLAN_NOTES[plan.slug];
  const parent = getOfficialPlan(plan.inheritsFrom);

  const limits = [
    { icon: Users, label: "Clientes", value: limitLabel(plan.clientLimit) },
    { icon: UserRound, label: "Usuários", value: limitLabel(plan.memberLimit) },
    { icon: Receipt, label: "Cobranças", value: limitLabel(plan.chargeLimit) },
    { icon: MessageSquareText, label: "Mensagens", value: limitLabel(plan.messageLimit) },
    {
      icon: MessageCircle,
      label: "WhatsApp",
      value:
        plan.whatsappInstances === null || plan.whatsappInstances === undefined
          ? "Ilimitado"
          : `${plan.whatsappInstances} instância${plan.whatsappInstances > 1 ? "s" : ""}`,
    },
    { icon: BrainCircuit, label: "IA por mês", value: aiLabel(plan) },
  ];

  return (
    <article
      aria-label={`Plano ${plan.name}`}
      className={`cf-card cf-plan-card p-5 min-w-0 flex flex-col ${highlight ? "cf-landing-plan-highlight" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold">{plan.name}</h3>
          {plan.tagline ? (
            <p className="text-[11px] font-medium mt-0.5" style={{ color: "var(--accent)" }}>
              {plan.tagline}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {plan.billingType === "lifetime" && (
              <span className="cf-plan-tag inline-flex items-center gap-1">
                <Sparkles className="size-3" /> Pagamento único
              </span>
            )}
            {plan.billingType === "trial" && (
              <span className="cf-plan-tag inline-flex items-center gap-1">
                <Sparkles className="size-3" /> Teste gratuito de 7 dias
              </span>
            )}
            {plan.billingType === "monthly" && (
              <span className="cf-plan-tag inline-flex items-center gap-1">Cobrança mensal</span>
            )}
            {plan.allowWhiteLabel ? (
              <span className="cf-plan-tag cf-plan-tag-wl inline-flex items-center gap-1">
                <Palette className="size-3" /> White Label
              </span>
            ) : null}
          </div>
        </div>
        {highlight ? (
          <span
            className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0"
            style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
          >
            {plan.badge ?? "Recomendado"}
          </span>
        ) : plan.badge ? (
          <span
            className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            {plan.badge}
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        {promo && promo.discount_cents > 0 ? (
          <>
            <span
              className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full mb-1.5"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              <Sparkles className="size-3" /> Oferta especial · {promo.label}
            </span>
            <p className="text-xs line-through font-mono-num" style={{ color: "var(--ink-3)" }}>
              {formatCurrencyBRL(promo.original_cents)}
            </p>
            <p className="text-3xl font-bold whitespace-nowrap font-mono-num leading-none">
              {formatCurrencyBRL(promo.final_cents)}
            </p>
            <p className="text-xs mt-1" style={{ color: "var(--good)" }}>
              Economia de {formatCurrencyBRL(promo.discount_cents)} ({promo.saved_pct}% OFF)
            </p>
          </>
        ) : (
          <p className="text-3xl font-bold whitespace-nowrap font-mono-num leading-none">{plan.priceLabel}</p>
        )}
        <p className="text-sm mt-1.5" style={{ color: "var(--ink-2)" }}>
          {plan.periodLabel}
        </p>
        {promo && promo.discount_cents > 0 ? (
          <p className="text-[11px] mt-1" style={{ color: "var(--ink-3)" }}>
            {promo.promo_text || `Campanha ${promo.campaign_name}`}
            {promo.ends_at ? ` · válida até ${new Date(promo.ends_at).toLocaleDateString("pt-BR")}` : ""}
          </p>
        ) : null}
      </div>

      <p className="text-xs mt-3 leading-relaxed" style={{ color: "var(--ink-2)" }}>
        {plan.description}
      </p>
      {plan.audience ? (
        <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: "var(--ink-3)" }}>
          <strong style={{ color: "var(--ink-2)" }}>Indicado para:</strong> {plan.audience}
        </p>
      ) : null}

      <dl className="cf-plan-limits mt-4 grid grid-cols-2 gap-2">
        {limits.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="cf-plan-limit">
              <dt className="flex items-center gap-1 text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                <Icon className="size-3" /> {item.label}
              </dt>
              <dd className="text-sm font-semibold mt-0.5 font-mono-num">{item.value}</dd>
            </div>
          );
        })}
      </dl>

      {parent ? (
        <p
          className="mt-3 text-[11px] font-medium inline-flex items-center gap-1.5"
          style={{ color: "var(--ink-2)" }}
        >
          <CheckCircle2 className="size-3.5 shrink-0" style={{ color: "var(--good)" }} />
          Inclui tudo do plano {parent.name}
        </p>
      ) : null}

      <ul className="mt-3 space-y-1.5 text-xs flex-1" style={{ color: "var(--ink-2)" }}>
        {included.map((item, idx) => (
          <li key={`${item.text}-${idx}`} className="flex items-start gap-1.5">
            <CheckCircle2 className="size-3.5 mt-0.5 shrink-0" style={{ color: "var(--good)" }} />
            <span>{item.text}</span>
          </li>
        ))}
        {conditional.map((item, idx) => (
          <li key={`cond-${item.text}-${idx}`} className="flex items-start gap-1.5">
            <ShieldCheck className="size-3.5 mt-0.5 shrink-0" style={{ color: "var(--warn)" }} />
            <span>
              {item.text}
              <span className="block text-[10px] mt-0.5" style={{ color: "var(--ink-3)" }}>
                Mediante liberação do administrador
              </span>
            </span>
          </li>
        ))}
      </ul>

      {blocked.labels.length > 0 && (
        <div className="mt-3 pt-3" style={{ borderTop: "1px solid var(--line)" }}>
          <p className="text-[10px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: "var(--ink-3)" }}>
            Não incluído neste plano
          </p>
          <ul className="space-y-1 text-[11px]" style={{ color: "var(--ink-3)" }}>
            {blocked.labels.map((label) => (
              <li key={label} className="flex items-start gap-1.5">
                <MinusCircle className="size-3 mt-0.5 shrink-0" />
                <span>{label}</span>
              </li>
            ))}
          </ul>
          {blocked.total > blocked.labels.length && (
            <p className="text-[10px] mt-1.5" style={{ color: "var(--ink-3)" }}>
              + {blocked.total - blocked.labels.length} outros recursos não incluídos — veja no comparativo completo.
            </p>
          )}
        </div>
      )}

      {note && (
        <p className="text-[10px] mt-3 leading-relaxed" style={{ color: "var(--ink-3)" }}>
          {note}
        </p>
      )}

      <button
        type="button"
        onClick={() => onPurchase(plan.slug)}
        className={`${highlight ? "cf-btn-primary" : "cf-btn-secondary"} px-4 py-2.5 mt-4 text-sm inline-flex items-center justify-center gap-1.5`}
      >
        {plan.ctaLabel} <ArrowRight className="size-3.5" />
      </button>
    </article>
  );
};
