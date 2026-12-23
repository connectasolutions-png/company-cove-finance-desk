import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Lock, Sparkles } from "lucide-react";
import { useMemberAccess } from "@/hooks/useMemberAccess";
import { featureLabel } from "@/lib/features";

/**
 * Etapa 33 — aviso de recurso indisponível para a empresa/usuário.
 * Não bloqueia informações que o usuário já tem direito de consultar: apenas
 * substitui a área de ação do recurso não incluído no plano.
 */
export function FeatureUnavailable({
  featureKey,
  compact = false,
}: {
  featureKey: string;
  compact?: boolean;
}) {
  const { access, featureReason } = useMemberAccess();
  const reason = featureReason(featureKey);
  const planName = access.plan_name ?? "atual";
  const label = featureLabel(featureKey);

  return (
    <section
      className={compact ? "cf-card p-4 space-y-2" : "cf-card p-6 space-y-3"}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2">
        <span
          className="inline-flex h-8 w-8 items-center justify-center rounded-full"
          style={{ backgroundColor: "var(--surface-2, var(--surface))", color: "var(--warn)" }}
        >
          <Lock className="h-4 w-4" />
        </span>
        <div>
          <p className="cf-eyebrow">Recurso não incluído</p>
          <h2 className={compact ? "text-base font-semibold" : "text-xl font-semibold"}>{label}</h2>
        </div>
      </div>
      <p className="text-sm" style={{ color: "var(--ink-2)" }}>
        {reason || `O recurso "${label}" não está disponível no plano ${planName}.`}
      </p>
      <p className="text-xs text-muted-foreground">
        Para utilizar este recurso, consulte os planos disponíveis ou solicite ao administrador da plataforma uma
        liberação específica para a sua empresa. A liberação aparece automaticamente aqui, sem necessidade de trocar de
        plano.
      </p>
      <div className="flex flex-wrap gap-2 pt-1">
        <Link to="/assinatura" className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" /> Consultar planos
        </Link>
        <Link to="/" className="cf-btn-secondary px-3 py-1.5 text-xs">
          Voltar à visão geral
        </Link>
      </div>
    </section>
  );
}

/** Envolve o conteúdo de uma página: mostra o aviso quando o recurso está bloqueado. */
export function FeatureGate({
  featureKey,
  children,
}: {
  featureKey: string;
  children: ReactNode;
}) {
  const { access, loading, canFeature } = useMemberAccess();
  if (loading && !access.features) return <>{children}</>;
  if (!canFeature(featureKey)) return <FeatureUnavailable featureKey={featureKey} />;
  return <>{children}</>;
}
