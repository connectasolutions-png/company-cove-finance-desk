import { useState } from "react";
import type { FeaturesOverview } from "@/services/admin";
import { featureLabel } from "@/lib/features";

const SCOPE_LABEL: Record<string, string> = {
  plan: "Plano",
  catalog: "Catálogo",
  workspace: "Empresa",
  limits: "Limites",
  user: "Usuário",
};

export function FeaturesHistoryTab({ data }: { data: FeaturesOverview }) {
  const [scope, setScope] = useState("");
  const rows = data.history.filter((h) => (scope ? h.scope === scope : true));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setScope("")}
          className={scope === "" ? "cf-btn-primary px-2.5 py-1 text-[11px]" : "cf-btn-secondary px-2.5 py-1 text-[11px]"}
        >
          Todos
        </button>
        {Object.entries(SCOPE_LABEL).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setScope(key)}
            className={scope === key ? "cf-btn-primary px-2.5 py-1 text-[11px]" : "cf-btn-secondary px-2.5 py-1 text-[11px]"}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="cf-card p-4">
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma alteração registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1.5 pr-2">Data</th>
                  <th className="py-1.5 pr-2">Escopo</th>
                  <th className="py-1.5 pr-2">Empresa</th>
                  <th className="py-1.5 pr-2">Plano</th>
                  <th className="py-1.5 pr-2">Recurso</th>
                  <th className="py-1.5 pr-2">Anterior</th>
                  <th className="py-1.5 pr-2">Novo</th>
                  <th className="py-1.5 pr-2">Justificativa</th>
                  <th className="py-1.5">Administrador</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((h) => (
                  <tr key={h.id} className="border-t align-top" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-2 font-mono whitespace-nowrap">
                      {new Date(h.created_at).toLocaleString("pt-BR")}
                    </td>
                    <td className="py-1.5 pr-2">{SCOPE_LABEL[h.scope] ?? h.scope}</td>
                    <td className="py-1.5 pr-2">{h.workspace_name || "—"}</td>
                    <td className="py-1.5 pr-2">{h.plan_slug || "—"}</td>
                    <td className="py-1.5 pr-2">{h.feature_key ? featureLabel(h.feature_key) : "—"}</td>
                    <td className="py-1.5 pr-2 break-all max-w-[160px]">{h.previous_state || "—"}</td>
                    <td className="py-1.5 pr-2 break-all max-w-[160px]">{h.new_state || "—"}</td>
                    <td className="py-1.5 pr-2 max-w-[220px]">{h.justification || "—"}</td>
                    <td className="py-1.5 font-mono text-[10px]">{h.actor_user_id ? h.actor_user_id.slice(0, 8) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
