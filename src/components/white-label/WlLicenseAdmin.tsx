import { useCallback, useEffect, useState } from "react";
import { Ban, CheckCircle2, Clock, PlayCircle } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type WlAddonRow, type WlEntitlementPayload, type WlPlanRow } from "@/services/advanced";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dateBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("pt-BR");
}

/** Etapa 63 — administração de licenças dos compradores White Label (administrador principal). */
export function WlLicenseAdmin({
  partners,
  plans,
  addons,
  onChanged,
}: {
  partners: Array<{ id: string; name: string }>;
  plans: WlPlanRow[];
  addons: WlAddonRow[];
  onChanged: () => void;
}) {
  const { notify } = useApp();
  const [partnerId, setPartnerId] = useState(partners[0]?.id ?? "");
  const [data, setData] = useState<WlEntitlementPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState("");
  const [trialDays, setTrialDays] = useState("14");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!partnerId && partners[0]?.id) setPartnerId(partners[0].id);
  }, [partners, partnerId]);

  const load = useCallback(async () => {
    if (!partnerId) return;
    setLoading(true);
    try {
      const res = await advancedApi.whiteLabel.entitlement(partnerId);
      setData(res);
      setExpiresAt(res.entitlement.expires_at ? res.entitlement.expires_at.slice(0, 10) : "");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar a licença.", "bad");
    } finally {
      setLoading(false);
    }
  }, [partnerId, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeStatus(status: string) {
    if (reason.trim().length < 5) {
      notify("Informe o motivo (mínimo 5 caracteres) para alterar a situação da licença.", "bad");
      return;
    }
    setBusy(status);
    try {
      await advancedApi.whiteLabel.licenseStatus({
        partner_id: partnerId,
        status,
        reason: reason.trim(),
        trial_days: status === "trial" ? Number(trialDays) || 14 : undefined,
        expires_at: expiresAt ? `${expiresAt}T23:59:59Z` : null,
      });
      notify("Situação da licença atualizada e registrada na auditoria.", "good");
      setReason("");
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao alterar a licença.", "bad");
    } finally {
      setBusy(null);
    }
  }

  async function toggleAddon(addonId: string, contract: boolean) {
    setBusy(addonId);
    try {
      await advancedApi.whiteLabel.licenseAddon({
        partner_id: partnerId,
        addon_id: addonId,
        contract,
        reason: reason.trim() || (contract ? "Contratação de adicional" : "Cancelamento de adicional"),
      });
      notify(contract ? "Adicional contratado." : "Adicional cancelado.", "good");
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao atualizar adicional da licença.", "bad");
    } finally {
      setBusy(null);
    }
  }

  const ent = data?.entitlement;
  const activeAddonIds = new Set(
    (data?.partner_addons ?? [])
      .filter((r) => String(r["status"] ?? "") === "active")
      .map((r) => String(r["addon_id"] ?? "")),
  );

  return (
    <div className="space-y-4">
      <section className="cf-card p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[220px]">
            <p className="text-[11px] text-muted-foreground mb-1">Comprador White Label</p>
            <select className="cf-input text-xs" value={partnerId} onChange={(e) => setPartnerId(e.target.value)}>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground mb-1">Vencimento (opcional)</p>
            <input type="date" className="cf-input text-xs" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground mb-1">Dias de avaliação</p>
            <input className="cf-input text-xs max-w-[90px]" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} />
          </div>
          <div className="flex-1 min-w-[220px]">
            <p className="text-[11px] text-muted-foreground mb-1">Motivo da alteração (auditoria)</p>
            <input
              className="cf-input text-xs"
              placeholder="Ex.: contratação do plano White Label Pro"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null || !partnerId}
            onClick={() => void changeStatus("active")}
            className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Reativar / ativar
          </button>
          <button
            type="button"
            disabled={busy !== null || !partnerId}
            onClick={() => void changeStatus("trial")}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <Clock className="h-3.5 w-3.5" /> Iniciar avaliação
          </button>
          <button
            type="button"
            disabled={busy !== null || !partnerId}
            onClick={() => void changeStatus("suspended")}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <Ban className="h-3.5 w-3.5" /> Suspender
          </button>
          <button
            type="button"
            disabled={busy !== null || !partnerId}
            onClick={() => void changeStatus("cancelled")}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <PlayCircle className="h-3.5 w-3.5" /> Cancelar licença
          </button>
        </div>
      </section>

      {loading ? <p className="text-xs text-muted-foreground">Carregando licença...</p> : null}

      {ent ? (
        <>
          <section className="cf-card p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div>
              <p className="text-muted-foreground">Plano</p>
              <p className="font-semibold">{ent.plan_name || "—"}</p>
              <p className="text-[11px] text-muted-foreground">{money(ent.price_cents)} · {ent.periodicity}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Situação</p>
              <p className="font-semibold">{ent.license_status}</p>
              <p className="text-[11px] text-muted-foreground">
                {ent.license_active ? "Licença utilizável" : "Licença bloqueada"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Limites efetivos</p>
              <p className="font-semibold">{ent.max_companies} empresas · {ent.max_users} usuários</p>
              <p className="text-[11px] text-muted-foreground">{ent.max_ai_requests_month} solicitações de IA/mês</p>
            </div>
            <div>
              <p className="text-muted-foreground">Vencimento / avaliação</p>
              <p className="font-semibold">{dateBR(ent.expires_at)}</p>
              <p className="text-[11px] text-muted-foreground">Avaliação até {dateBR(ent.trial_ends_at)}</p>
            </div>
          </section>

          <section className="cf-card p-4 space-y-2">
            <h3 className="text-sm font-semibold">Módulos efetivos ({ent.effective_modules.length})</h3>
            <div className="flex flex-wrap gap-1.5">
              {ent.effective_modules.map((m) => (
                <span key={m} className="rounded-full px-2.5 py-1 text-[11px]" style={{ backgroundColor: "var(--card-2)" }}>
                  {m}
                </span>
              ))}
              {ent.effective_modules.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum módulo liberado pela licença atual.</p>
              ) : null}
            </div>
          </section>

          <section className="cf-card p-4 space-y-2">
            <h3 className="text-sm font-semibold">Adicionais contratáveis</h3>
            <div className="grid gap-2 md:grid-cols-2">
              {addons.map((a) => {
                const contracted = activeAddonIds.has(a.id);
                return (
                  <article key={a.id} className="rounded-lg p-3 space-y-1" style={{ backgroundColor: "var(--card-2)" }}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold">{a.name}</p>
                      <span className="text-[10px] text-muted-foreground">{contracted ? "Contratado" : "Não contratado"}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {money(a.price_cents)} · {a.periodicity} · +{a.extra_companies} empresas · +{a.extra_users} usuários · +
                      {a.extra_ai_requests_month} IA/mês
                    </p>
                    <button
                      type="button"
                      disabled={busy !== null || !a.active}
                      onClick={() => void toggleAddon(a.id, !contracted)}
                      className={contracted ? "cf-btn-secondary px-2.5 py-1 text-[11px]" : "cf-btn-primary px-2.5 py-1 text-[11px]"}
                    >
                      {contracted ? "Cancelar adicional" : "Contratar adicional"}
                    </button>
                  </article>
                );
              })}
              {addons.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum adicional cadastrado no catálogo.</p>
              ) : null}
            </div>
          </section>

          <section className="cf-card p-4 space-y-2">
            <h3 className="text-sm font-semibold">Histórico de alterações da licença</h3>
            <ul className="space-y-1.5 text-[11px]">
              {(data?.events ?? []).map((ev) => (
                <li key={String(ev["id"])} className="border-t pt-1.5" style={{ borderColor: "var(--line)" }}>
                  <span className="font-medium">{String(ev["event_type"] ?? "")}</span> ·{" "}
                  {dateBR(ev["created_at"])} · {String(ev["reason"] ?? "") || "sem motivo informado"}
                </li>
              ))}
              {(data?.events ?? []).length === 0 ? (
                <li className="text-muted-foreground">Nenhuma alteração registrada.</li>
              ) : null}
            </ul>
          </section>
        </>
      ) : null}

      {plans.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Cadastre planos White Label na aba "Planos White Label" para vincular às licenças.
        </p>
      ) : null}
    </div>
  );
}
