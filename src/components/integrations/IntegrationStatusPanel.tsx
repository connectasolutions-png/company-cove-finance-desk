import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, FlaskConical, RefreshCw, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type HomologationPayload, type HomologationRow } from "@/services/financeEcosystem";
import { StatCard } from "@/components/advanced/PageHeader";

const STATUS_STYLE: Record<string, { color: string; bg: string }> = {
  homologated: { color: "var(--good)", bg: "color-mix(in srgb, var(--good) 12%, transparent)" },
  connected: { color: "var(--good)", bg: "color-mix(in srgb, var(--good) 10%, transparent)" },
  pending_homologation: { color: "var(--warn)", bg: "color-mix(in srgb, var(--warn) 12%, transparent)" },
  awaiting_authorization: { color: "var(--warn)", bg: "color-mix(in srgb, var(--warn) 12%, transparent)" },
  incomplete: { color: "var(--warn)", bg: "color-mix(in srgb, var(--warn) 10%, transparent)" },
  auth_error: { color: "var(--bad)", bg: "color-mix(in srgb, var(--bad) 12%, transparent)" },
  unavailable: { color: "var(--bad)", bg: "color-mix(in srgb, var(--bad) 12%, transparent)" },
  not_configured: { color: "var(--ink-2)", bg: "color-mix(in srgb, var(--ink-2) 10%, transparent)" },
  not_implemented: { color: "var(--bad)", bg: "color-mix(in srgb, var(--bad) 10%, transparent)" },
  disabled: { color: "var(--ink-2)", bg: "color-mix(in srgb, var(--ink-2) 10%, transparent)" },
};

const CATEGORIES = ["financeiro", "fiscal", "erp", "comunicacao", "automacao", "produtividade", "crm", "ia"];

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export const IntegrationStatusPanel: React.FC = () => {
  const { notify } = useApp();
  const [payload, setPayload] = useState<HomologationPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState<string>("");
  const [category, setCategory] = useState<string>("");
  const [expanded, setExpanded] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPayload(await financeEcosystemApi.homologation.status());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar o status das integrações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const all = payload?.rows ?? [];
    return category ? all.filter((r) => r.category === category) : all;
  }, [payload, category]);

  const runTest = async (row: HomologationRow) => {
    setTesting(row.key);
    try {
      const res = await financeEcosystemApi.homologation.test(row.key);
      notify(
        res.ok
          ? `${row.label}: teste real concluído e homologação registrada.`
          : `${row.label}: ${res.message}`,
        res.ok ? "good" : "bad",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao executar o teste de homologação.", "bad");
    } finally {
      setTesting("");
    }
  };

  const summary = payload?.summary;

  return (
    <section className="cf-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Fase 58 — Homologação</p>
          <h2 className="text-lg font-display font-bold" style={{ color: "var(--ink)" }}>
            Painel de status das integrações
          </h2>
          <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
            Conexão técnica (credencial salva e aceita) é exibida separada da homologação funcional (teste real
            registrado no provedor). Nada é marcado como homologado sem resposta real.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="cf-btn-secondary px-3 py-2 text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard label="Integrações" value={String(summary.total)} />
          <StatCard label="Homologadas" value={String(summary.homologated)} tone="good" />
          <StatCard label="Conectadas" value={String(summary.connected)} />
          <StatCard label="Homologação pendente" value={String(summary.pending_homologation)} tone="warn" />
          <StatCard label="Não configuradas" value={String(summary.not_configured)} />
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {["", ...CATEGORIES].map((c) => {
          const active = category === c;
          const label = c === "" ? "Todas" : (payload?.rows.find((r) => r.category === c)?.category_label ?? c);
          return (
            <button
              key={c || "all"}
              type="button"
              onClick={() => setCategory(c)}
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
        <p className="text-sm" style={{ color: "var(--ink-2)" }}>Carregando status das integrações...</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => {
            const style = STATUS_STYLE[row.status] ?? STATUS_STYLE["not_configured"];
            const open = expanded === row.key;
            return (
              <div key={row.key} className="cf-card-subtle p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold" style={{ color: "var(--ink)" }}>{row.label}</span>
                      <span className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>{row.category_label}</span>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ color: style.color, backgroundColor: style.bg }}
                      >
                        {row.status === "homologated" ? <ShieldCheck className="w-3 h-3" /> : row.status === "auth_error" ? <CircleAlert className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                        {row.status_label}
                      </span>
                    </div>
                    <p className="text-[11px] mt-1" style={{ color: "var(--ink-2)" }}>
                      Conexão técnica: {row.technical_connected ? "confirmada" : "não confirmada"} · Homologação funcional:{" "}
                      {row.functional_homologated ? "registrada" : "pendente"} · Último teste: {formatDateTime(row.last_test_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setExpanded(open ? "" : row.key)} className="cf-btn-secondary px-3 py-1.5 text-xs">
                      {open ? "Ocultar" : "Detalhes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void runTest(row)}
                      disabled={testing === row.key || !row.configured}
                      className="cf-btn-primary px-3 py-1.5 text-xs"
                      title={row.configured ? "Executa um teste real no provedor" : "Configure as credenciais primeiro"}
                    >
                      <FlaskConical className={`w-3.5 h-3.5 ${testing === row.key ? "animate-pulse" : ""}`} />
                      {testing === row.key ? "Testando..." : "Testar homologação"}
                    </button>
                  </div>
                </div>
                {open && (
                  <div className="mt-3 pt-3 border-t text-[11px] space-y-1.5" style={{ borderColor: "var(--line)", color: "var(--ink-2)" }}>
                    <p><strong style={{ color: "var(--ink)" }}>Credenciais faltando:</strong> {row.missing_credentials.length ? row.missing_credentials.join(", ") : "nenhuma"}</p>
                    <p><strong style={{ color: "var(--ink)" }}>Requisito externo:</strong> {row.external_requirement}</p>
                    <p><strong style={{ color: "var(--ink)" }}>Limitações:</strong> {row.limitations}</p>
                    {row.last_test_message && (
                      <p><strong style={{ color: "var(--ink)" }}>Último teste:</strong> {row.last_test_message}{row.last_test_code ? ` (${row.last_test_code})` : ""}</p>
                    )}
                    {row.last_error && <p><strong style={{ color: "var(--ink)" }}>Último erro:</strong> {row.last_error}</p>}
                    <p><strong style={{ color: "var(--ink)" }}>Última verificação:</strong> {formatDateTime(row.last_verified_at)} · <strong style={{ color: "var(--ink)" }}>Última sincronização:</strong> {formatDateTime(row.last_sync_at)}</p>
                    <a href={row.docs_url} target="_blank" rel="noreferrer" className="underline" style={{ color: "var(--accent)" }}>Documentação do provedor</a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
