import React, { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { PlanCheckoutModal } from "./PlanCheckoutModal";
import { Modal } from "./Modal";
import { useApp } from "@/context/AppContext";
import {
  SELECTED_PLAN_EVENT,
  clearSelectedPlan,
  getOfficialPlan,
  readSelectedPlan,
} from "@/lib/plans";
import { subscriptionApi, type ClaimWorkspaceOption } from "@/services/subscription";
import {
  clearPendingPurchase,
  readPendingPurchase,
  type PendingPurchase,
} from "./PublicPlanPurchaseModal";

/**
 * Preserva o plano escolhido na página institucional durante login/cadastro,
 * ativa a compra pública já paga na empresa do usuário e abre o resumo da
 * contratação quando o usuário está autenticado.
 */
export const PlanCheckoutGate: React.FC = () => {
  const { authenticated, isDemo, notify } = useApp();
  const queryClient = useQueryClient();
  const [planSlug, setPlanSlug] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPurchase | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimDone, setClaimDone] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [workspaceOptions, setWorkspaceOptions] = useState<ClaimWorkspaceOption[]>([]);
  const [workspaceMessage, setWorkspaceMessage] = useState<string | null>(null);
  const [orphanPurchaseId, setOrphanPurchaseId] = useState<string | null>(null);

  useEffect(() => {
    const onLimit = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setLimitMessage(detail || "Limite do plano atingido.");
    };
    window.addEventListener("cf:limit-reached", onLimit);
    return () => window.removeEventListener("cf:limit-reached", onLimit);
  }, []);

  // Carrega a compra pública pendente quando o usuário está autenticado.
  useEffect(() => {
    if (!authenticated || isDemo) {
      setPending(null);
      return;
    }
    setPending(readPendingPurchase());
  }, [authenticated, isDemo]);

  const runClaim = useCallback(
    async (purchase: PendingPurchase, workspaceId?: string) => {
      setClaiming(true);
      setClaimError(null);
      try {
        const result = await subscriptionApi.claim(
          purchase.purchase_id,
          purchase.access_token,
          workspaceId,
        );
        if (result.kind === "select_workspace") {
          setWorkspaceOptions(result.workspaces);
          setWorkspaceMessage(result.message);
          return;
        }
        clearPendingPurchase();
        setPending(null);
        setWorkspaceOptions([]);
        setWorkspaceMessage(null);
        setClaimDone(purchase.plan_name);
        queryClient.invalidateQueries({ queryKey: ["subscription-summary"] });
        notify(`Plano ${purchase.plan_name} ativado na sua empresa.`, "good");
      } catch (err) {
        // Mantém a compra pendente para nova tentativa e informa o motivo.
        setClaimError(
          err instanceof Error ? err.message : "Não foi possível ativar o plano contratado.",
        );
      } finally {
        setClaiming(false);
      }
    },
    [notify, queryClient],
  );

  // Ativa na empresa do usuário autenticado a compra pública já paga (fluxo compra -> conta).
  useEffect(() => {
    if (!pending || claiming || claimDone) return;
    if (workspaceOptions.length > 0) return;
    void runClaim(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  // Etapa 18 — recupera compra paga e não vinculada pelo e-mail autenticado
  // (visitante que pagou e abandonou o checkout antes de criar a conta).
  useEffect(() => {
    if (!authenticated || isDemo) return;
    if (pending || claiming || claimDone) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await subscriptionApi.claim("", "");
        if (cancelled) return;
        if (result.kind === "select_workspace") {
          setOrphanPurchaseId(result.purchaseId);
          setWorkspaceOptions(result.workspaces);
          setWorkspaceMessage(result.message);
          return;
        }
        setClaimDone(result.summary.plan.planName);
        queryClient.invalidateQueries({ queryKey: ["subscription-summary"] });
      } catch {
        // Nenhuma compra órfã para este e-mail — segue o fluxo normal.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, isDemo, pending]);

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

      {claiming && (
        <div className="fixed bottom-24 md:bottom-6 left-4 z-50 cf-card px-4 py-3 text-sm flex items-center gap-2 shadow-lg">
          <Loader2 className="w-4 h-4 animate-spin" /> Ativando o plano contratado na sua empresa...
        </div>
      )}

      {claimError && pending && (
        <div
          role="alert"
          className="fixed bottom-24 md:bottom-6 left-4 z-50 max-w-sm cf-card p-4 space-y-2 shadow-lg"
          style={{ borderColor: "var(--bad)" }}
        >
          <p className="text-sm font-medium">{claimError}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void runClaim(pending)}
              className="cf-btn-primary px-3 py-1.5 text-xs"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => setClaimError(null)}
              className="cf-btn-secondary px-3 py-1.5 text-xs"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      <Modal
        open={workspaceOptions.length > 0}
        onClose={() => setWorkspaceOptions([])}
        title="Escolha a empresa do plano"
      >
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {workspaceMessage ?? "Selecione a empresa que receberá o plano contratado."}
          </p>
          <div className="space-y-2">
            {workspaceOptions.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => {
                  setWorkspaceOptions([]);
                  if (pending) {
                    void runClaim(pending, ws.id);
                  } else if (orphanPurchaseId) {
                    const purchaseId = orphanPurchaseId;
                    setOrphanPurchaseId(null);
                    void runClaim(
                      {
                        purchase_id: purchaseId,
                        access_token: "",
                        plan_slug: "",
                        plan_name: "contratado",
                        billing_type: "",
                        amount_cents: 0,
                      },
                      ws.id,
                    );
                  }
                }}
                className="w-full cf-card p-3 text-left hover:opacity-90 transition-opacity"
              >
                <p className="font-semibold text-sm">{ws.name}</p>
                <p className="text-xs text-muted-foreground">
                  {ws.role === "owner" ? "Proprietário" : "Administrador"}
                </p>
              </button>
            ))}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(claimDone)}
        onClose={() => setClaimDone(null)}
        title="Contratação concluída"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2 text-sm" style={{ color: "var(--good)" }}>
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              O plano {claimDone} foi ativado na sua empresa. Os limites já estão valendo para toda a
              equipe.
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setClaimDone(null)}
              className="cf-btn-secondary px-4 py-2 text-sm"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={() => {
                setClaimDone(null);
                window.location.assign("/assinatura");
              }}
              className="cf-btn-primary px-4 py-2 text-sm"
            >
              Ver minha assinatura
            </button>
          </div>
        </div>
      </Modal>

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
