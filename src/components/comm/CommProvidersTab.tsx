import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Plug, RefreshCw, Save, ShieldCheck, XCircle } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commApi, type CommProviderMeta, type CommProviderRow } from "@/services/comm";

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  sms: "SMS",
  voice: "Voz",
};

export const CommProvidersTab: React.FC = () => {
  const { notify } = useApp();
  const [catalog, setCatalog] = useState<CommProviderMeta[]>([]);
  const [rows, setRows] = useState<CommProviderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [forms, setForms] = useState<Record<string, Record<string, string>>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cat, list] = await Promise.all([commApi.catalog(), commApi.providers()]);
      setCatalog(cat.providers);
      setRows(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar provedores.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function rowOf(key: string): CommProviderRow | undefined {
    return rows.find((r) => r.provider_key === key);
  }

  function fieldValue(key: string, field: string): string {
    const form = forms[key];
    if (form && form[field] !== undefined) return form[field] ?? "";
    const row = rowOf(key);
    const cfg = row?.config ?? {};
    return String(cfg[field] ?? "");
  }

  function setField(key: string, field: string, value: string) {
    setForms((prev) => ({ ...prev, [key]: { ...(prev[key] ?? {}), [field]: value } }));
  }

  async function save(meta: CommProviderMeta, extra: Record<string, unknown> = {}) {
    setBusyKey(meta.key);
    try {
      const form = forms[meta.key] ?? {};
      const credentials: Record<string, string> = {};
      const config: Record<string, string> = {};
      for (const f of meta.credentialFields) {
        if (form[f.key]) credentials[f.key] = form[f.key]!;
      }
      for (const f of meta.configFields) {
        if (form[f.key] !== undefined) config[f.key] = form[f.key]!;
      }
      await commApi.saveProvider({
        provider_key: meta.key,
        credentials,
        config,
        environment: form["environment"] ?? rowOf(meta.key)?.environment ?? "production",
        ...extra,
      });
      notify(`${meta.label} salvo.`, "good");
      setForms((prev) => ({ ...prev, [meta.key]: {} }));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar provedor.", "bad");
    } finally {
      setBusyKey("");
    }
  }

  async function verify(meta: CommProviderMeta) {
    setBusyKey(meta.key);
    try {
      const res = await commApi.verifyProvider(meta.key);
      notify(res.message, res.ok ? "good" : "bad");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao testar conexão.", "bad");
    } finally {
      setBusyKey("");
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 text-xs" style={{ color: "var(--ink-2)" }}>
        <ShieldCheck className="w-4 h-4 inline mr-1.5" style={{ color: "var(--good)" }} />
        As credenciais são criptografadas no backend e nunca são exibidas após salvar. Cada empresa usa
        apenas os próprios provedores. A Evolution API continua funcionando como alternativa de WhatsApp.
      </div>

      {catalog.map((meta) => {
        const row = rowOf(meta.key);
        const busy = busyKey === meta.key;
        return (
          <section key={meta.key} className="cf-card p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}
                  >
                    {CHANNEL_LABEL[meta.channel] ?? meta.channel}
                  </span>
                  <h3 className="font-display font-bold text-base">{meta.label}</h3>
                  {row?.status === "verified" ? (
                    <CheckCircle2 className="w-4 h-4" style={{ color: "var(--good)" }} />
                  ) : row?.status === "error" ? (
                    <XCircle className="w-4 h-4" style={{ color: "var(--bad)" }} />
                  ) : null}
                </div>
                <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
                  {meta.description}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void verify(meta)}
                  className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Plug className="w-3.5 h-3.5" />
                  Testar conexão
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save(meta, { is_enabled: true })}
                  className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Salvar e ativar
                </button>
              </div>
            </div>

            <p className="text-xs" style={{ color: "var(--ink-2)" }}>
              Confirmações de entrega exigem assinatura válida do provedor. Preencha o segredo do Resend, a chave pública do SendGrid ou o App Secret do WhatsApp Cloud; Twilio utiliza o Auth Token existente.
            </p>

            {row?.last_verified_message ? (
              <p className="text-[11px]" style={{ color: row.status === "verified" ? "var(--good)" : "var(--bad)" }}>
                {row.last_verified_message}
              </p>
            ) : null}

            {meta.key === "whatsapp_evolution" ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Configurada em Integrações → Evolution API. Status atual:{" "}
                <strong>{row?.status === "verified" ? "verificada" : "não verificada"}</strong>.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {meta.credentialFields.map((f) => (
                  <label key={f.key} className="text-xs space-y-1">
                    <span style={{ color: "var(--ink-2)" }}>{f.label}</span>
                    <input
                      type={f.secret ? "password" : "text"}
                      value={forms[meta.key]?.[f.key] ?? ""}
                      onChange={(e) => setField(meta.key, f.key, e.target.value)}
                      placeholder={row?.has_credentials ? `••••••${row.credentials_last4}` : (f.placeholder ?? "")}
                      className="cf-input w-full px-3 py-2 text-sm"
                      autoComplete="off"
                    />
                  </label>
                ))}
                {meta.configFields.map((f) => (
                  <label key={f.key} className="text-xs space-y-1">
                    <span style={{ color: "var(--ink-2)" }}>{f.label}</span>
                    <input
                      type="text"
                      value={fieldValue(meta.key, f.key)}
                      onChange={(e) => setField(meta.key, f.key, e.target.value)}
                      placeholder={f.placeholder ?? ""}
                      className="cf-input w-full px-3 py-2 text-sm"
                    />
                  </label>
                ))}
                <label className="text-xs space-y-1">
                  <span style={{ color: "var(--ink-2)" }}>Ambiente</span>
                  <select
                    value={forms[meta.key]?.["environment"] ?? row?.environment ?? "production"}
                    onChange={(e) => setField(meta.key, "environment", e.target.value)}
                    className="cf-input w-full px-3 py-2 text-sm"
                  >
                    <option value="production">Produção</option>
                    <option value="sandbox">Sandbox</option>
                  </select>
                </label>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
