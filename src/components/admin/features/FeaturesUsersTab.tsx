import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, RotateCcw } from "lucide-react";
import { centralApi, type FeaturesOverview } from "@/services/admin";
import { FEATURE_CATEGORIES } from "@/lib/features";

export function FeaturesUsersTab({ data }: { data: FeaturesOverview }) {
  const qc = useQueryClient();
  const [workspaceId, setWorkspaceId] = useState("");
  const [userId, setUserId] = useState("");
  const [justifications, setJustifications] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  const detail = useQuery({
    queryKey: ["admin-features", "workspace", workspaceId],
    queryFn: () => centralApi.featureWorkspaceDetail(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const save = useMutation({
    mutationFn: (input: { feature_key: string; effect: "allow" | "deny" | "clear"; justification: string }) =>
      centralApi.saveUserFeature({ workspace_id: workspaceId, user_id: userId, ...input }),
    onSuccess: () => {
      setMessage("Permissão individual atualizada. O cache de permissões foi invalidado.");
      qc.invalidateQueries({ queryKey: ["admin-features"] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const d = detail.data;
  const member = d?.members.find((m) => m.user_id === userId);
  const userPerms = new Map(
    (d?.user_permissions ?? []).filter((p) => p.user_id === userId).map((p) => [p.feature_key, p]),
  );

  return (
    <div className="space-y-4">
      <section className="cf-card p-4 grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] space-y-1">
          <span className="text-muted-foreground">Empresa</span>
          <select
            className="cf-input text-xs"
            value={workspaceId}
            onChange={(e) => {
              setWorkspaceId(e.target.value);
              setUserId("");
              setMessage("");
            }}
          >
            <option value="">Selecione uma empresa</option>
            {data.workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] space-y-1">
          <span className="text-muted-foreground">Usuário</span>
          <select
            className="cf-input text-xs"
            value={userId}
            disabled={!d}
            onChange={(e) => {
              setUserId(e.target.value);
              setMessage("");
            }}
          >
            <option value="">Selecione um usuário</option>
            {(d?.members ?? []).map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name || m.email || m.user_id} — {m.job_role || m.role}
                {m.status && m.status !== "active" ? ` (${m.status})` : ""}
              </option>
            ))}
          </select>
        </label>
      </section>

      {message ? (
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}
      {detail.error ? <p className="text-xs" style={{ color: "var(--bad)" }}>{(detail.error as Error).message}</p> : null}

      {d && member ? (
        <>
          <section className="cf-card p-4">
            <p className="text-sm font-medium">
              {member.display_name || member.email}{" "}
              <span className="text-[11px] text-muted-foreground">
                · perfil {member.job_role || member.role} · {member.status || "active"}
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground mt-1">
              As permissões individuais só restringem ou confirmam recursos já disponíveis para a empresa. Elas nunca
              liberam um recurso bloqueado pelo plano ou pelo administrador da plataforma.
            </p>
          </section>

          {FEATURE_CATEGORIES.map((category) => {
            const items = (d.effective ?? []).filter((f) => f.category === category);
            if (items.length === 0) return null;
            return (
              <section key={category} className="cf-card p-4">
                <h4 className="text-sm font-semibold mb-2">{category}</h4>
                <ul className="space-y-2">
                  {items.map((f) => {
                    const perm = userPerms.get(f.key);
                    const justification = justifications[f.key] ?? "";
                    return (
                      <li
                        key={f.key}
                        className="grid gap-2 md:grid-cols-[1fr_auto_1fr_auto] md:items-center py-2 border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{f.label}</p>
                          <p className="text-[11px] text-muted-foreground">
                            Empresa: {f.enabled ? "habilitado" : "bloqueado"} ·{" "}
                            {perm ? `Permissão individual: ${perm.effect === "allow" ? "permitido" : "negado"}` : "Sem permissão individual"}
                          </p>
                        </div>
                        <span
                          className="text-[10px] font-semibold uppercase tracking-wide"
                          style={{
                            color: perm?.effect === "deny" ? "var(--bad)" : perm?.effect === "allow" ? "var(--good)" : "var(--ink-3)",
                          }}
                        >
                          {perm?.effect === "deny" ? "negado" : perm?.effect === "allow" ? "permitido" : "herdado"}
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
                            disabled={justification.trim().length < 5 || save.isPending}
                            onClick={() =>
                              save.mutate({ feature_key: f.key, effect: "allow", justification: justification.trim() })
                            }
                            className="cf-btn-primary px-2 py-1 text-[10px] inline-flex items-center gap-1"
                          >
                            <Save className="h-3 w-3" /> Permitir
                          </button>
                          <button
                            type="button"
                            disabled={justification.trim().length < 5 || save.isPending}
                            onClick={() =>
                              save.mutate({ feature_key: f.key, effect: "deny", justification: justification.trim() })
                            }
                            className="cf-btn-secondary px-2 py-1 text-[10px]"
                          >
                            Negar
                          </button>
                          {perm ? (
                            <button
                              type="button"
                              disabled={justification.trim().length < 5 || save.isPending}
                              onClick={() =>
                                save.mutate({ feature_key: f.key, effect: "clear", justification: justification.trim() })
                              }
                              className="cf-btn-secondary px-2 py-1 text-[10px]"
                              title="Remover permissão individual"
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
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Selecione uma empresa e um usuário para configurar permissões individuais.</p>
      )}
    </div>
  );
}
