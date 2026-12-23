import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PlanCheckoutModal } from "./PlanCheckoutModal";
import { useApp } from "@/context/AppContext";
import {
  SELECTED_PLAN_EVENT,
  clearSelectedPlan,
  getOfficialPlan,
  readSelectedPlan,
} from "@/lib/plans";
import { subscriptionApi } from "@/services/subscription";
import { clearPendingPurchase, readPendingPurchase } from "./PublicPlanPurchaseModal";

/**
 * Preserva o plano escolhido na página institucional durante login/cadastro,
 * ativa a compra pública já paga na empresa recém-criada e abre o resumo da
 * contratação quando o usuário está autenticado.
 */
export const PlanCheckoutGate: React.FC = () => {
  const { authenticated, isDemo, notify } = useApp();
  const queryClient = useQueryClient();
  const [planSlug, setPlanSlug] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);

  useEffect(() => {
    const onLimit = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setLimitMessage(detail || "Limite do plano atingido.");
    };
    window.addEventListener("cf:limit-reached", onLimit);
    return () => window.removeEventListener("cf:limit-reached", onLimit);
  }, []);

  // Ativa na empresa recém-criada a compra pública já paga (fluxo compra -> conta)
  useEffect(() => {
    if (!authenticated || isDemo) return;
    const pending = readPendingPurchase();
    if (!pending) return;
    let cancelled = false;
    (async () => {
      try {
        await subscriptionApi.claim(pending.purchase_id, pending.access_token);
        if (cancelled) return;
        clearPendingPurchase();
        queryClient.invalidateQueries({ queryKey: ["subscription-summary"] });
        notify(`Plano ${pending.plan_name} ativado na sua empresa.`, "good");
      } catch {
        // mantém a compra pendente para nova tentativa
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authenticated, isDemo, notify, queryClient]);

  useEffect(() => {
    const sync = () => {
      const stored = readSelectedPlan();
      if (stored && getOfficialPlan(stored)) {
        setPlanSlug(stored);
        if (authenticated && !isDemo) setOpen(true);
      }
    };
    sync();
    window.addEventListener(SELECTED_PLAN_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SELECTED_PLAN_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [authenticated, isDemo]);

  const handleClose = () => {
    setOpen(false);
    clearSelectedPlan();
    setPlanSlug(null);
  };

  const handleActivated = () => {
    queryClient.invalidateQueries({ queryKey: ["subscription-summary"] });
    notify("Plano atualizado com sucesso.", "good");
  };

  if (!authenticated || isDemo) return null;

  return (
    <>
      {limitMessage && (
        <div
          role="alert"
          className="fixed bottom-24 md:bottom-6 right-4 z-50 max-w-sm cf-card p-4 space-y-2 shadow-lg"
          style={{ borderColor: "var(--bad)" }}
        >
          <p className="text-sm font-medium">{limitMessage}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setLimitMessage(null);
                window.location.assign("/assinatura");
              }}
              className="cf-btn-primary px-3 py-1.5 text-xs"
            >
              Conhecer planos superiores
            </button>
            <button
              type="button"
              onClick={() => setLimitMessage(null)}
              className="cf-btn-secondary px-3 py-1.5 text-xs"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
      {planSlug && (
        <PlanCheckoutModal
          open={open}
          planSlug={planSlug}
          onClose={handleClose}
          onActivated={handleActivated}
        />
      )}
    </>
  );
};
