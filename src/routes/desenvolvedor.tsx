import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Plus, Send, Trash2, Webhook } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  advancedApi,
  type ApiKeyRow,
  type DeliveryRow,
  type WebhookRow,
} from "@/services/advanced";
import { EmptyState, PageHeader, StatCard, Tabs } from "@/components/advanced/PageHeader";
import { Modal } from "@/components/Modal";

const SCOPE_OPTIONS = [
  { key: "read", label: "Leitura de dados" },
  { key: "write", label: "Criação e edição" },
  { key: "charges", label: "Cobranças" },
  { key: "clients", label: "Clientes" },
  { key: "finance", label: "Financeiro" },
  { key: "webhooks", label: "Webhooks" },
];

const EVENT_OPTIONS = [
  "charge.created",
  "charge.paid",
  "charge.overdue",
  "charge.cancelled",
  "payment.confirmed",
  "payment.rejected",
  "payment.refunded",
  "client.created",
  "contract.created",
  "bank.reconciled",
  "negotiation.approved",
  "payable.paid",
];

function DeveloperPage() {
  const { notify } = useApp();
  const [tab, setTab] = useState("keys");
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [usage, setUsage] = useState<Array<Record<string, unknown>>>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const [keyModal, setKeyModal] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [keyScopes, setKeyScopes] = useState<string[]>(["read"]);
  const [keyRate, setKeyRate] = useState("60");
  const [newSecret, setNewSecret] = useState<string | null>(null);

  const [hookModal, setHookModal] = useState(false);
  const [hookName, setHookName] = useState("");
  const [hookUrl, setHookUrl] = useState("");
  const [hookEvents, setHookEvents] = useState<string[]>(["charge.paid"]);
  const [newHookSecret, setNewHookSecret] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [k, w] = await Promise.all([advancedApi.developer.keys(), advancedApi.developer.webhooks()]);
      setKeys(k.keys);
      setUsage(k.usage);
      setWebhooks(w.webhooks);
      setDeliveries(w.deliveries);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar dados de API.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggle(list: string[], value: string, setter: (next: string[]) => void) {
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    if (keyName.trim().length < 2) {
      notify("Informe um nome para a chave.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await advancedApi.developer.createKey({
        name: keyName.trim(),
        scopes: keyScopes,
        rate_limit_per_min: Number(keyRate) || 60,
      });
      setNewSecret(res.secret);
      setKeyName("");
      notify("Chave criada. Copie agora: ela não será exibida novamente.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar chave.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function revokeKey(id: string) {
    setBusy(true);
    try {
      await advancedApi.developer.revokeKey(id);
      notify("Chave revogada.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao revogar chave.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function createHook(e: React.FormEvent) {
    e.preventDefault();
    if (hookUrl.trim().length < 8) {
      notify("Informe a URL do webhook.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await advancedApi.developer.createWebhook({
        name: hookName.trim() || "Webhook",
        url: hookUrl.trim(),
        events: hookEvents,
      });
      setNewHookSecret(res.secret);
      setHookName("");
      setHookUrl("");
      notify("Webhook cadastrado. Guarde o segredo para validar as assinaturas.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cadastrar webhook.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function testHook(id: string) {
    setBusy(true);
    try {
      const res = await advancedApi.developer.testWebhook(id);
      notify(
        res.delivered
          ? `Evento de teste entregue (HTTP ${res.status_code}).`
          : `Falha na entrega: ${res.error ?? "sem resposta"}`,
        res.delivered ? "good" : "bad",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao testar webhook.", "bad");
    } finally {
      setBusy(false);
    }
  }

  // Etapa 20 — reenvio manual de uma entrega de webhook pendente/falha.
  async function retryDelivery(deliveryId: string) {
    setRetryingId(deliveryId);
    try {
      const res = await advancedApi.developer.retryDelivery(deliveryId);
      notify(
        res.delivered
          ? `Entrega reenviada com sucesso (HTTP ${res.status_code}).`
          : `Nova tentativa falhou: ${res.error ?? "sem resposta"}`,
        res.delivered ? "good" : "bad",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao reenviar entrega.", "bad");
    } finally {
      setRetryingId(null);
    }
  }

  async function removeHook(id: string) {
    setBusy(true);
    try {
      await advancedApi.developer.removeWebhook(id);
      notify("Webhook removido.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover webhook.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const activeKeys = keys.filter((k) => k.is_active).length;
  const failedDeliveries = deliveries.filter((d) => d.status === "failed").length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="API e Webhooks"
        title="Integrações programáticas"
        description="API versionada em /api/v1 com chaves armazenadas apenas como hash, escopos de acesso, limite de requisições por minuto, revogação e histórico de utilização. Webhooks são assinados e possuem proteção contra repetição de eventos."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setKeyModal(true);
                setNewSecret(null);
              }}
              className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Nova chave
            </button>
            <button
              type="button"
              onClick={() => {
                setHookModal(true);
                setNewHookSecret(null);
              }}
              className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo webhook
            </button>
          </>
        }
      />

      {loading ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Chaves ativas" value={String(activeKeys)} tone="info" />
            <StatCard label="Chaves revogadas" value={String(keys.length - activeKeys)} />
            <StatCard label="Webhooks cadastrados" value={String(webhooks.length)} />
            <StatCard label="Entregas com falha" value={String(failedDeliveries)} tone={failedDeliveries > 0 ? "bad" : "default"} />
          </div>

          <Tabs
            tabs={[
              { key: "keys", label: "Chaves de API" },
              { key: "webhooks", label: "Webhooks" },
              { key: "usage", label: "Histórico de utilização" },
              { key: "docs", label: "Documentação OpenAPI" },
            ]}
            active={tab}
            onChange={setTab}
          />

          {tab === "keys" ? (
            <section className="cf-card p-5 space-y-3">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <KeyRound className="w-4 h-4" />
                Chaves de API
              </h2>
              {keys.length === 0 ? (
                <EmptyState title="Nenhuma chave criada" hint="Crie uma chave para integrar sistemas externos à API v1." />
              ) : (
                <div className="space-y-2">
                  {keys.map((k) => (
                    <article
                      key={k.id}
                      className="p-3 rounded-xl border text-xs flex flex-wrap items-start justify-between gap-2"
                      style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm">{k.name}</p>
                        <p style={{ color: "var(--ink-3)" }}>
                          Prefixo {k.key_prefix}… · escopos: {(k.scopes ?? []).join(", ")} · limite {k.rate_limit_per_min}/min
                        </p>
                        <p style={{ color: "var(--ink-3)" }}>
                          {k.request_count} requisição(ões)
                          {k.last_used_at ? ` · último uso ${new Date(k.last_used_at).toLocaleString("pt-BR")}` : " · nunca utilizada"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                          style={{
                            color: k.is_active ? "var(--good)" : "var(--bad)",
                            backgroundColor: "var(--card-3)",
                          }}
                        >
                          {k.is_active ? "Ativa" : "Revogada"}
                        </span>
                        {k.is_active ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void revokeKey(k.id)}
                            className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            Revogar
                          </button>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {tab === "webhooks" ? (
            <section className="cf-card p-5 space-y-3">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Webhook className="w-4 h-4" />
                Webhooks
              </h2>
              {webhooks.length === 0 ? (
                <EmptyState title="Nenhum webhook cadastrado" hint="Cadastre uma URL para receber eventos assinados." />
              ) : (
                <div className="space-y-2">
                  {webhooks.map((w) => (
                    <article
                      key={w.id}
                      className="p-3 rounded-xl border text-xs flex flex-wrap items-start justify-between gap-2"
                      style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm">{w.name}</p>
                        <p className="break-all" style={{ color: "var(--ink-2)" }}>{w.url}</p>
                        <p style={{ color: "var(--ink-3)" }}>Eventos: {(w.events ?? []).join(", ")}</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void testHook(w.id)}
                          className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          Testar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void removeHook(w.id)}
                          className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          Remover
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              <h3 className="font-display text-sm font-bold pt-2">Últimas entregas</h3>
              {deliveries.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma entrega registrada.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                        <th className="py-2">Evento</th>
                        <th className="py-2">Status</th>
                        <th className="py-2 text-right">Tentativas</th>
                        <th className="py-2 text-right">HTTP</th>
                        <th className="py-2">Erro</th>
                        <th className="py-2">Quando</th>
                        <th className="py-2 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deliveries.slice(0, 40).map((d) => (
                        <tr key={d.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                          <td className="py-2 font-semibold">{d.event}</td>
                          <td className="py-2" style={{ color: d.status === "delivered" ? "var(--good)" : d.status === "failed" ? "var(--bad)" : "var(--warn)" }}>
                            {d.status}
                          </td>
                          <td className="py-2 text-right font-mono-num">{d.attempts}</td>
                          <td className="py-2 text-right font-mono-num">{d.last_status_code ?? "—"}</td>
                          <td className="py-2">{d.last_error || "—"}</td>
                          <td className="py-2">{new Date(d.created_at).toLocaleString("pt-BR")}</td>
                          <td className="py-2 text-right">
                            {d.status !== "delivered" ? (
                              <button
                                type="button"
                                disabled={retryingId === d.id}
                                onClick={() => void retryDelivery(d.id)}
                                className="cf-btn-secondary px-2 py-1 text-[11px] disabled:opacity-60"
                              >
                                {retryingId === d.id ? "Reenviando..." : "Reenviar"}
                              </button>
                            ) : (
                              <span style={{ color: "var(--ink-3)" }}>—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}

          {tab === "usage" ? (
            <section className="cf-card p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Histórico de utilização da API</h2>
              {usage.length === 0 ? (
                <EmptyState title="Nenhuma requisição registrada" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                        <th className="py-2">Método</th>
                        <th className="py-2">Endpoint</th>
                        <th className="py-2 text-right">Status</th>
                        <th className="py-2">Quando</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usage.slice(0, 60).map((u) => (
                        <tr key={String(u["id"])} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                          <td className="py-2 font-semibold">{String(u["method"])}</td>
                          <td className="py-2">/api/v1/{String(u["path"])}</td>
                          <td className="py-2 text-right font-mono-num">{String(u["status_code"])}</td>
                          <td className="py-2">{new Date(String(u["created_at"])).toLocaleString("pt-BR")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}

          {tab === "docs" ? (
            <section className="cf-card p-5 space-y-3 text-xs">
              <h2 className="font-display text-base font-bold">Documentação OpenAPI</h2>
              <p style={{ color: "var(--ink-2)" }}>
                A especificação OpenAPI 3.0 está disponível em{" "}
                <code className="font-mono-num">{typeof window !== "undefined" ? window.location.origin : ""}/api/v1/openapi.json</code>{" "}
                (requer o header <code className="font-mono-num">X-API-Key</code>).
              </p>
              <div className="p-3 rounded-xl border space-y-1" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                <p className="font-semibold">Endpoints disponíveis</p>
                <ul className="space-y-1 font-mono-num">
                  <li>GET /api/v1/clients · POST /api/v1/clients</li>
                  <li>GET /api/v1/charges · POST /api/v1/charges</li>
                  <li>GET /api/v1/transactions</li>
                  <li>GET /api/v1/summary</li>
                  <li>GET /api/v1/versions</li>
                  <li>GET /api/v1/openapi.json</li>
                </ul>
              </div>
              <div className="p-3 rounded-xl border space-y-1" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                <p className="font-semibold">Versão, idempotência e limites</p>
                <p style={{ color: "var(--ink-2)" }}>
                  Cada chave opera na versão <code className="font-mono-num">v1</code> e recebe o header{" "}
                  <code className="font-mono-num">X-CF-API-Version</code> nas respostas. Envie{" "}
                  <code className="font-mono-num">Idempotency-Key</code> em requisições POST para que a mesma
                  operação não seja executada duas vezes (a resposta original é devolvida com{" "}
                  <code className="font-mono-num">X-CF-Idempotent-Replay: true</code>). O limite de requisições por
                  minuto é definido em cada chave e excedentes recebem HTTP 429.
                </p>
              </div>
              <div className="p-3 rounded-xl border space-y-1" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                <p className="font-semibold">Assinatura dos webhooks</p>
                <p style={{ color: "var(--ink-2)" }}>
                  Cada entrega envia os headers <code className="font-mono-num">X-CF-Event</code>,{" "}
                  <code className="font-mono-num">X-CF-Delivery</code> e{" "}
                  <code className="font-mono-num">X-CF-Signature</code>, calculado como{" "}
                  <code className="font-mono-num">sha256(segredo + "." + corpo)</code>. Valide a assinatura antes de processar.
                </p>
                <p style={{ color: "var(--ink-2)" }}>
                  Integrações futuras avaliadas: sistemas contábeis (exportação de lançamentos e notas) e ferramentas
                  de gestão (CRM/ERP) via webhooks assinados e chaves com escopo restrito por empresa.
                </p>
              </div>
            </section>
          ) : null}
        </>
      )}

      <Modal open={keyModal} onClose={() => setKeyModal(false)} title="Nova chave de API">
        <form onSubmit={createKey} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Nome da chave</span>
            <input value={keyName} onChange={(e) => setKeyName(e.target.value)} maxLength={80} className="cf-input w-full px-3 py-2" />
          </label>
          <div className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Escopos</span>
            <div className="flex flex-wrap gap-2">
              {SCOPE_OPTIONS.map((s) => (
                <label key={s.key} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={keyScopes.includes(s.key)}
                    onChange={() => toggle(keyScopes, s.key, setKeyScopes)}
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Limite de requisições por minuto</span>
            <input value={keyRate} onChange={(e) => setKeyRate(e.target.value.replace(/\D/g, ""))} className="cf-input w-full px-3 py-2" />
          </label>
          {newSecret ? (
            <div className="p-3 rounded-xl border space-y-1" style={{ borderColor: "var(--good)", backgroundColor: "var(--card-2)" }}>
              <p className="font-semibold">Chave criada — copie agora</p>
              <p className="break-all font-mono-num">{newSecret}</p>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(newSecret);
                  notify("Chave copiada.", "good");
                }}
                className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                Copiar
              </button>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setKeyModal(false)} className="cf-btn-secondary px-4 py-2">Fechar</button>
            <button type="submit" disabled={busy} className="cf-btn-primary px-4 py-2 disabled:opacity-60">Criar chave</button>
          </div>
        </form>
      </Modal>

      <Modal open={hookModal} onClose={() => setHookModal(false)} title="Novo webhook">
        <form onSubmit={createHook} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Nome</span>
            <input value={hookName} onChange={(e) => setHookName(e.target.value)} maxLength={80} className="cf-input w-full px-3 py-2" />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>URL de destino (https)</span>
            <input value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} placeholder="https://" className="cf-input w-full px-3 py-2" />
          </label>
          <div className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Eventos</span>
            <div className="flex flex-wrap gap-2">
              {EVENT_OPTIONS.map((ev) => (
                <label key={ev} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={hookEvents.includes(ev)}
                    onChange={() => toggle(hookEvents, ev, setHookEvents)}
                  />
                  {ev}
                </label>
              ))}
            </div>
          </div>
          {newHookSecret ? (
            <div className="p-3 rounded-xl border space-y-1" style={{ borderColor: "var(--good)", backgroundColor: "var(--card-2)" }}>
              <p className="font-semibold">Segredo de assinatura — copie agora</p>
              <p className="break-all font-mono-num">{newHookSecret}</p>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(newHookSecret);
                  notify("Segredo copiado.", "good");
                }}
                className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                Copiar
              </button>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setHookModal(false)} className="cf-btn-secondary px-4 py-2">Fechar</button>
            <button type="submit" disabled={busy} className="cf-btn-primary px-4 py-2 disabled:opacity-60">Cadastrar webhook</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export const Route = createFileRoute("/desenvolvedor")({
  component: () => (
    <FeatureGate featureKey="int_public_api">
      <DeveloperPage />
    </FeatureGate>
  ),
});
