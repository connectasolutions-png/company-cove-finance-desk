import React, { useCallback, useEffect, useState } from "react";
import { Building2, Landmark, RefreshCw, Unplug } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  financeEcosystemApi,
  type ErpConnection,
  type OpenFinanceConnection,
} from "@/services/financeEcosystem";

const OF_CRED_FIELDS: Record<string, Array<{ key: string; label: string; secret?: boolean }>> = {
  pluggy: [
    { key: "client_id", label: "Client ID" },
    { key: "client_secret", label: "Client Secret", secret: true },
  ],
  belvo: [
    { key: "secret_id", label: "Secret ID" },
    { key: "secret_password", label: "Secret Password", secret: true },
  ],
  quanto: [{ key: "api_key", label: "API key", secret: true }],
};

const ERP_CRED_FIELDS: Record<string, Array<{ key: string; label: string; secret?: boolean }>> = {
  omie: [
    { key: "app_key", label: "App Key" },
    { key: "app_secret", label: "App Secret", secret: true },
  ],
  conta_azul: [{ key: "access_token", label: "Access token OAuth", secret: true }],
  bling: [{ key: "access_token", label: "Access token OAuth", secret: true }],
  tiny: [{ key: "token", label: "Token da API", secret: true }],
  sankhya: [{ key: "bearer_token", label: "Bearer token", secret: true }],
};

const ERP_ENTITIES = [
  { key: "clients", label: "Clientes" },
  { key: "charges", label: "Cobranças / contas a receber" },
  { key: "payables", label: "Despesas / contas a pagar" },
];

