import React, { useCallback, useEffect, useState } from "react";
import { Activity, KeyRound, Plug, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  financeEcosystemApi,
  type InboundEndpointRow,
  type IntegrationConnection,
  type IntegrationEvent,
  type IntegrationMonitor,
} from "@/services/financeEcosystem";
import { StatCard } from "@/components/advanced/PageHeader";

const CATEGORY_LABEL: Record<string, string> = {
  automacao: "Automação",
  crm: "CRM",
  comunicacao: "Comunicação",
  produtividade: "Produtividade",
  planilhas: "Planilhas",
  gestao: "Gestão empresarial",
  financeiro: "Financeiro",
  ia: "Inteligência Artificial",
};

const CRED_FIELDS: Record<string, Array<{ key: string; label: string; secret?: boolean }>> = {
  n8n: [{ key: "secret", label: "Segredo compartilhado (opcional)", secret: true }],
  make: [{ key: "secret", label: "Segredo compartilhado (opcional)", secret: true }],
  zapier: [{ key: "secret", label: "Segredo compartilhado (opcional)", secret: true }],
  slack: [{ key: "bot_token", label: "Bot token (xoxb-…)", secret: true }],
  telegram: [{ key: "bot_token", label: "Token do bot", secret: true }],
  rd_station: [{ key: "api_token", label: "Token da API", secret: true }],
  pipedrive: [{ key: "api_token", label: "API token", secret: true }],
  hubspot: [{ key: "access_token", label: "Access token (Private App)", secret: true }],
  google_calendar: [{ key: "access_token", label: "Access token OAuth", secret: true }],
  outlook_calendar: [{ key: "access_token", label: "Access token OAuth", secret: true }],
  google_sheets: [{ key: "access_token", label: "Access token OAuth", secret: true }],
};

const CONFIG_FIELDS: Record<string, Array<{ key: string; label: string; placeholder?: string }>> = {
  n8n: [{ key: "url", label: "URL do webhook do n8n", placeholder: "https://n8n.suaempresa.com/webhook/…" }],
  make: [{ key: "url", label: "URL do webhook do Make", placeholder: "https://hook.make.com/…" }],
  zapier: [{ key: "url", label: "URL do Catch Hook do Zapier", placeholder: "https://hooks.zapier.com/…" }],
  slack: [{ key: "channel", label: "Canal", placeholder: "#financeiro" }],
  telegram: [{ key: "chat_id", label: "Chat ID", placeholder: "-1001234567890" }],
  google_sheets: [
    { key: "spreadsheet_id", label: "ID da planilha", placeholder: "1AbC…" },
    { key: "range", label: "Intervalo", placeholder: "Eventos!A:F" },
  ],
  rd_station: [{ key: "pipeline", label: "Funil (opcional)" }],
  pipedrive: [{ key: "pipeline", label: "Funil (opcional)" }],
  hubspot: [{ key: "pipeline", label: "Pipeline (opcional)" }],
};

