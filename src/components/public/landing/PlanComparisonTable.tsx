import React, { useState } from "react";
import { Check, ChevronDown, Minus, ShieldCheck } from "lucide-react";
import { OFFICIAL_PLANS, formatPlanLimit } from "@/lib/plans";
import {
  buildComparisonGroups,
  planFeatureState,
  type PlanFeatureMatrix,
  type PublicCatalogEntry,
} from "@/lib/planComparison";

interface PlanComparisonTableProps {
  matrix: PlanFeatureMatrix;
  catalog?: PublicCatalogEntry[] | null;
}

function StateCell({ state }: { state: "included" | "blocked" | "admin_only" }) {
  if (state === "included") {
    return (
      <span className="cf-plan-cell cf-plan-cell-yes" title="Incluído no plano">
        <Check className="size-4" aria-hidden="true" />
        <span className="sr-only">Incluído</span>
      </span>
    );
  }
  if (state === "admin_only") {
    return (
      <span className="cf-plan-cell cf-plan-cell-cond" title="Mediante liberação administrativa">
        <ShieldCheck className="size-4" aria-hidden="true" />
        <span className="sr-only">Mediante liberação administrativa</span>
      </span>
    );
  }
  return (
    <span className="cf-plan-cell cf-plan-cell-no" title="Não incluído">
      <Minus className="size-4" aria-hidden="true" />
      <span className="sr-only">Não incluído</span>
    </span>
  );
}

function limitText(value: number | null): string {
  return value === null ? "Ilimitado" : formatPlanLimit(value);
}

const LIMIT_ROWS: Array<{ label: string; value: (plan: (typeof OFFICIAL_PLANS)[number]) => string }> = [
  { label: "Preço", value: (plan) => `${plan.priceLabel} · ${plan.periodLabel}` },
  { label: "Limite de clientes", value: (plan) => limitText(plan.clientLimit) },
  { label: "Limite de usuários", value: (plan) => limitText(plan.memberLimit) },
  { label: "Limite de cobranças", value: (plan) => limitText(plan.chargeLimit) },
  { label: "Limite de mensagens", value: (plan) => limitText(plan.messageLimit) },
  {
    label: "Instâncias de WhatsApp",
    value: (plan) =>
      plan.whatsappInstances === null || plan.whatsappInstances === undefined
        ? "Ilimitado"
        : `${plan.whatsappInstances}`,
  },
  {
    label: "Consumo de IA por mês",
    value: (plan) => {
      if (plan.isUnlimited) return "Ilimitado";
      if (!plan.aiLimitMonth) return "Não incluído";
      return formatPlanLimit(plan.aiLimitMonth);
    },
  },
  {
    label: "Evolution API própria",
    value: (plan) => (plan.allowOwnEvolution ? "Incluído" : "Não incluído"),
  },
  {
    label: "White Label e domínio próprio",
    value: (plan) => (plan.allowWhiteLabel ? "Mediante liberação" : "Não incluído"),
  },
  {
    label: "Acesso administrativo",
    value: (plan) => (plan.allowWhiteLabel ? "Completo (White Label)" : "Básico da plataforma"),
  },
];

/** Diferenças essenciais entre os planos, exibidas sempre (sem precisar expandir). */
const ESSENTIAL_DIFFS: Array<{ title: string; text: string }> = [
  {
    title: "Gratuito → Básico",
    text: "Sai do teste de 7 dias e passa a ter 100 clientes, 100 cobranças/mês, 300 mensagens e régua de cobrança com contratos recorrentes.",
  },
  {
    title: "Básico → Pro",
    text: "Libera automação no WhatsApp (2 instâncias), campanhas, recuperação de inadimplência, acordos, agente de IA (500 usos/mês) e 2 usuários.",
  },
  {
    title: "Pro → Business",
    text: "Sobe para 5 usuários, 5 instâncias de WhatsApp, 2.000 cobranças, 5.000 mensagens, API pública v1/v2, webhooks e White Label mediante liberação.",
  },
  {
    title: "Business → Vitalício",
    text: "Pagamento único de R$ 99,90: usuários, clientes, cobranças, mensagens e WhatsApp ilimitados, sem mensalidade e sem renovação.",
  },
];

