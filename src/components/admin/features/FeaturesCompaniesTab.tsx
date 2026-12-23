import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Save, RotateCcw } from "lucide-react";
import { centralApi, type FeaturesOverview } from "@/services/admin";
import { FEATURE_CATEGORIES, FEATURE_OVERRIDE_LABEL, FEATURE_STATE_LABEL } from "@/lib/features";

function limitValue(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Math.floor(Number(trimmed));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function FeaturesCompaniesTab({ data }: { data: FeaturesOverview }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [justifications, setJustifications] = useState<Record<string, string>>({});
  const [limitDraft, setLimitDraft] = useState<Record<string, string>>({});
  const [limitJustification, setLimitJustification] = useState("");
  const [message, setMessage] = useState("");

  const filtered = data.workspaces.filter((w) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return w.name.toLowerCase().includes(q) || w.slug.toLowerCase().includes(q);
  });

  const detail = useQuery({
    queryKey: ["admin-features", "workspace", workspaceId],
    queryFn: () => centralApi.featureWorkspaceDetail(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const saveOverride = useMutation({
    mutationFn: (input: { feature_key: string; state: "granted" | "revoked" | "clear"; justification: string }) =>
      centralApi.saveWorkspaceFeature({ workspace_id: workspaceId, ...input }),
    onSuccess: () => {
      setMessage("Liberação atualizada. O cache de permissões da empresa foi invalidado.");
      qc.invalidateQueries({ queryKey: ["admin-features"] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const saveLimits = useMutation({
    mutationFn: () =>
      centralApi.saveWorkspaceLimits({
        workspace_id: workspaceId,
        member_limit: limitValue(limitDraft["member_limit"] ?? ""),
        client_limit: limitValue(limitDraft["client_limit"] ?? ""),
        charge_limit: limitValue(limitDraft["charge_limit"] ?? ""),
        message_limit: limitValue(limitDraft["message_limit"] ?? ""),
        justification: limitJustification.trim(),
      }),
    onSuccess: () => {
      setMessage("Limites personalizados salvos.");
      qc.invalidateQueries({ queryKey: ["admin-features"] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const d = detail.data;

  return (
    <div className="space-y-4">
      <section className="cf-card p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="cf-input text-xs flex-1"
            placeholder="Pesquisar empresa por nome ou identificador"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
          {filtered.slice(0, 60).map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                setWorkspaceId(w.id);
                setMessage("");
                setLimitDraft({});
                setLimitJustification("");
              }}
              className={w.id === workspaceId ? "cf-btn-primary px-2.5 py-1 text-[11px]" : "cf-btn-secondary px-2.5 py-1 text-[11px]"}
            >
              {w.name}
              {w.admin_status === "suspended" ? " (suspensa)" : ""}
            </button>
          ))}
          {filtered.length === 0 ? <p className="text-xs text-muted-foreground">Nenhuma empresa encontrada.</p> : null}
        </div>
      </section>

      {message ? (
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}

      {detail.isPending && workspaceId ? <p className="text-xs text-muted-foreground">Carregando empresa...</p> : null}
      {detail.error ? <p className="text-xs" style={{ color: "var(--bad)" }}>{(detail.error as Error).message}</p> : null}

      {d ? (
        <>
          <section className="cf-card p-4 space-y-1">
            <h3 className="text-lg font-semibold">{d.workspace.name}</h3>
            <p className="text-xs text-muted-foreground">
              Plano: <strong>{d.subscription?.plan_name || "Gratuito"}</strong> · Assinatura:{" "}
              <strong>{d.subscription?.status || "trial"}</strong>
              {d.suspended ? " · EMPRESA SUSPENSA (todos os recursos bloqueados)" : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              Recursos efetivos habilitados: <strong>{d.effective.filter((f) => f.enabled).length}</strong> de{" "}
              {d.effective.length}
            </p>
          </section>

          <section className="cf-card p-4 space-y-2">
            <h4 className="text-sm font-semibold">Limites personalizados</h4>
            <p className="text-[11px] text-muted-foreground">
              Substituem apenas o limite efetivo desta empresa. Deixe em branco para herdar o plano. Não alteram o plano
              contratado nem os preços.
            </p>
            <div className="grid gap-2 sm:grid-cols-4">
              {(["member_limit", "client_limit", "charge_limit", "message_limit"] as const).map((key) => (
                <label key={key} className="text-[11px] space-y-1">
                  <span className="text-muted-foreground">
                    {key === "member_limit"
                      ? "Usuários"
                      : key === "client_limit"
                        ? "Clientes"
                        : key === "charge_limit"
                          ? "Cobranças"
                          : "Mensagens/mês"}
                  </span>
                  <input
                    className="cf-input text-xs"
                    inputMode="numeric"
                    placeholder={d.limits?.[key] === null || d.limits?.[key] === undefined ? "Herdar do plano" : String(d.limits[key])}
                    value={limitDraft[key] ?? ""}
                    onChange={(e) => setLimitDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                className="cf-input text-xs flex-1 min-w-[200px]"
                placeholder="Justificativa (obrigatória)"
                value={limitJustification}
                onChange={(e) => setLimitJustification(e.target.value)}
                maxLength={600}
              />
              <button
                type="button"
                disabled={limitJustification.trim().length < 5 || saveLimits.isPending}
                onClick={() => saveLimits.mutate()}
                className="cf-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
              >
                <Save className="h-3 w-3" /> Salvar limites
              </button>
            </div>
          </section>

          {FEATURE_CATEGORIES.map((category) => {
            const items = d.effective.filter((f) => f.category === category);
            if (items.length === 0) return null;
            return (
              <section key={category} className="cf-card p-4">
                <h4 className="text-sm font-semibold mb-2">{category}</h4>
                <ul className="space-y-2">
                  {items.map((f) => {
                    const justification = justifications[f.key] ?? "";
                    return (
                      <li
                        key={f.key}
                        className="grid gap-2 md:grid-cols-[1fr_auto_1fr_auto] md:items-center py-2 border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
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
                            {f.userEffect ? ` · Usuário: ${f.userEffect}` : ""}
                          </p>
                          <p className="text-[11px]" style={{ color: f.enabled ? "var(--good)" : "var(--ink-3)" }}>
                            {f.enabled ? "Habilitado" : "Bloqueado"} — {f.reason}
                          </p>
                        </div>
                        <span
                          className="text-[10px] font-semibold uppercase tracking-wide"
                          style={{ color: f.enabled ? "var(--good)" : "var(--bad)" }}
                        >
                          {f.enabled ? "ativo" : "bloqueado"}
                        </span>
                        <input
                          className="cf-input text-xs"
                          placeholder="Justificativa (obrigatória)"
                          value={justification}
                          onChange={(e) => setJustifications((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          maxLength={600}
                        />
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={justification.trim().length < 5 || saveOverride.isPending}
                            onClick={() =>
                              saveOverride.mutate({ feature_key: f.key, state: "granted", justification: justification.trim() })
                            }
                            className="cf-btn-primary px-2 py-1 text-[10px]"
                          >
                            Liberar
                          </button>
                          <button
                            type="button"
                            disabled={justification.trim().length < 5 || saveOverride.isPending}
                            onClick={() =>
                              saveOverride.mutate({ feature_key: f.key, state: "revoked", justification: justification.trim() })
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
                                saveOverride.mutate({ feature_key: f.key, state: "clear", justification: justification.trim() })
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

          <section className="cf-card p-4">
            <h4 className="text-sm font-semibold mb-2">Histórico de alterações desta empresa</h4>
            {d.history.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhuma alteração registrada.</p>
            ) : (
              <ul className="space-y-1.5">
                {d.history.map((h) => (
                  <li key={h.id} className="text-[11px] border-t pt-1.5" style={{ borderColor: "var(--border)" }}>
                    <span className="font-mono">{new Date(h.created_at).toLocaleString("pt-BR")}</span> · {h.scope} ·{" "}
                    {h.feature_key || h.plan_slug} · {h.previous_state || "—"} → {h.new_state || "—"} ·{" "}
                    <span className="text-muted-foreground">{h.justification}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