export const IntegrationsHubPanel: React.FC = () => {
  const { notify } = useApp();
  const [connections, setConnections] = useState<IntegrationConnection[]>([]);
  const [catalog, setCatalog] = useState<Array<{ provider: string; label: string; category: string; description: string }>>([]);
  const [events, setEvents] = useState<IntegrationEvent[]>([]);
  const [monitor, setMonitor] = useState<IntegrationMonitor | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("n8n");
  const [config, setConfig] = useState<Record<string, string>>({});
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [inbound, setInbound] = useState<{ url: string; secret: string; note: string } | null>(null);
  const [inboundList, setInboundList] = useState<InboundEndpointRow[]>([]);
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [dispatchEvent, setDispatchEvent] = useState("payment.confirmed");
  const [availableEvents, setAvailableEvents] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [hub, evs, mon, endpoints] = await Promise.all([
        financeEcosystemApi.integrations.hub(),
        financeEcosystemApi.integrations.events(),
        financeEcosystemApi.integrations.monitor(),
        financeEcosystemApi.integrations.inboundEndpoints().catch(() => [] as InboundEndpointRow[]),
      ]);
      setConnections(hub.connections);
      setCatalog(hub.catalog.filter((c) => !["erp", "open_finance", "ai"].includes(c.provider)));
      setAvailableEvents(hub.events);
      setEvents(evs);
      setInboundList(endpoints);
      setMonitor(mon);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar integrações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const current = connections.find((c) => c.provider === selected);

  async function save() {
    setBusy(true);
    try {
      await financeEcosystemApi.integrations.save({ provider: selected, config, credentials: creds, events: selectedEvents });
      notify("Integração salva.", "good");
      setCreds({});
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar integração.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function test(id: string) {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.test(id);
      notify(res.ok ? "Conexão validada com sucesso." : `Falha no teste: ${res.error}`, res.ok ? "good" : "bad");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro no teste de conexão.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function reprocess(id: string) {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.reprocess(id);
      notify(`Reprocessado: ${res.delivered} entregue(s), ${res.failed} falha(s).`, res.failed > 0 ? "warn" : "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao reprocessar evento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function createInbound() {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.createInbound(selected, ["ping", "client.created", "client.updated"]);
      setInbound({ url: res.url, secret: res.secret, note: res.note });
      notify("Endpoint de entrada criado. Copie o segredo agora: ele não será exibido novamente.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar endpoint.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function toggleInbound(id: string, isActive: boolean) {
    setBusy(true);
    try {
      await financeEcosystemApi.integrations.toggleInbound(id, isActive);
      notify(isActive ? "Endpoint reativado." : "Endpoint desativado.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar endpoint.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function dispatch() {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.dispatch(dispatchEvent, { test: true, sent_at: new Date().toISOString() });
      notify(`Evento enviado: ${res.delivered} entregue(s), ${res.failed} falha(s), ${res.skipped} ignorada(s).`, res.failed > 0 ? "warn" : "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao enviar evento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cf-card p-5 space-y-4">
      <div>
        <p className="cf-eyebrow">Fase 56 · Central de Integrações</p>
        <h2 className="font-display text-lg font-bold tracking-tight mt-0.5">Automação, CRM, comunicação e planilhas</h2>
        <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
          Conecte n8n, Make, Zapier, CRMs, Slack, Telegram, Google Calendar e Google Sheets. Credenciais são
          criptografadas, cada empresa vê apenas as próprias conexões e os eventos ficam registrados com tentativa e reprocessamento.
        </p>
      </div>

      {monitor ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Integrações ativas" value={String(monitor.active)} tone="good" />
          <StatCard label="Desconectadas" value={String(monitor.disconnected)} tone={monitor.disconnected > 0 ? "warn" : "default"} />
          <StatCard label="Eventos processados (7d)" value={String(monitor.processed)} hint={`${monitor.failed} falha(s) · ${monitor.pending} pendente(s)`} />
          <StatCard label="Taxa de sucesso" value={monitor.success_rate === null ? "—" : `${monitor.success_rate}%`} hint={`Tempo médio ${monitor.avg_duration_ms} ms`} />
        </div>
      ) : null}

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl" style={{ backgroundColor: "var(--card-2)" }} />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
              {catalog.map((c) => {
                const conn = connections.find((x) => x.provider === c.provider);
                return (
                  <button
                    key={c.provider}
                    type="button"
                    onClick={() => {
                      setSelected(c.provider);
                      setConfig((conn?.config ?? {}) as Record<string, string>);
                      setCreds({});
                      setSelectedEvents(Array.isArray(conn?.events) ? conn.events : []);
                      setInbound(null);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border transition-colors"
                    style={{
                      borderColor: selected === c.provider ? "var(--accent)" : "var(--line)",
                      backgroundColor: selected === c.provider ? "var(--card-3)" : "transparent",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{c.label}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ backgroundColor: "var(--card-2)", color: conn?.status === "connected" ? "var(--good)" : conn?.status === "error" ? "var(--bad)" : "var(--ink-3)" }}>
                        {conn?.status === "connected" ? "Conectado" : conn?.status === "error" ? "Erro" : "Desconectado"}
                      </span>
                    </div>
                    <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-3)" }}>{CATEGORY_LABEL[c.category] ?? c.category} · {c.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-2 space-y-3 p-3 rounded-xl border" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
              <p className="text-xs font-semibold flex items-center gap-1.5"><Plug className="w-3.5 h-3.5" /> {catalog.find((c) => c.provider === selected)?.label ?? selected}</p>
              {(CONFIG_FIELDS[selected] ?? []).map((f) => (
                <label key={f.key} className="block text-xs space-y-1">
                  <span style={{ color: "var(--ink-2)" }}>{f.label}</span>
                  <input
                    className="cf-input w-full px-2 py-1.5 text-xs"
                    placeholder={f.placeholder ?? ""}
                    value={config[f.key] ?? ""}
                    onChange={(e) => setConfig({ ...config, [f.key]: e.target.value })}
                  />
                </label>
              ))}
              {(CRED_FIELDS[selected] ?? []).map((f) => (
                <label key={f.key} className="block text-xs space-y-1">
                  <span style={{ color: "var(--ink-2)" }}>{f.label}</span>
                  <input
                    type={f.secret ? "password" : "text"}
                    className="cf-input w-full px-2 py-1.5 text-xs"
                    placeholder={current?.status === "connected" ? "Já configurado — deixe em branco para manter" : ""}
                    value={creds[f.key] ?? ""}
                    onChange={(e) => setCreds({ ...creds, [f.key]: e.target.value })}
                  />
                </label>
              ))}
              <div className="space-y-1">
                <p className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                  Eventos assinados enviados para esta integração
                </p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  Sem seleção, todos os eventos são enviados. Com seleção, apenas os marcados.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {availableEvents.map((ev) => {
                    const active = selectedEvents.includes(ev);
                    return (
                      <button
                        key={ev}
                        type="button"
                        onClick={() =>
                          setSelectedEvents(active ? selectedEvents.filter((e) => e !== ev) : [...selectedEvents, ev])
                        }
                        className="text-[11px] px-2 py-1 rounded border transition-colors"
                        style={{
                          borderColor: active ? "var(--accent)" : "var(--line)",
                          backgroundColor: active ? "var(--card-3)" : "transparent",
                          color: active ? "var(--ink)" : "var(--ink-3)",
                        }}
                      >
                        {ev}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void save()} className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-60">Salvar integração</button>
                {current ? (
                  <button type="button" disabled={busy} onClick={() => void test(current.id)} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
                    <ShieldCheck className="w-3.5 h-3.5" /> Testar conexão
                  </button>
                ) : null}
                <button type="button" disabled={busy} onClick={() => void createInbound()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
                  <KeyRound className="w-3.5 h-3.5" /> Criar endpoint de entrada
                </button>
              </div>
              {current?.last_error ? <p className="text-[11px]" style={{ color: "var(--bad)" }}>Último erro: {current.last_error}</p> : null}
              {current?.last_test_at ? (
                <p className="text-[11px]" style={{ color: current.last_test_ok ? "var(--good)" : "var(--warn)" }}>
                  Último teste em {new Date(current.last_test_at).toLocaleString("pt-BR")}:{" "}
                  {current.last_test_ok ? "conexão validada" : current.last_test_message || "falhou"}
                </p>
              ) : null}
              {inbound ? (
                <div className="p-2 rounded-lg text-[11px] space-y-1" style={{ backgroundColor: "var(--card-3)" }}>
                  <p><strong>URL:</strong> <code className="break-all">{inbound.url}</code></p>
                  <p><strong>Segredo HMAC:</strong> <code className="break-all">{inbound.secret}</code></p>
                  <p style={{ color: "var(--ink-3)" }}>{inbound.note}</p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <select className="cf-input px-2 py-1.5 text-xs" value={dispatchEvent} onChange={(e) => setDispatchEvent(e.target.value)}>
              {availableEvents.map((ev) => (
                <option key={ev} value={ev}>{ev}</option>
              ))}
            </select>
            <button type="button" disabled={busy} onClick={() => void dispatch()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
              <Send className="w-3.5 h-3.5" /> Enviar evento de teste
            </button>
            <button type="button" disabled={busy} onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} /> Atualizar
            </button>
          </div>

          <div>
            <p className="text-xs font-semibold mb-2 flex items-center gap-1.5"><KeyRound className="w-3.5 h-3.5" /> Endpoints de webhook de entrada</p>
            {inboundList.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhum endpoint de entrada criado. Selecione uma integração e clique em "Criar endpoint de entrada".
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Provedor</th>
                      <th className="py-2">Chave</th>
                      <th className="py-2">Eventos permitidos</th>
                      <th className="py-2">Recebidos</th>
                      <th className="py-2">Último recebimento</th>
                      <th className="py-2">Status</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {inboundList.map((ep) => (
                      <tr key={ep.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2">{ep.provider}</td>
                        <td className="py-2 font-mono text-[11px]">{ep.endpoint_key}</td>
                        <td className="py-2">{(ep.allowed_events ?? []).join(", ") || "todos"}</td>
                        <td className="py-2">{ep.received_count ?? 0}</td>
                        <td className="py-2 whitespace-nowrap">
                          {ep.last_received_at ? new Date(ep.last_received_at).toLocaleString("pt-BR") : "—"}
                        </td>
                        <td className="py-2" style={{ color: ep.is_active ? "var(--good)" : "var(--ink-3)" }}>
                          {ep.is_active ? "Ativo" : "Desativado"}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleInbound(ep.id, !ep.is_active)}
                            className="cf-btn-secondary px-2 py-1 text-[11px]"
                          >
                            {ep.is_active ? "Desativar" : "Ativar"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold mb-2 flex items-center gap-1.5"><Activity className="w-3.5 h-3.5" /> Eventos recentes</p>
            {events.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum evento registrado ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Quando</th>
                      <th className="py-2">Provedor</th>
                      <th className="py-2">Evento</th>
                      <th className="py-2">Direção</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Duração</th>
                      <th className="py-2">Erro</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {events.slice(0, 40).map((ev) => (
                      <tr key={ev.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 whitespace-nowrap">{new Date(ev.created_at).toLocaleString("pt-BR")}</td>
                        <td className="py-2">{ev.provider}</td>
                        <td className="py-2">{ev.event}</td>
                        <td className="py-2">{ev.direction === "in" ? "Entrada" : "Saída"}</td>
                        <td className="py-2" style={{ color: ev.status === "processed" ? "var(--good)" : ev.status === "failed" ? "var(--bad)" : "var(--warn)" }}>{ev.status}</td>
                        <td className="py-2">{ev.duration_ms ? `${ev.duration_ms} ms` : "—"}</td>
                        <td className="py-2 max-w-[200px] truncate" title={ev.error}>{ev.error || "—"}</td>
                        <td className="py-2 text-right">
                          {ev.status === "failed" ? (
                            <button type="button" disabled={busy} onClick={() => void reprocess(ev.id)} className="cf-btn-secondary px-2 py-1 text-[11px]">Reprocessar</button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
