import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Plug, RefreshCw, Save, ShieldCheck, XCircle } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { pspApi, type PspMeta, type PspProviderRow } from "@/services/psp";

export const PspProvidersTab: React.FC = () => {
  const { notify } = useApp();
  const [catalog, setCatalog] = useState<PspMeta[]>([]);
  const [rows, setRows] = useState<PspProviderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [forms, setForms] = useState<Record<string, Record<string, string>>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cat, list] = await Promise.all([pspApi.catalog(), pspApi.providers()]);
      setCatalog(cat);
      setRows(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar PSPs.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function rowOf(key: string): PspProviderRow | undefined {
    return rows.find((r) => r.psp_key === key);
  }

  function setField(key: string, field: string, value: string) {
    setForms((prev) => ({ ...prev, [key]: { ...(prev[key] ?? {}), [field]: value } }));
  }

  async function save(meta: PspMeta, extra: Record<string, unknown> = {}) {
    setBusyKey(meta.key);
    try {
      const form = forms[meta.key] ?? {};
      const credentials: Record<string, string> = {};
      for (const f of meta.credentialFields) {
        if (form[f.key]) credentials[f.key] = form[f.key]!;
      }
      await pspApi.saveProvider({
        psp_key: meta.key,
        credentials,
        environment: form["environment"] ?? rowOf(meta.key)?.environment ?? "sandbox",
        ...extra,
      });
      notify(`${meta.label} salvo.`, "good");
      setForms((prev) => ({ ...prev, [meta.key]: {} }));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar PSP.", "bad");
    } finally {
      setBusyKey("");
    }
  }

  async function verify(meta: PspMeta) {
    setBusyKey(meta.key);
    try {
      const res = await pspApi.verifyProvider(meta.key);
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
        Credenciais ficam exclusivamente no backend, criptografadas por empresa. O Mercado Pago atual
        continua funcionando e é usado como compatibilidade quando nenhum outro PSP estiver habilitado.
      </div>

      {catalog.map((meta) => {
        const row = rowOf(meta.key);
        const busy = busyKey === meta.key;
        return (
          <section key={meta.key} className="cf-card p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display font-bold text-base">{meta.label}</h3>
                  {row?.is_primary ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}>
                      Principal
                    </span>
                  ) : null}
                  {row?.is_secondary ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}>
                      Secundário
                    </span>
                  ) : null}
                  {!meta.implemented ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: "var(--warn-soft, var(--card-3))", color: "var(--warn)" }}>
                      Arquitetura preparada
                    </span>
                  ) : null}
                  {row?.status === "verified" ? (
                    <CheckCircle2 className="w-4 h-4" style={{ color: "var(--good)" }} />
                  ) : row?.status === "error" ? (
                    <XCircle className="w-4 h-4" style={{ color: "var(--bad)" }} />
                  ) : null}
                </div>
                <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
                  {meta.description}
                </p>
                <p className="text-[11px] mt-1" style={{ color: "var(--ink-3)" }}>
                  Meios: {meta.methods.length ? meta.methods.join(", ") : "—"} · Operações:{" "}
                  {meta.operations.join(", ")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void verify(meta)}
                  className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Plug className="w-3.5 h-3.5" /> Testar conexão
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

            {row?.last_verified_message ? (
              <p className="text-[11px]" style={{ color: row.status === "verified" ? "var(--good)" : "var(--bad)" }}>
                {row.last_verified_message}
              </p>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <p className="text-xs sm:col-span-2" style={{ color: "var(--ink-2)" }}>
                Notificações de pagamento exigem autenticação de origem. Configure a chave de assinatura ou o token correspondente no provedor e aqui; sem isso, use a consulta manual de status. Efí requer encaminhamento autenticado de suas notificações.
              </p>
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
              <label className="text-xs space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Ambiente</span>
                <select
                  value={forms[meta.key]?.["environment"] ?? row?.environment ?? "sandbox"}
                  onChange={(e) => setField(meta.key, "environment", e.target.value)}
                  className="cf-input w-full px-3 py-2 text-sm"
                >
                  <option value="sandbox">Sandbox</option>
                  <option value="production">Produção</option>
                </select>
              </label>
            </div>
          </section>
        );
      })}
    </div>
  );
};
