import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, KeyRound, RefreshCw, Save, ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type CredentialRow } from "@/services/financeEcosystem";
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

const CATEGORY_ORDER = ["financeiro", "fiscal", "erp", "comunicacao", "automacao", "produtividade", "crm", "ia"];

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export const CredentialsCenterPanel: React.FC = () => {
  const { notify } = useApp();
  const [rows, setRows] = useState<CredentialRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>("");
  const [openKey, setOpenKey] = useState<string>("");
  const [busy, setBusy] = useState<string>("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [configForm, setConfigForm] = useState<Record<string, string>>({});
  const [env, setEnv] = useState<string>("production");
  const [enabled, setEnabled] = useState<boolean>(true);
  const [oauthAuthorize, setOauthAuthorize] = useState<string>("");
  const [oauthCallback, setOauthCallback] = useState<string>("");
  const [companyId, setCompanyId] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeEcosystemApi.credentials.list();
      setRows(res.rows);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar a central de credenciais.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const list = category ? rows.filter((r) => r.category === category) : rows;
    return [...list].sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
  }, [rows, category]);

  const summary = useMemo(() => {
    return {
      total: rows.length,
      configured: rows.filter((r) => r.configured).length,
      homologated: rows.filter((r) => r.status === "homologated").length,
      errors: rows.filter((r) => r.status === "auth_error" || r.status === "unavailable").length,
    };
  }, [rows]);

  const openRow = (row: CredentialRow) => {
    if (openKey === row.key) {
      setOpenKey("");
      return;
    }
    setOpenKey(row.key);
    setForm({});
    const cfg: Record<string, string> = {};
    for (const f of row.config_fields) cfg[f.key] = String(row.config?.[f.key] ?? "");
    setConfigForm(cfg);
    setEnv(row.environment || "production");
    setEnabled(row.enabled);
    setOauthAuthorize(row.oauth_authorize_url || "");
    setOauthCallback(row.oauth_callback_url || "");
    setCompanyId(row.company_identifier || "");
  };

  const save = async (row: CredentialRow) => {
    setBusy(row.key);
    try {
      const credentials: Record<string, string> = {};
      for (const f of row.credential_fields) {
        const v = (form[f.key] ?? "").trim();
        if (v) credentials[f.key] = v;
      }
      const res = await financeEcosystemApi.credentials.save({
        provider: row.key,
        credentials,
        config: configForm,
        environment: env,
        is_enabled: enabled,
        oauth_authorize_url: oauthAuthorize,
        oauth_callback_url: oauthCallback,
        company_identifier: companyId,
      });
      notify(
        res.fields_changed.length > 0
          ? `${row.label}: credenciais salvas (${res.fields_changed.join(", ")}).`
          : `${row.label}: configuração salva.`,
        "good",
      );
      setForm({});
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao salvar credenciais.", "bad");
    } finally {
      setBusy("");
    }
  };

  const test = async (row: CredentialRow) => {
    setBusy(row.key);
    try {
      const res = await financeEcosystemApi.credentials.test(row.key);
      notify(`${row.label}: ${res.message}`, res.ok ? "good" : "bad");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha no teste de conexão.", "bad");
    } finally {
      setBusy("");
    }
  };

  const clear = async (row: CredentialRow) => {
    setBusy(row.key);
    try {
      await financeEcosystemApi.credentials.clear(row.key);
      notify(`${row.label}: credenciais removidas.`, "good");
      setForm({});
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao remover credenciais.", "bad");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="cf-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Central de Integrações</p>
          <h2 className="text-lg font-display font-bold" style={{ color: "var(--ink)" }}>
            Central de Credenciais
          </h2>
          <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
            Configure, substitua e teste as credenciais de cada serviço externo. Os segredos ficam cifrados no backend e
            nunca são exibidos completos — apenas os 4 últimos caracteres.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="cf-btn-secondary px-3 py-2 text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Integrações" value={String(summary.total)} />
        <StatCard label="Configuradas" value={String(summary.configured)} />
        <StatCard label="Homologadas" value={String(summary.homologated)} tone="good" />
        <StatCard label="Com erro" value={String(summary.errors)} tone={summary.errors > 0 ? "bad" : "default"} />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {["", ...CATEGORY_ORDER].map((c) => {
          const active = category === c;
          const label = c === "" ? "Todas" : (rows.find((r) => r.category === c)?.category_label ?? c);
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

      {loading && rows.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--ink-2)" }}>Carregando integrações...</p>
      ) : (
        <div className="space-y-2">
          {filtered.map((row) => {
            const style = STATUS_STYLE[row.status] ?? STATUS_STYLE["not_configured"];
            const open = openKey === row.key;
            return (
              <div key={row.key} className="cf-card-subtle p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <KeyRound className="w-3.5 h-3.5" style={{ color: "var(--ink-3)" }} />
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
                      {row.configured ? `Credencial salva · ambiente ${row.environment}` : "Não configurada"}
                      {row.last_test_at ? ` · último teste ${formatDateTime(row.last_test_at)}` : ""}
                      {row.last_test_message ? ` · ${row.last_test_message}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => openRow(row)} className="cf-btn-secondary px-3 py-1.5 text-xs">
                      {open ? "Fechar" : "Configurar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void test(row)}
                      disabled={busy === row.key}
                      className="cf-btn-primary px-3 py-1.5 text-xs"
                    >
                      {busy === row.key ? "Testando..." : "Testar conexão"}
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="mt-3 space-y-3 border-t pt-3" style={{ borderColor: "var(--line)" }}>
                    {row.notes && (
                      <p className="text-[11px]" style={{ color: "var(--ink-2)" }}>{row.notes}</p>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {row.credential_fields.map((f) => (
                        <label key={f.key} className="text-xs space-y-1">
                          <span style={{ color: "var(--ink-2)" }}>
                            {f.label}
                            {row.last4?.[f.key] ? ` · salvo ••••${row.last4[f.key]}` : ""}
                          </span>
                          <input
                            type={f.secret ? "password" : "text"}
                            autoComplete="off"
                            className="cf-input w-full px-3 py-2 text-xs"
                            placeholder={row.last4?.[f.key] ? "Deixe em branco para manter o valor atual" : (f.placeholder ?? "")}
                            value={form[f.key] ?? ""}
                            onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                          />
                        </label>
                      ))}
                      {row.config_fields.map((f) => (
                        <label key={f.key} className="text-xs space-y-1">
                          <span style={{ color: "var(--ink-2)" }}>{f.label}</span>
                          <input
                            type="text"
                            className="cf-input w-full px-3 py-2 text-xs"
                            placeholder={f.placeholder ?? ""}
                            value={configForm[f.key] ?? ""}
                            onChange={(e) => setConfigForm({ ...configForm, [f.key]: e.target.value })}
                          />
                        </label>
                      ))}
                      <label className="text-xs space-y-1">
                        <span style={{ color: "var(--ink-2)" }}>Ambiente</span>
                        <select className="cf-input w-full px-3 py-2 text-xs" value={env} onChange={(e) => setEnv(e.target.value)}>
                          {row.environment_options.map((o) => (
                            <option key={o} value={o}>{o === "production" ? "Produção" : o === "sandbox" ? "Sandbox" : "Homologação"}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs space-y-1">
                        <span style={{ color: "var(--ink-2)" }}>Identificador da empresa (opcional)</span>
                        <input type="text" className="cf-input w-full px-3 py-2 text-xs" value={companyId} onChange={(e) => setCompanyId(e.target.value)} />
                      </label>
                      <label className="text-xs space-y-1">
                        <span style={{ color: "var(--ink-2)" }}>URL de autorização OAuth (opcional)</span>
                        <input type="url" className="cf-input w-full px-3 py-2 text-xs" placeholder={row.oauth_authorize_hint || "https://..."} value={oauthAuthorize} onChange={(e) => setOauthAuthorize(e.target.value)} />
                      </label>
                      <label className="text-xs space-y-1">
                        <span style={{ color: "var(--ink-2)" }}>URL de callback OAuth (opcional)</span>
                        <input type="url" className="cf-input w-full px-3 py-2 text-xs" placeholder="https://seu-dominio/api/oauth/callback" value={oauthCallback} onChange={(e) => setOauthCallback(e.target.value)} />
                      </label>
                    </div>
                    {row.oauth_callback_hint && (
                      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>{row.oauth_callback_hint}</p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--ink-2)" }}>
                        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
                        Integração ativa
                      </label>
                      <div className="flex items-center gap-2">
                        {row.configured && (
                          <button type="button" onClick={() => void clear(row)} disabled={busy === row.key} className="cf-btn-secondary px-3 py-1.5 text-xs">
                            <Trash2 className="w-3.5 h-3.5" /> Remover credenciais
                          </button>
                        )}
                        <button type="button" onClick={() => void save(row)} disabled={busy === row.key} className="cf-btn-primary px-3 py-1.5 text-xs">
                          <Save className="w-3.5 h-3.5" /> {busy === row.key ? "Salvando..." : "Salvar credenciais"}
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                      Requisito externo: {row.external_requirement} · Limitações: {row.limitations}
                    </p>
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
