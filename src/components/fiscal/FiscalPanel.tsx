import React, { useCallback, useEffect, useState } from "react";
import { FileText, RefreshCw, Send, XCircle } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type FiscalDocument, type FiscalSettings } from "@/services/financeEcosystem";
import { formatCurrencyBRL } from "@/utils/validators";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  processing: "Processando",
  authorized: "Autorizada",
  rejected: "Rejeitada",
  cancelled: "Cancelada",
  denied: "Negada",
};

const STATUS_COLOR: Record<string, string> = {
  authorized: "var(--good)",
  rejected: "var(--bad)",
  denied: "var(--bad)",
  cancelled: "var(--ink-3)",
  processing: "var(--info)",
  pending: "var(--warn)",
};

const EMPTY_FORM = {
  provider: "focus_nfe",
  environment: "homologation",
  cnpj: "",
  razao_social: "",
  inscricao_municipal: "",
  inscricao_estadual: "",
  regime_tributario: "simples_nacional",
  codigo_servico: "",
  natureza_operacao: "",
  serie: "1",
  auto_issue_enabled: false,
  min_amount: "",
  require_document: false,
  token: "",
  api_key: "",
  empresa_id: "",
};

export const FiscalPanel: React.FC = () => {
  const { notify } = useApp();
  const [form, setForm] = useState(EMPTY_FORM);
  const [credentialsConfigured, setCredentialsConfigured] = useState(false);
  const [documents, setDocuments] = useState<FiscalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cancelId, setCancelId] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, docs] = await Promise.all([financeEcosystemApi.fiscal.get(), financeEcosystemApi.fiscal.documents()]);
      setDocuments(docs);
      setCredentialsConfigured(Boolean(cfg.settings?.credentials_configured));
      if (cfg.settings) {
        const s: FiscalSettings = cfg.settings;
        const rules = (s.auto_issue_rules ?? {}) as Record<string, unknown>;
        setForm({
          provider: s.provider,
          environment: s.environment,
          cnpj: s.cnpj,
          razao_social: s.razao_social,
          inscricao_municipal: s.inscricao_municipal,
          inscricao_estadual: s.inscricao_estadual,
          regime_tributario: s.regime_tributario,
          codigo_servico: s.codigo_servico,
          natureza_operacao: s.natureza_operacao,
          serie: s.serie,
          auto_issue_enabled: s.auto_issue_enabled,
          min_amount: rules["min_amount_cents"] ? String(Number(rules["min_amount_cents"]) / 100) : "",
          require_document: rules["require_client_document"] === true,
          token: "",
          api_key: "",
          empresa_id: "",
        });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar configuração fiscal.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    try {
      await financeEcosystemApi.fiscal.save({
        provider: form.provider,
        environment: form.environment,
        cnpj: form.cnpj,
        razao_social: form.razao_social,
        inscricao_municipal: form.inscricao_municipal,
        inscricao_estadual: form.inscricao_estadual,
        regime_tributario: form.regime_tributario,
        codigo_servico: form.codigo_servico,
        natureza_operacao: form.natureza_operacao,
        serie: form.serie,
        auto_issue_enabled: form.auto_issue_enabled,
        auto_issue_rules: {
          min_amount_cents: form.min_amount ? Math.round(Number(form.min_amount.replace(",", ".")) * 100) : 0,
          require_client_document: form.require_document,
        },
        credentials: {
          token: form.token || undefined,
          api_key: form.api_key || undefined,
          empresa_id: form.empresa_id || undefined,
        },
      });
      notify("Configuração fiscal salva.", "good");
      setForm((f) => ({ ...f, token: "", api_key: "", empresa_id: "" }));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar configuração fiscal.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function retry(id: string) {
    setBusy(true);
    try {
      await financeEcosystemApi.fiscal.retry(id);
      notify("Documento reenviado ao provedor.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao reenviar documento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!cancelId || cancelReason.trim().length < 5) {
      notify("Informe o motivo do cancelamento.", "warn");
      return;
    }
    setBusy(true);
    try {
      await financeEcosystemApi.fiscal.cancel(cancelId, cancelReason);
      notify("Cancelamento solicitado ao provedor.", "good");
      setCancelId("");
      setCancelReason("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cancelar documento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  type StringFieldKey = Exclude<keyof typeof EMPTY_FORM, "auto_issue_enabled" | "require_document">;

  const field = (label: string, key: StringFieldKey, placeholder = "", type = "text") => (
    <label className="block text-xs space-y-1">
      <span style={{ color: "var(--ink-2)" }}>{label}</span>
      <input
        type={type}
        className="cf-input w-full px-2 py-1.5 text-xs"
        placeholder={placeholder}
        value={String(form[key] ?? "")}
        onChange={(e) => setForm({ ...form, [key]: e.target.value } as typeof EMPTY_FORM)}
      />
    </label>
  );

  return (
    <section className="cf-card p-5 space-y-4">
      <div>
        <p className="cf-eyebrow">Fase 55 · Emissão fiscal</p>
        <h2 className="font-display text-lg font-bold tracking-tight mt-0.5">Configuração fiscal e documentos emitidos</h2>
        <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
          Integração real com Focus NFe, PlugNotas e eNotas usando as credenciais da sua empresa. Sem credenciais
          configuradas nenhuma nota é simulada. A emissão automática só ocorre quando habilitada e permitida pela regra fiscal.
        </p>
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl" style={{ backgroundColor: "var(--card-2)" }} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Provedor</span>
              <select className="cf-input w-full px-2 py-1.5 text-xs" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })}>
                <option value="focus_nfe">Focus NFe</option>
                <option value="plugnotas">PlugNotas</option>
                <option value="enotas">eNotas</option>
              </select>
            </label>
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Ambiente</span>
              <select className="cf-input w-full px-2 py-1.5 text-xs" value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })}>
                <option value="homologation">Homologação (testes)</option>
                <option value="production">Produção</option>
              </select>
            </label>
            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Regime tributário</span>
              <select className="cf-input w-full px-2 py-1.5 text-xs" value={form.regime_tributario} onChange={(e) => setForm({ ...form, regime_tributario: e.target.value })}>
                <option value="mei">MEI</option>
                <option value="simples_nacional">Simples Nacional</option>
                <option value="lucro_presumido">Lucro Presumido</option>
                <option value="lucro_real">Lucro Real</option>
              </select>
            </label>
            {field("CNPJ", "cnpj", "Somente números")}
            {field("Razão social", "razao_social")}
            {field("Inscrição municipal", "inscricao_municipal")}
            {field("Inscrição estadual", "inscricao_estadual", "Quando aplicável")}
            {field("Código de serviço", "codigo_servico")}
            {field("Natureza da operação", "natureza_operacao", "Ex.: Prestação de serviços")}
            {field("Série", "serie")}
            {field("Valor mínimo para emissão automática (R$)", "min_amount", "0,00")}
            {field("Token / API key do provedor", "token", credentialsConfigured ? "Já configurado — deixe em branco para manter" : "", "password")}
            {field("API key (PlugNotas/eNotas)", "api_key", credentialsConfigured ? "Já configurado — deixe em branco para manter" : "", "password")}
            {field("ID da empresa (eNotas)", "empresa_id")}
          </div>
          <div className="flex flex-wrap gap-4 items-center text-xs">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.auto_issue_enabled} onChange={(e) => setForm({ ...form, auto_issue_enabled: e.target.checked })} />
              Emitir automaticamente ao confirmar pagamento
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.require_document} onChange={(e) => setForm({ ...form, require_document: e.target.checked })} />
              Exigir CPF/CNPJ válido do cliente
            </label>
            <button type="button" disabled={busy} onClick={() => void save()} className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-60">
              Salvar configuração fiscal
            </button>
          </div>

          <div>
            <p className="text-xs font-semibold mb-2 flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Documentos fiscais</p>
            {documents.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum documento fiscal emitido ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Tipo</th>
                      <th className="py-2">Provedor</th>
                      <th className="py-2">Ambiente</th>
                      <th className="py-2 text-right">Valor</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Número / Protocolo</th>
                      <th className="py-2">Erro</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {documents.slice(0, 60).map((d) => (
                      <tr key={d.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 uppercase">{d.doc_type}</td>
                        <td className="py-2">{d.provider}</td>
                        <td className="py-2">{d.environment === "production" ? "Produção" : "Homologação"}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(d.amount_cents)}</td>
                        <td className="py-2" style={{ color: STATUS_COLOR[d.status] ?? "var(--ink-2)" }}>{STATUS_LABEL[d.status] ?? d.status}</td>
                        <td className="py-2">{d.number || "—"}{d.protocol ? ` · ${d.protocol}` : ""}</td>
                        <td className="py-2 max-w-[200px] truncate" title={d.error} style={{ color: "var(--bad)" }}>{d.error || "—"}</td>
                        <td className="py-2 text-right whitespace-nowrap">
                          {d.pdf_url ? <a href={d.pdf_url} target="_blank" rel="noreferrer" className="cf-btn-secondary px-2 py-1 text-[11px] mr-1">PDF</a> : null}
                          {["rejected", "denied", "pending"].includes(d.status) ? (
                            <button type="button" disabled={busy} onClick={() => void retry(d.id)} className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 mr-1">
                              <RefreshCw className="w-3 h-3" /> Reenviar
                            </button>
                          ) : null}
                          {d.status === "authorized" ? (
                            <button type="button" disabled={busy} onClick={() => setCancelId(d.id)} className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" /> Cancelar
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {cancelId ? (
            <div className="p-3 rounded-xl border flex flex-wrap gap-2 items-center" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
              <Send className="w-3.5 h-3.5" />
              <input className="cf-input px-2 py-1.5 text-xs flex-1 min-w-[200px]" placeholder="Motivo do cancelamento" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
              <button type="button" disabled={busy} onClick={() => void cancel()} className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-60">Confirmar cancelamento</button>
              <button type="button" onClick={() => setCancelId("")} className="cf-btn-secondary px-3 py-1.5 text-xs">Voltar</button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};
