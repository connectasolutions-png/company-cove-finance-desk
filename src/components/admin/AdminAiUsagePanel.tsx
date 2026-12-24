import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BrainCircuit, RefreshCw } from "lucide-react";
import { centralApi, type CentralAiUsageWorkspace } from "@/services/admin";

function cents(v: number): string {
  return (Number(v || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function num(v: number): string {
  return Number(v || 0).toLocaleString("pt-BR");
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1 font-mono-num">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

const FEATURE_LABEL: Record<string, string> = {
  assistant: "Assistente financeiro",
  narrative: "Relatórios inteligentes",
  whatsapp_agent: "Agente de WhatsApp",
  provider_test: "Teste de conexão",
};

const STATUS_LABEL: Record<string, string> = {
  ok: "Concluída",
  cached: "Cache",
  error: "Erro",
  blocked: "Bloqueada",
  disabled: "Desativada",
};

export function AdminAiUsagePanel() {
  const [days, setDays] = useState(30);
  const [selected, setSelected] = useState<CentralAiUsageWorkspace | null>(null);

  const q = useQuery({
    queryKey: ["admin", "central-ai-usage", days],
    queryFn: () => centralApi.aiUsage(days),
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["admin", "central-ai-usage-detail", selected?.workspace_id],
    queryFn: () => centralApi.aiUsageDetail(selected?.workspace_id ?? ""),
    enabled: Boolean(selected),
    retry: false,
  });

  const d = q.data;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold flex items-center gap-2">
            <BrainCircuit className="w-4 h-4" /> Consumo de Inteligência Artificial
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Consumo por empresa, funcionalidade, provedor, tokens, custo estimado, erros e limites.
            Nenhuma chave de API é exibida.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="cf-input px-2 py-1.5 text-xs"
            aria-label="Período de análise"
          >
            <option value={7}>Últimos 7 dias</option>
            <option value={30}>Últimos 30 dias</option>
            <option value={90}>Últimos 90 dias</option>
          </select>
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
      </div>

      {q.isLoading ? (
        <p className="cf-card p-4 text-sm text-muted-foreground">Carregando consumo de IA...</p>
      ) : q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm" style={{ color: "var(--bad)" }}>
          Não foi possível carregar o consumo de IA.
        </p>
      ) : d ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Metric label="Requisições concluídas" value={num(d.totals.requests)} hint={`${num(d.totals.cached)} do cache`} />
            <Metric label="Tokens consumidos" value={num(d.totals.total_tokens)} />
            <Metric label="Custo estimado" value={cents(d.totals.estimated_cost_cents)} hint="Conforme custo por 1M tokens configurado" />
            <Metric
              label="Erros / bloqueios"
              value={`${num(d.totals.errors)} / ${num(d.totals.blocked)}`}
              hint={`${d.totals.companies_enabled} de ${d.totals.companies_with_ai} empresas com IA ativa`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <section className="cf-card p-4">
              <p className="text-sm font-semibold mb-2">Consumo por funcionalidade</p>
              {d.by_feature.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhuma requisição no período.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1">Funcionalidade</th>
                      <th className="py-1 text-right">Req.</th>
                      <th className="py-1 text-right">Erros</th>
                      <th className="py-1 text-right">Tokens</th>
                      <th className="py-1 text-right">Custo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.by_feature.map((f) => (
                      <tr key={f.feature} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1.5">{FEATURE_LABEL[f.feature] ?? f.feature}</td>
                        <td className="py-1.5 text-right font-mono-num">{num(f.requests)}</td>
                        <td className="py-1.5 text-right font-mono-num">{num(f.errors)}</td>
                        <td className="py-1.5 text-right font-mono-num">{num(f.total_tokens)}</td>
                        <td className="py-1.5 text-right font-mono-num">{cents(f.estimated_cost_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="cf-card p-4">
              <p className="text-sm font-semibold mb-2">Consumo por provedor</p>
              {d.by_provider.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhuma requisição no período.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1">Provedor</th>
                      <th className="py-1 text-right">Req.</th>
                      <th className="py-1 text-right">Tokens</th>
                      <th className="py-1 text-right">Custo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.by_provider.map((p) => (
                      <tr key={p.provider} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1.5">{p.provider}</td>
                        <td className="py-1.5 text-right font-mono-num">{num(p.requests)}</td>
                        <td className="py-1.5 text-right font-mono-num">{num(p.total_tokens)}</td>
                        <td className="py-1.5 text-right font-mono-num">{cents(p.estimated_cost_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <section className="cf-card p-4 overflow-x-auto">
            <p className="text-sm font-semibold mb-2">Consumo por empresa</p>
            {d.workspaces.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhuma empresa utilizou IA no período.</p>
            ) : (
              <table className="w-full text-xs min-w-[720px]">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1">Empresa</th>
                    <th className="py-1">Provedor / modelo</th>
                    <th className="py-1 text-right">Req.</th>
                    <th className="py-1 text-right">Cache</th>
                    <th className="py-1 text-right">Erros</th>
                    <th className="py-1 text-right">Bloqueios</th>
                    <th className="py-1 text-right">Tokens</th>
                    <th className="py-1 text-right">Custo</th>
                    <th className="py-1 text-right">Mês / limite</th>
                    <th className="py-1 text-right">Consent.</th>
                  </tr>
                </thead>
                <tbody>
                  {d.workspaces.map((w) => (
                    <tr
                      key={w.workspace_id}
                      className="border-t cursor-pointer hover:bg-muted/40"
                      style={{ borderColor: "var(--line)" }}
                      onClick={() => setSelected(w)}
                    >
                      <td className="py-1.5">{w.workspace_name}</td>
                      <td className="py-1.5">{w.provider} / {w.model}</td>
                      <td className="py-1.5 text-right font-mono-num">{num(w.requests)}</td>
                      <td className="py-1.5 text-right font-mono-num">{num(w.cached)}</td>
                      <td className="py-1.5 text-right font-mono-num">{num(w.errors)}</td>
                      <td className="py-1.5 text-right font-mono-num">{num(w.blocked)}</td>
                      <td className="py-1.5 text-right font-mono-num">{num(w.total_tokens)}</td>
                      <td className="py-1.5 text-right font-mono-num">{cents(w.estimated_cost_cents)}</td>
                      <td className="py-1.5 text-right font-mono-num">
                        {num(w.month_requests)} / {w.monthly_limit > 0 ? num(w.monthly_limit) : "∞"}
                      </td>
                      <td className="py-1.5 text-right">{w.consent_granted ? "Sim" : "Não"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="text-[11px] text-muted-foreground mt-2">
              Clique em uma empresa para ver o histórico detalhado de utilização.
            </p>
          </section>

          {selected ? (
            <section className="cf-card p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  Histórico · {selected.workspace_name}
                </p>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="cf-btn-secondary px-3 py-1 text-xs"
                >
                  Fechar
                </button>
              </div>
              {detail.isLoading ? (
                <p className="text-xs text-muted-foreground">Carregando histórico...</p>
              ) : detail.isError ? (
                <p className="text-xs" style={{ color: "var(--bad)" }}>
                  Não foi possível carregar o histórico.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[640px]">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="py-1">Data</th>
                        <th className="py-1">Funcionalidade</th>
                        <th className="py-1">Provedor / modelo</th>
                        <th className="py-1">Status</th>
                        <th className="py-1 text-right">Tokens</th>
                        <th className="py-1 text-right">Custo</th>
                        <th className="py-1 text-right">Latência</th>
                        <th className="py-1">Erro</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.data?.history ?? []).map((h) => (
                        <tr key={h.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                          <td className="py-1.5">{new Date(h.created_at).toLocaleString("pt-BR")}</td>
                          <td className="py-1.5">{FEATURE_LABEL[h.feature] ?? h.feature}</td>
                          <td className="py-1.5">{h.provider} / {h.model}</td>
                          <td className="py-1.5">{STATUS_LABEL[h.status] ?? h.status}</td>
                          <td className="py-1.5 text-right font-mono-num">{num(h.total_tokens)}</td>
                          <td className="py-1.5 text-right font-mono-num">{cents(h.estimated_cost_cents)}</td>
                          <td className="py-1.5 text-right font-mono-num">{num(h.latency_ms)} ms</td>
                          <td className="py-1.5 max-w-[220px] truncate" title={h.error_message}>
                            {h.error_message || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