export const OpenFinanceErpPanel: React.FC = () => {
  const { notify } = useApp();
  const [ofConnections, setOfConnections] = useState<OpenFinanceConnection[]>([]);
  const [ofProviders, setOfProviders] = useState<Array<{ key: string; label: string }>>([]);
  const [erpConnections, setErpConnections] = useState<ErpConnection[]>([]);
  const [erpProviders, setErpProviders] = useState<Array<{ key: string; label: string }>>([]);
  const [erpLogs, setErpLogs] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [ofProvider, setOfProvider] = useState("pluggy");
  const [ofCreds, setOfCreds] = useState<Record<string, string>>({});
  const [ofInstitution, setOfInstitution] = useState("");
  const [ofItemId, setOfItemId] = useState("");
  const [erpProvider, setErpProvider] = useState("omie");
  const [erpCreds, setErpCreds] = useState<Record<string, string>>({});
  const [erpEntity, setErpEntity] = useState("clients");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [of, erp, logs] = await Promise.all([
        financeEcosystemApi.integrations.openFinance(),
        financeEcosystemApi.integrations.erp(),
        financeEcosystemApi.integrations.erpLogs(),
      ]);
      setOfConnections(of.connections);
      setOfProviders(of.providers);
      setErpConnections(erp.connections);
      setErpProviders(erp.providers);
      setErpLogs(logs);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar Open Finance e ERP.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function connectOpenFinance() {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.connectOpenFinance({
        provider: ofProvider,
        credentials: ofCreds,
        institution_name: ofInstitution,
        item_id: ofItemId,
      });
      notify(
        res.consent_url
          ? "Conexão criada. Abra o link de consentimento para autorizar o acesso às contas."
          : "Conexão registrada.",
        "good",
      );
      setOfCreds({});
      setOfInstitution("");
      setOfItemId("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao conectar Open Finance.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function syncOpenFinance(id: string) {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.syncOpenFinance(id);
      notify(`${res.synced} conta(s) sincronizada(s), ${res.accounts_created} criada(s).`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao sincronizar Open Finance.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function revokeOpenFinance(id: string) {
    if (!window.confirm("Revogar esta conexão Open Finance? O acesso às contas será encerrado.")) return;
    setBusy(true);
    try {
      await financeEcosystemApi.integrations.revokeOpenFinance(id);
      notify("Conexão revogada.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao revogar conexão.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function saveErp() {
    setBusy(true);
    try {
      await financeEcosystemApi.integrations.saveErp({ provider: erpProvider, credentials: erpCreds, sync_enabled: true });
      notify("Conexão ERP salva.", "good");
      setErpCreds({});
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar ERP.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function testErp(id: string) {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.testErp(id);
      notify(res.ok ? "Conexão ERP validada." : `Falha no ERP: ${res.error}`, res.ok ? "good" : "bad");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao testar ERP.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function syncErp(id: string) {
    setBusy(true);
    try {
      const res = await financeEcosystemApi.integrations.syncErp(id, erpEntity);
      notify(`Sincronização ${res.status}: ${res.synced} enviado(s), ${res.skipped} já existente(s), ${res.failed} falha(s).`, res.failed > 0 ? "warn" : "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao sincronizar ERP.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cf-card p-5 space-y-5">
      <div>
        <p className="cf-eyebrow">Fase 55 · Open Finance e ERP</p>
        <h2 className="font-display text-lg font-bold tracking-tight mt-0.5">Conexões bancárias e sistemas de gestão</h2>
        <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
          Open Finance via Pluggy, Belvo ou Quanto (consentimento, sincronização, revogação) e conectores ERP Omie,
          Conta Azul, Bling, Tiny e Sankhya com mapeamento, logs e prevenção de duplicidade. Nenhuma senha bancária é armazenada.
        </p>
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl" style={{ backgroundColor: "var(--card-2)" }} />
      ) : (
        <>
          <div className="space-y-3">
            <p className="text-xs font-semibold flex items-center gap-1.5"><Landmark className="w-3.5 h-3.5" /> Open Finance</p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select className="cf-input px-2 py-1.5 text-xs" value={ofProvider} onChange={(e) => { setOfProvider(e.target.value); setOfCreds({}); }}>
                {ofProviders.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </select>
              <input className="cf-input px-2 py-1.5 text-xs" placeholder="Instituição (opcional)" value={ofInstitution} onChange={(e) => setOfInstitution(e.target.value)} />
              <input className="cf-input px-2 py-1.5 text-xs" placeholder="Item ID (após consentimento)" value={ofItemId} onChange={(e) => setOfItemId(e.target.value)} />
              {(OF_CRED_FIELDS[ofProvider] ?? []).map((f) => (
                <input
                  key={f.key}
                  type={f.secret ? "password" : "text"}
                  className="cf-input px-2 py-1.5 text-xs"
                  placeholder={f.label}
                  value={ofCreds[f.key] ?? ""}
                  onChange={(e) => setOfCreds({ ...ofCreds, [f.key]: e.target.value })}
                />
              ))}
              <button type="button" disabled={busy} onClick={() => void connectOpenFinance()} className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-60">
                Conectar instituição
              </button>
            </div>
            {ofConnections.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma conexão Open Finance registrada.</p>
            ) : (
              <ul className="space-y-1.5">
                {ofConnections.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs" style={{ borderColor: "var(--line)" }}>
                    <span>
                      <strong>{c.provider}</strong> · {c.institution_name || "Instituição não informada"} ·{" "}
                      <span style={{ color: c.status === "connected" ? "var(--good)" : c.status === "error" || c.status === "revoked" ? "var(--bad)" : "var(--warn)" }}>{c.status}</span>
                      {c.last_sync_at ? ` · última sincronização ${new Date(c.last_sync_at).toLocaleString("pt-BR")}` : ""}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {c.consent_url ? <a href={c.consent_url} target="_blank" rel="noreferrer" className="cf-btn-secondary px-2 py-1 text-[11px]">Abrir consentimento</a> : null}
                      <button type="button" disabled={busy} onClick={() => void syncOpenFinance(c.id)} className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"><RefreshCw className="w-3 h-3" /> Sincronizar</button>
                      <button type="button" disabled={busy} onClick={() => void revokeOpenFinance(c.id)} className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"><Unplug className="w-3 h-3" /> Revogar</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> ERP</p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select className="cf-input px-2 py-1.5 text-xs" value={erpProvider} onChange={(e) => { setErpProvider(e.target.value); setErpCreds({}); }}>
                {erpProviders.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </select>
              {(ERP_CRED_FIELDS[erpProvider] ?? []).map((f) => (
                <input
                  key={f.key}
                  type={f.secret ? "password" : "text"}
                  className="cf-input px-2 py-1.5 text-xs"
                  placeholder={f.label}
                  value={erpCreds[f.key] ?? ""}
                  onChange={(e) => setErpCreds({ ...erpCreds, [f.key]: e.target.value })}
                />
              ))}
              <button type="button" disabled={busy} onClick={() => void saveErp()} className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-60">Salvar ERP</button>
            </div>
            {erpConnections.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum ERP conectado.</p>
            ) : (
              <ul className="space-y-1.5">
                {erpConnections.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs" style={{ borderColor: "var(--line)" }}>
                    <span>
                      <strong>{c.provider}</strong> · <span style={{ color: c.status === "connected" ? "var(--good)" : c.status === "error" ? "var(--bad)" : "var(--ink-3)" }}>{c.status}</span>
                      {c.last_sync_at ? ` · última sincronização ${new Date(c.last_sync_at).toLocaleString("pt-BR")}` : ""}
                      {c.last_error ? ` · ${c.last_error}` : ""}
                    </span>
                    <span className="flex flex-wrap gap-1.5 items-center">
                      <select className="cf-input px-2 py-1 text-[11px]" value={erpEntity} onChange={(e) => setErpEntity(e.target.value)}>
                        {ERP_ENTITIES.map((en) => (
                          <option key={en.key} value={en.key}>{en.label}</option>
                        ))}
                      </select>
                      <button type="button" disabled={busy} onClick={() => void testErp(c.id)} className="cf-btn-secondary px-2 py-1 text-[11px]">Testar</button>
                      <button type="button" disabled={busy} onClick={() => void syncErp(c.id)} className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"><RefreshCw className="w-3 h-3" /> Sincronizar</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {erpLogs.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-1.5">Quando</th>
                      <th className="py-1.5">ERP</th>
                      <th className="py-1.5">Entidade</th>
                      <th className="py-1.5">Status</th>
                      <th className="py-1.5">Total</th>
                      <th className="py-1.5">Enviados</th>
                      <th className="py-1.5">Ignorados</th>
                      <th className="py-1.5">Falhas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {erpLogs.slice(0, 15).map((l) => (
                      <tr key={String(l["id"])} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1.5">{new Date(String(l["started_at"])).toLocaleString("pt-BR")}</td>
                        <td className="py-1.5">{String(l["provider"] ?? "")}</td>
                        <td className="py-1.5">{String(l["entity"] ?? "")}</td>
                        <td className="py-1.5">{String(l["status"] ?? "")}</td>
                        <td className="py-1.5">{String(l["total"] ?? 0)}</td>
                        <td className="py-1.5">{String(l["synced"] ?? 0)}</td>
                        <td className="py-1.5">{String(l["skipped"] ?? 0)}</td>
                        <td className="py-1.5">{String(l["failed"] ?? 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
};