export const PlanComparisonTable: React.FC<PlanComparisonTableProps> = ({ matrix, catalog }) => {
  const [open, setOpen] = useState(false);
  const groups = buildComparisonGroups(catalog ?? null);

  return (
    <div className="mt-10">
      <div className="cf-plan-diff-grid grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-4">
        {ESSENTIAL_DIFFS.map((diff) => (
          <div key={diff.title} className="cf-plan-diff-item p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
              {diff.title}
            </p>
            <p className="text-xs mt-1.5 leading-relaxed" style={{ color: "var(--ink-2)" }}>
              {diff.text}
            </p>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="cf-plan-comparison"
        className="cf-plan-compare-toggle w-full flex items-center justify-between gap-3 px-5 py-4 text-left"
      >
        <span className="min-w-0">
          <span className="block font-display text-lg font-semibold">Compare todos os recursos</span>
          <span className="block text-xs mt-0.5" style={{ color: "var(--ink-2)" }}>
            Limites, preços e recurso por recurso o que está incluído em cada plano.
          </span>
        </span>
        <ChevronDown
          className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div id="cf-plan-comparison" className="mt-4">
          <div className="cf-plan-legend flex flex-wrap gap-4 text-[11px] mb-3" style={{ color: "var(--ink-2)" }}>
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5" style={{ color: "var(--good)" }} /> Incluído no plano
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5" style={{ color: "var(--warn)" }} /> Mediante liberação administrativa
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Minus className="size-3.5" style={{ color: "var(--ink-3)" }} /> Não incluído
            </span>
          </div>

          {/* Desktop / tablet: tabela comparativa */}
          <div className="hidden md:block cf-plan-table-wrap">
            <table className="cf-plan-table w-full text-sm">
              <caption className="sr-only">Comparativo de limites e recursos por plano</caption>
              <thead>
                <tr>
                  <th scope="col" className="text-left">Recurso</th>
                  {OFFICIAL_PLANS.map((plan) => (
                    <th key={plan.slug} scope="col" className="text-center">
                      <span className="block font-display font-semibold">{plan.name}</span>
                      <span className="block text-[11px] font-normal font-mono-num" style={{ color: "var(--ink-3)" }}>
                        {plan.priceLabel}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="cf-plan-group-row">
                  <th colSpan={OFFICIAL_PLANS.length + 1} scope="colgroup">
                    Limites e condições
                  </th>
                </tr>
                {LIMIT_ROWS.map((row) => (
                  <tr key={row.label}>
                    <th scope="row" className="text-left font-medium">{row.label}</th>
                    {OFFICIAL_PLANS.map((plan) => (
                      <td key={plan.slug} className="text-center text-xs font-mono-num" style={{ color: "var(--ink-2)" }}>
                        {row.value(plan)}
                      </td>
                    ))}
                  </tr>
                ))}
                {groups.map((group) => (
                  <React.Fragment key={group.category}>
                    <tr className="cf-plan-group-row">
                      <th colSpan={OFFICIAL_PLANS.length + 1} scope="colgroup">
                        {group.category}
                      </th>
                    </tr>
                    {group.features.map((feature) => (
                      <tr key={feature.key}>
                        <th scope="row" className="text-left font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            {feature.label}
                            {feature.special && (
                              <span className="cf-plan-special-dot" title="Recurso especial" aria-label="Recurso especial" />
                            )}
                          </span>
                          <span className="block text-[11px] font-normal mt-0.5" style={{ color: "var(--ink-3)" }}>
                            {feature.description}
                          </span>
                        </th>
                        {OFFICIAL_PLANS.map((plan) => (
                          <td key={plan.slug} className="text-center">
                            <StateCell state={planFeatureState(matrix, plan.slug, feature.key)} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: um bloco por categoria, sem rolagem horizontal */}
          <div className="md:hidden space-y-4">
            <section className="cf-card p-4">
              <h4 className="font-display font-semibold text-sm mb-3">Limites e condições</h4>
              <div className="space-y-3">
                {LIMIT_ROWS.map((row) => (
                  <div key={row.label} className="cf-plan-mobile-feature">
                    <p className="text-xs font-medium">{row.label}</p>
                    <div className="mt-1.5 grid grid-cols-5 gap-1">
                      {OFFICIAL_PLANS.map((plan) => (
                        <div key={plan.slug} className="flex flex-col items-center gap-1 text-center">
                          <span className="text-[9px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                            {plan.name}
                          </span>
                          <span className="text-[10px] font-mono-num leading-tight" style={{ color: "var(--ink-2)" }}>
                            {row.value(plan)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
            {groups.map((group) => (
              <section key={group.category} className="cf-card p-4">
                <h4 className="font-display font-semibold text-sm mb-3">{group.category}</h4>
                <div className="space-y-3">
                  {group.features.map((feature) => (
                    <div key={feature.key} className="cf-plan-mobile-feature">
                      <p className="text-xs font-medium flex items-center gap-1.5">
                        {feature.label}
                        {feature.special && <span className="cf-plan-special-dot" aria-label="Recurso especial" />}
                      </p>
                      <div className="mt-1.5 grid grid-cols-5 gap-1">
                        {OFFICIAL_PLANS.map((plan) => (
                          <div key={plan.slug} className="flex flex-col items-center gap-1 text-center">
                            <span className="text-[9px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                              {plan.name}
                            </span>
                            <StateCell state={planFeatureState(matrix, plan.slug, feature.key)} />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
