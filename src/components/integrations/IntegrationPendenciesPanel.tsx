import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, KeyRound, ListChecks, RefreshCw, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type OAuthTokenRow, type PendenciesPayload } from "@/services/financeEcosystem";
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

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export const IntegrationPendenciesPanel: React.FC = () => {
  const { notify } = useApp();
  const [payload, setPayload] = useState<PendenciesPayload | null>(null);
  const [tokens, setTokens] = useState<OAuthTokenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState<string>("");
  const [expanded, setExpanded] = useState<string>("");
  const [reconnect, setReconnect] = useState<{ provider: string; access: string; refresh: string }>({ provider: "", access: "", refresh: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, o] = await Promise.all([financeEcosystemApi.etapa61.pendencies(), financeEcosystemApi.etapa61.oauth()]);
      setPayload(p);
      setTokens(o.tokens);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar o painel de pendências.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = useMemo(() => {
    const list = payload?.items ?? [];
    return filter ? list.filter((i) => i.status === filter) : list;
  }, [payload, filter]);

  const refreshToken = async (provider: string, ref: string) => {
    setBusy(`oauth:${provider}`);
    try {
      const res = await financeEcosystemApi.etapa61.oauthRefresh(provider, ref);
      notify(
        res.refreshed
          ? `${provider}: token renovado com sucesso.`
          : res.needs_reauth
            ? `${provider}: reconexão necessária (${res.error}).`
            : `${provider}: ${res.error || "nenhuma renovação necessária."}`,
        res.refreshed ? "good" : res.needs_reauth ? "bad" : "info",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao renovar token.", "bad");
    } finally {
      setBusy("");
    }
  };

  const saveReconnect = async () => {
    if (!reconnect.provider || !reconnect.access.trim()) {
      notify("Informe o provedor e o novo access token.", "bad");
      return;
    }
    setBusy("reconnect");
    try {
      await financeEcosystemApi.etapa61.oauthReconnect({
        provider: reconnect.provider,
        access_token: reconnect.access.trim(),
        refresh_token: reconnect.refresh.trim() || undefined,
      });
      notify(`${reconnect.provider}: conexão OAuth restabelecida.`, "good");
      setReconnect({ provider: "", access: "", refresh: "" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao reconectar.", "bad");
    } finally {
      setBusy("");
    }
  };

  const summary = payload?.summary;

  return (
    <section className="cf-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow flex items-center gap-2">
            <ListChecks className="w-4 h-4" /> PAINEL DE PENDÊNCIAS DAS INTEGRAÇÕES
          </p>
          <h2 className="text-lg font-display font-bold mt-1">O que falta, quem resolve e último teste real</h2>
          <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
            Separa pendências de desenvolvimento das dependências externas (credenciais, autorização e habilitação comercial).
          </p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="cf-btn-secondary px-3 py-2 text-xs flex items-center gap-2">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
          <StatCard label="Integrações" value={String(summary.total)} />
          <StatCard label="Homologadas" value={String(summary.homologated)} tone="good" />
          <StatCard label="Conectadas" value={String(summary.connected)} tone="good" />
          <StatCard label="Aguardando cliente" value={String(summary.awaiting_client)} tone="warn" />
          <StatCard label="Erro de autenticação" value={String(summary.auth_error)} tone="bad" />
          <StatCard label="Não implementadas" value={String(summary.not_implemented)} tone="bad" />
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {["", "homologated", "pending_homologation", "not_configured", "awaiting_authorization", "auth_error", "not_implemented"].map((s) => (
          <button
            key={s || "all"}
            onClick={() => setFilter(s)}
            className="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors"
            style={{
              borderColor: filter === s ? "var(--accent)" : "var(--border)",
              backgroundColor: filter === s ? "var(--accent)" : "transparent",
              color: filter === s ? "#fff" : "var(--ink-2)",
            }}
          >
            {s === "" ? "Todas" : s === "homologated" ? "Homologadas" : s === "pending_homologation" ? "Homologação pendente" : s === "not_configured" ? "Não configuradas" : s === "awaiting_authorization" ? "Aguardando autorização" : s === "auth_error" ? "Erro de autenticação" : "Não implementadas"}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const st = STATUS_STYLE[item.status] ?? STATUS_STYLE["not_configured"]!;
          const open = expanded === item.key;
          return (
            <div key={item.key} className="cf-card-subtle p-3">
              <button onClick={() => setExpanded(open ? "" : item.key)} className="w-full flex flex-wrap items-center justify-between gap-2 text-left">
                <div className="flex items-center gap-2 min-w-0">
                  {item.status === "homologated" ? <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: "var(--good)" }} /> : <CircleAlert className="w-4 h-4 shrink-0" style={{ color: st.color }} />}
                  <span className="font-semibold text-sm truncate">{item.label}</span>
                  <span className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-2)" }}>{item.category_label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ color: st.color, backgroundColor: st.bg }}>{item.status_label}</span>
                  <span className="text-[11px]" style={{ color: "var(--ink-2)" }}>{open ? "▲" : "▼"}</span>
                </div>
              </button>
              {open && (
                <div className="mt-3 grid gap-2 text-xs" style={{ color: "var(--ink-2)" }}>
                  <div className="grid md:grid-cols-2 gap-2">
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>O que falta:</span> {item.missing.length > 0 ? item.missing.join(" · ") : "Nada pendente de configuração."}</div>
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>Quem resolve:</span> {item.owner}</div>
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>Pendência técnica:</span> {item.technical_pending || "Nenhuma."}</div>
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>Requisito externo:</span> {item.external_requirement}</div>
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>Último teste:</span> {formatDateTime(item.last_test_at)} {item.last_test_ok === null ? "" : item.last_test_ok ? "· sucesso" : "· falhou"}</div>
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>Resultado:</span> {item.last_test_message || "—"}</div>
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>Última sincronização:</span> {formatDateTime(item.last_sync_at)}</div>
                    <div><span className="font-semibold" style={{ color: "var(--ink)" }}>Limitações:</span> {item.limitations}</div>
                  </div>
                  {item.last_error && <div style={{ color: "var(--bad)" }}>Último erro: {item.last_error}</div>}
                </div>
              )}
            </div>
          );
        })}
        {!loading && items.length === 0 && (
          <p className="text-xs" style={{ color: "var(--ink-2)" }}>Nenhuma integração neste filtro.</p>
        )}
      </div>

      <div className="pt-3 border-t" style={{ borderColor: "var(--border)" }}>
        <p className="cf-eyebrow flex items-center gap-2"><KeyRound className="w-4 h-4" /> TOKENS OAUTH — RENOVAÇÃO AUTOMÁTICA</p>
        <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
          Renovação antecipada com trava de concorrência, backoff e aviso ao administrador quando é necessária nova autorização.
        </p>
        <div className="mt-3 space-y-2">
          {tokens.length === 0 && <p className="text-xs" style={{ color: "var(--ink-2)" }}>Nenhuma conexão OAuth registrada ainda.</p>}
          {tokens.map((t) => (
            <div key={t.id} className="cf-card-subtle p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-sm">{t.provider}{t.connection_ref ? ` · ${t.connection_ref}` : ""}</div>
                <div style={{ color: "var(--ink-2)" }}>
                  Expira: {formatDateTime(t.expires_at)} · Próxima renovação: {formatDateTime(t.next_refresh_at)} · Última: {formatDateTime(t.last_refresh_at)}
                </div>
                {t.needs_reauth && <div style={{ color: "var(--bad)" }}>Reconexão necessária: {t.last_refresh_error || "refresh token inválido"}</div>}
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ color: t.needs_reauth ? "var(--bad)" : "var(--good)", backgroundColor: t.needs_reauth ? "color-mix(in srgb, var(--bad) 12%, transparent)" : "color-mix(in srgb, var(--good) 12%, transparent)" }}>
                  {t.needs_reauth ? "Reconectar" : t.status === "active" ? "Ativo" : t.status}
                </span>
                <button onClick={() => void refreshToken(t.provider, t.connection_ref)} disabled={busy === `oauth:${t.provider}`} className="cf-btn-secondary px-2.5 py-1.5 text-[11px] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> {busy === `oauth:${t.provider}` ? "Renovando..." : "Renovar agora"}
                </button>
                <button onClick={() => setReconnect({ provider: t.provider, access: "", refresh: "" })} className="cf-btn-secondary px-2.5 py-1.5 text-[11px]">Reconectar</button>
              </div>
            </div>
          ))}
        </div>
        {reconnect.provider && (
          <div className="mt-3 cf-card-subtle p-3 space-y-2">
            <p className="text-xs font-semibold">Reconectar {reconnect.provider} sem perder as configurações existentes</p>
            <input type="password" value={reconnect.access} onChange={(e) => setReconnect({ ...reconnect, access: e.target.value })} placeholder="Novo access token" className="cf-input w-full px-3 py-2 text-xs" />
            <input type="password" value={reconnect.refresh} onChange={(e) => setReconnect({ ...reconnect, refresh: e.target.value })} placeholder="Novo refresh token (opcional)" className="cf-input w-full px-3 py-2 text-xs" />
            <div className="flex gap-2">
              <button onClick={() => void saveReconnect()} disabled={busy === "reconnect"} className="cf-btn-primary px-3 py-1.5 text-xs">{busy === "reconnect" ? "Salvando..." : "Salvar reconexão"}</button>
              <button onClick={() => setReconnect({ provider: "", access: "", refresh: "" })} className="cf-btn-secondary px-3 py-1.5 text-xs">Cancelar</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
