import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, FlaskConical, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type PaymentHomologationPayload, type PaymentHomologationRow } from "@/services/financeEcosystem";
import { StatCard } from "@/components/advanced/PageHeader";

const STATUS_LABEL: Record<string, string> = {
  homologated: "Homologada",
  pending_homologation: "Homologação pendente",
  not_configured: "Não configurada",
  auth_error: "Falha de autenticação",
  not_implemented: "Não implementada",
  disabled: "Desativada",
};

const STATUS_STYLE: Record<string, { color: string; bg: string }> = {
  homologated: { color: "var(--good)", bg: "color-mix(in srgb, var(--good) 12%, transparent)" },
  pending_homologation: { color: "var(--warn)", bg: "color-mix(in srgb, var(--warn) 12%, transparent)" },
  not_configured: { color: "var(--ink-2)", bg: "color-mix(in srgb, var(--ink-2) 10%, transparent)" },
  auth_error: { color: "var(--bad)", bg: "color-mix(in srgb, var(--bad) 12%, transparent)" },
  not_implemented: { color: "var(--ink-2)", bg: "color-mix(in srgb, var(--ink-2) 10%, transparent)" },
  disabled: { color: "var(--ink-2)", bg: "color-mix(in srgb, var(--ink-2) 10%, transparent)" },
};

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export const PaymentHomologationPanel: React.FC = () => {
  const { notify } = useApp();
  const [payload, setPayload] = useState<PaymentHomologationPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string>("");
  const [provider, setProvider] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPayload(await financeEcosystemApi.paymentHomologation.status());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar a homologação de pagamentos.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const providers = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of payload?.rows ?? []) map.set(r.provider, r.provider_label);
    return Array.from(map.entries());
  }, [payload]);

  const rows = useMemo(() => {
    const all = payload?.rows ?? [];
    return provider ? all.filter((r) => r.provider === provider) : all;
  }, [payload, provider]);

  const run = async (row: PaymentHomologationRow) => {
    const key = `${row.provider}:${row.resource}`;
    setBusy(key);
    try {
      const res = await financeEcosystemApi.paymentHomologation.run(row.provider, row.resource);
      notify(`${row.provider_label} · ${row.resource_label}: ${res.message}`, res.ok ? "good" : "bad");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao executar o teste real.", "bad");
    } finally {
      setBusy("");
    }
  };

  const summary = payload?.summary;

  return (
    <section className="cf-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Meios de pagamento</p>
          <h2 className="text-lg font-display font-bold" style={{ color: "var(--ink)" }}>
            Homologação técnica dos meios de pagamento
          </h2>
          <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
            Matriz recurso × provedor. O teste executa verificação real de credencial no provedor; nenhum pagamento
            fictício é usado como evidência de homologação.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="cf-btn-secondary px-3 py-2 text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Recursos × provedores" value={String(summary.total)} />
          <StatCard label="Implementados" value={String(summary.implemented)} />
          <StatCard label="Homologados" value={String(summary.homologated)} tone="good" />
          <StatCard label="Pendentes" value={String(summary.pending)} tone="warn" />
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {([["", "Todos"], ...providers] as Array<[string, string]>).map(([key, label]) => {
          const active = provider === key;
          return (
            <button
              key={key || "all"}
              type="button"
              onClick={() => setProvider(key)}
              className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
              style={{
                backgroundColor: active ? "var(--accent)" : "transparent",
                color: active ? "#fff" : "var(--ink-2)",
                borderColor: active ? "var(--accent)" : "var(--line)",
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {loading && !payload ? (
        <p className="text-sm" style={{ color: "var(--ink-2)" }}>Carregando matriz de pagamentos...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ color: "var(--ink-3)" }}>
                <th className="text-left py-2 pr-3">Provedor</th>
                <th className="text-left py-2 pr-3">Recurso</th>
                <th className="text-left py-2 pr-3">Implementação</th>
                <th className="text-left py-2 pr-3">Conexão</th>
                <th className="text-left py-2 pr-3">Homologação</th>
                <th className="text-left py-2 pr-3">Último teste</th>
                <th className="text-right py-2">Ação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const style = STATUS_STYLE[row.homologation_status] ?? STATUS_STYLE["not_configured"];
                const key = `${row.provider}:${row.resource}`;
                return (
                  <tr key={key} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3 font-semibold" style={{ color: "var(--ink)" }}>{row.provider_label}</td>
                    <td className="py-2 pr-3" style={{ color: "var(--ink-2)" }}>{row.resource_label}</td>
                    <td className="py-2 pr-3" style={{ color: row.implemented ? "var(--good)" : "var(--ink-3)" }}>
                      {row.implemented ? "Implementado" : "Não implementado"}
                    </td>
                    <td className="py-2 pr-3" style={{ color: "var(--ink-2)" }}>{row.connection_status}</td>
                    <td className="py-2 pr-3">
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ color: style.color, backgroundColor: style.bg }}
                      >
                        {row.homologation_status === "homologated" ? <CheckCircle2 className="w-3 h-3" /> : <CircleAlert className="w-3 h-3" />}
                        {STATUS_LABEL[row.homologation_status] ?? row.homologation_status}
                      </span>
                    </td>
                    <td className="py-2 pr-3" style={{ color: "var(--ink-2)" }}>
                      {formatDateTime(row.last_test_at)}
                      {row.last_test_message ? ` · ${row.last_test_message}` : ""}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void run(row)}
                        disabled={busy === key || !row.implemented}
                        className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <FlaskConical className="w-3 h-3" /> {busy === key ? "Testando..." : "Testar"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
