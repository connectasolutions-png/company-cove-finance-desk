import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, RefreshCw, Search } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/advanced/PageHeader";
import { engagementApi, type ActivityRow } from "@/services/engagement";

const ENTITY_LABEL: Record<string, string> = {
  client: "Cliente",
  charge: "Cobrança",
  contract: "Contrato",
  member: "Equipe",
  onboarding: "Configuração",
  integration: "Integração",
};

const ENTITY_OPTIONS = [
  { value: "", label: "Todas as entidades" },
  { value: "client", label: "Clientes" },
  { value: "charge", label: "Cobranças" },
  { value: "contract", label: "Contratos" },
  { value: "member", label: "Equipe e permissões" },
  { value: "onboarding", label: "Configuração inicial" },
];

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function actionTone(action: string): string {
  if (action.includes("deleted") || action.includes("cancelled") || action.includes("removed")) return "var(--bad)";
  if (action.includes("created") || action.includes("confirmed") || action.includes("approved")) return "var(--good)";
  if (action.includes("permission") || action.includes("invited")) return "var(--warn)";
  return "var(--info)";
}

export const ActivityPanel: React.FC = () => {
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entityType, setEntityType] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await engagementApi.activity.list({
        limit: 120,
        entity_type: entityType || undefined,
        search: query || undefined,
      });
      setItems(res.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o histórico.");
    } finally {
      setLoading(false);
    }
  }, [entityType, query]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<string, ActivityRow[]>();
    for (const row of items) {
      const day = row.created_at.slice(0, 10);
      const list = map.get(day) ?? [];
      list.push(row);
      map.set(day, list);
    }
    return Array.from(map.entries());
  }, [items]);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Governança e rastreabilidade"
        title="Histórico de atividades"
        description="Registro de quem fez o quê e quando: criação e edição de clientes, cobranças, cancelamentos, pagamentos, contratos, aprovações e alterações de permissões. Nenhum segredo, token ou documento sensível é armazenado aqui."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </button>
        }
      />

      <div className="cf-card p-3 flex flex-col sm:flex-row gap-2">
        <label className="flex-1 min-w-0">
          <span className="sr-only">Buscar no histórico</span>
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--ink-3)" }}
              aria-hidden="true"
            />
            <input
              className="cf-input w-full pl-9"
              placeholder="Buscar por descrição, entidade ou autor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setQuery(search.trim());
              }}
            />
          </div>
        </label>
        <label className="sm:w-56">
          <span className="sr-only">Filtrar por entidade</span>
          <select
            className="cf-input w-full"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setQuery(search.trim())}
          className="cf-btn-primary px-4 py-2 text-xs"
        >
          Filtrar
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="cf-card p-4 text-sm border"
          style={{ borderColor: "var(--bad)", color: "var(--bad)" }}
        >
          {error}
        </div>
      ) : null}

      {loading && items.length === 0 ? (
        <div className="cf-card p-6 space-y-3" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 rounded-lg animate-pulse" style={{ backgroundColor: "var(--card-2)" }} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Activity className="w-6 h-6" />}
          title="Nenhuma atividade registrada ainda"
          hint="As ações realizadas na sua empresa aparecerão aqui automaticamente."
        />
      ) : (
        <div className="space-y-4">
          {grouped.map(([day, rows]) => (
            <section key={day} className="cf-card p-4">
              <h2 className="cf-eyebrow mb-3">
                {new Date(`${day}T12:00:00`).toLocaleDateString("pt-BR", {
                  weekday: "long",
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                })}
              </h2>
              <ul className="space-y-2">
                {rows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-3 rounded-xl border"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0 hidden sm:block"
                      style={{ backgroundColor: actionTone(row.action) }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                        {row.action_label}
                        {row.entity_label ? ` · ${row.entity_label}` : ""}
                      </p>
                      <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-2)" }}>
                        {row.summary || "—"}
                      </p>
                      <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-3)" }}>
                        {row.actor_name || row.actor_email || "Sistema"}
                        {row.actor_email && row.actor_name ? ` (${row.actor_email})` : ""}
                        {row.entity_type ? ` · ${ENTITY_LABEL[row.entity_type] ?? row.entity_type}` : ""}
                      </p>
                    </div>
                    <time
                      className="text-[11px] font-mono-num shrink-0"
                      style={{ color: "var(--ink-3)" }}
                      dateTime={row.created_at}
                    >
                      {formatDateTime(row.created_at)}
                    </time>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
