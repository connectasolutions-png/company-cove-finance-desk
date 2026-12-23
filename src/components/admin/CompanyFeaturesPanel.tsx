import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, RotateCcw, ShieldCheck } from "lucide-react";
import { centralApi } from "@/services/admin";
import { FEATURE_CATEGORIES, FEATURE_OVERRIDE_LABEL, FEATURE_STATE_LABEL } from "@/lib/features";

/**
 * Etapa 33 — Área "Funcionalidades e Permissões" dentro do cadastro da empresa.
 * Exibe plano contratado, recursos incluídos, adicionais, bloqueados, limites,
 * liberações temporárias e histórico. Somente administrador global (a rota
 * central-features já exige global_admin no servidor).
 */
function dateTimeBR(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString("pt-BR");
}

function limitText(value: number | null | undefined): string {
  return value === null || value === undefined ? "Ilimitado" : String(value);
}

export function CompanyFeaturesPanel({ workspaceId }: { workspaceId: string }) {
  const qc = useQueryClient();
  const [justifications, setJustifications] = useState<Record<string, string>>({});
  const [expiresDraft, setExpiresDraft] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  const detail = useQuery({
    queryKey: ["admin-features", "workspace", workspaceId],
    queryFn: () => centralApi.featureWorkspaceDetail(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const saveOverride = useMutation({
    mutationFn: (input: {
      feature_key: string;
      state: "granted" | "revoked" | "clear";
      justification: string;
      expires_at?: string | null;
    }) => centralApi.saveWorkspaceFeature({ workspace_id: workspaceId, ...input }),
    onSuccess: () => {
      setMessage("Funcionalidade atualizada e registrada no histórico administrativo.");
      qc.invalidateQueries({ queryKey: ["admin-features"] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const d = detail.data;
  const included = (d?.effective ?? []).filter((f) => f.planState === "included");
  const adminOnly = (d?.effective ?? []).filter((f) => f.planState === "admin_only");
  const blocked = (d?.effective ?? []).filter((f) => f.planState === "blocked");
  const granted = (d?.overrides ?? []).filter((o) => o.state === "granted");
  const revoked = (d?.overrides ?? []).filter((o) => o.state === "revoked");

  return (
    <div className="border-t pt-3 space-y-3" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4" />
        <p className="text-sm font-semibold">Funcionalidades e permissões</p>
      </div>

      {detail.isPending ? (
        <p className="text-xs text-muted-foreground">Carregando funcionalidades da empresa...</p>
      ) : null}
      {detail.isError ? (
        <p role="alert" className="text-xs" style={{ color: "var(--bad)" }}>
          {detail.error instanceof Error ? detail.error.message : "Erro ao carregar funcionalidades."}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}

      {d ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            <p>
              <strong>Plano contratado:</strong> {d.subscription?.plan_name || "Sem plano"} (
              {d.subscription?.status || "sem assinatura"})
            </p>
            <p>
              <strong>Limites efetivos:</strong> usuários {limitText(d.limits?.member_limit)} · clientes{" "}
              {limitText(d.limits?.client_limit)} · cobranças {limitText(d.limits?.charge_limit)} · mensagens{" "}
              {limitText(d.limits?.message_limit)}
            </p>
            <p>
              <strong>Incluídos no plano:</strong> {included.length}
            </p>
            <p>
              <strong>Adicionais liberados:</strong> {granted.length} · <strong>Bloqueados manualmente:</strong>{" "}
              {revoked.length}
            </p>
            <p>
              <strong>Somente com liberação:</strong> {adminOnly.length} · <strong>Não contratados:</strong>{" "}
              {blocked.length}
            </p>
            <p>
              <strong>Situação da empresa:</strong> {d.suspended ? "Suspensa" : "Ativa"}
            </p>
          </div>

          {granted.length > 0 ? (
            <div className="text-xs">
              <p className="font-semibold uppercase text-muted-foreground mb-1">Liberações adicionais</p>
              <ul className="space-y-1">
                {granted.map((o) => (
                  <li key={o.feature_key} className="flex flex-wrap items-center gap-1.5">
                    <span>{o.feature_key}</span>
                    {o.expires_at ? (
                      <span className="inline-flex items-center gap-1" style={{ color: "var(--warn)" }}>
                        <Clock className="h-3 w-3" /> temporário até {dateTimeBR(o.expires_at)}
                      </span>
                    ) : (
                      <span style={{ color: "var(--good)" }}>permanente</span>
                    )}
                    <span className="text-muted-foreground">· {o.justification}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {FEATURE_CATEGORIES.map((category) => {
            const items = d.effective.filter((f) => f.category === category);
            if (items.length === 0) return null;
            return (
              <section key={category} className="cf-card p-3">
                <h4 className="text-xs font-semibold mb-2">{category}</h4>
                <ul className="space-y-2">
                  {items.map((f) => {
                    const justification = justifications[f.key] ?? "";
                    const expiresLocal = expiresDraft[f.key] ?? "";
                    const expiresIso = expiresLocal ? new Date(expiresLocal).toISOString() : null;
                    const badge = f.temporary
                      ? "temporário"
                      : f.override === "granted"
                        ? "liberado adicionalmente"
                        : f.override === "revoked"
                          ? "bloqueado"
                          : f.planState === "included"
                            ? "disponível"
                            : f.planState === "admin_only"
                              ? "não contratado"
                              : "bloqueado";
                    const color = f.enabled ? (f.temporary ? "var(--warn)" : "var(--good)") : "var(--bad)";
                    return (
                      <li
                        key={f.key}
                        className="grid gap-2 md:grid-cols-[1fr_auto_1fr_auto] md:items-center py-2 border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium">
                            {f.label}
                            {f.special ? (
                              <span className="ml-2 text-[10px] uppercase" style={{ color: "var(--warn)" }}>
                                especial
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Plano: {FEATURE_STATE_LABEL[f.planState as keyof typeof FEATURE_STATE_LABEL] ?? f.planState}
                            {f.override
                              ? ` · ${FEATURE_OVERRIDE_LABEL[f.override as keyof typeof FEATURE_OVERRIDE_LABEL] ?? f.override}`
                              : ""}
                            {f.overrideExpiresAt ? ` · até ${dateTimeBR(f.overrideExpiresAt)}` : ""}
                          </p>
                          <p className="text-[11px]" style={{ color: f.enabled ? "var(--good)" : "var(--ink-3)" }}>
                            {f.enabled ? "Habilitado" : "Bloqueado"} — {f.reason}
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color }}>
                          {badge}
                        </span>
                        <div className="space-y-1">
                          <input
                            className="cf-input text-xs"
                            placeholder="Justificativa (obrigatória)"
                            value={justification}
                            onChange={(e) => setJustifications((prev) => ({ ...prev, [f.key]: e.target.value }))}
                            maxLength={600}
                          />
                          <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                            <span>Expira em (opcional):</span>
                            <input
                              type="datetime-local"
                              className="cf-input text-[10px] py-0.5"
                              value={expiresLocal}
                              onChange={(e) => setExpiresDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                            />
                          </label>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            disabled={justification.trim().length < 5 || saveOverride.isPending}
                            onClick={() =>
                              saveOverride.mutate({
                                feature_key: f.key,
                                state: "granted",
                                justification: justification.trim(),
                                expires_at: expiresIso,
                              })
                            }
                            className="cf-btn-primary px-2 py-1 text-[10px]"
                          >
                            {expiresIso ? "Liberar temporário" : "Liberar"}
                          </button>
                          <button
                            type="button"
                            disabled={justification.trim().length < 5 || saveOverride.isPending}
                            onClick={() =>
                              saveOverride.mutate({
                                feature_key: f.key,
                                state: "revoked",
                                justification: justification.trim(),
                              })
                            }
                            className="cf-btn-secondary px-2 py-1 text-[10px]"
                          >
                            Bloquear
                          </button>
                          {f.override ? (
                            <button
                              type="button"
                              disabled={justification.trim().length < 5 || saveOverride.isPending}
                              onClick={() =>
                                saveOverride.mutate({
                                  feature_key: f.key,
                                  state: "clear",
                                  justification: justification.trim(),
                                })
                              }
                              className="cf-btn-secondary px-2 py-1 text-[10px] inline-flex items-center gap-1"
                              title="Remover liberação/bloqueio individual"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          <div className="text-xs">
            <p className="font-semibold uppercase text-muted-foreground mb-1">Histórico de alterações</p>
            {d.history.length === 0 ? (
              <p className="text-muted-foreground">Nenhuma alteração registrada para esta empresa.</p>
            ) : (
              <ul className="space-y-1">
                {d.history.slice(0, 20).map((h) => (
                  <li key={h.id}>
                    {dateTimeBR(h.created_at)} · {h.scope} · {h.feature_key || "—"} · {h.previous_state || "—"} →{" "}
                    {h.new_state || "—"}
                    {h.justification ? ` · ${h.justification}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
