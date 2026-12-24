import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  advancedApi,
  type IntelConsentSummary,
  type IntelProviderConfig,
} from "@/services/advanced";

const FEATURE_LABELS: Array<{ key: string; label: string }> = [
  { key: "assistant", label: "Assistente financeiro" },
  { key: "narrative", label: "Relatórios inteligentes" },
  { key: "whatsapp_agent", label: "Agente de WhatsApp" },
];

export const ProviderPanel: React.FC = () => {
  const { notify } = useApp();
  const [config, setConfig] = useState<IntelProviderConfig | null>(null);
  const [consent, setConsent] = useState<IntelConsentSummary | null>(null);
  const [used, setUsed] = useState(0);
  const [apiKey, setApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.intelligence.provider();
      setConfig(res.config);
      setConsent(res.consent ?? null);
      setUsed(res.monthly_used);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar configuração de IA.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(patch: Record<string, unknown>) {
    setSaving(true);
    try {
      const res = await advancedApi.intelligence.saveProvider(patch);
      setConfig(res.config);
      setApiKey("");
      notify("Configuração de IA salva.", "good");
      void load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar configuração.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    setTesting(true);
    try {
      const res = await advancedApi.intelligence.testProvider();
      setConfig(res.config);
      notify(res.message, res.status === "ok" ? "good" : "warn");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao testar conexão com o provedor.", "bad");
    } finally {
      setTesting(false);
    }
  }

  function setFeatureLimit(key: string, value: number) {
    if (!config) return;
    const next = { ...config.feature_limits };
    if (!Number.isFinite(value) || value <= 0) delete next[key];
    else next[key] = Math.round(value);
    setConfig({ ...config, feature_limits: next });
  }

  if (loading || !config) {
    return (
      <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>
        Carregando configuração de IA...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="cf-card p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4" style={{ color: "var(--accent)" }} />
          <h2 className="font-display text-base font-bold">Provedor de IA (somente servidor)</h2>
        </div>
        <p style={{ color: "var(--ink-2)" }}>
          A chave é criptografada no backend e nunca é enviada ao navegador. Com a IA desativada, todos os
          módulos financeiros e as análises determinísticas continuam funcionando normalmente.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Provedor</span>
            <select
              value={config.provider}
              onChange={(e) =>
                setConfig({ ...config, provider: e.target.value as IntelProviderConfig["provider"] })
              }
              className="cf-input px-2 py-1.5 block w-full"
            >
              <option value="openai">OpenAI</option>
              <option value="gemini">Google Gemini</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Modelo</span>
            <input
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
              className="cf-input px-2 py-1.5 block w-full"
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>
              Chave de API {config.has_key ? `(salva ••••${config.api_key_last4})` : "(não configurada)"}
            </span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Informe para substituir a chave"
              className="cf-input px-2 py-1.5 block w-full"
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Limite mensal de requisições</span>
            <input
              type="number"
              min={0}
              max={100000}
              value={config.monthly_request_limit}
              onChange={(e) =>
                setConfig({ ...config, monthly_request_limit: Number(e.target.value) })
              }
              className="cf-input px-2 py-1.5 block w-full"
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Cache de respostas (minutos)</span>
            <input
              type="number"
              min={0}
              max={1440}
              value={config.cache_ttl_minutes}
              onChange={(e) => setConfig({ ...config, cache_ttl_minutes: Number(e.target.value) })}
              className="cf-input px-2 py-1.5 block w-full"
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Custo por 1M tokens de entrada (centavos)</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={config.input_cost_per_1m_cents}
              onChange={(e) =>
                setConfig({ ...config, input_cost_per_1m_cents: Number(e.target.value) })
              }
              className="cf-input px-2 py-1.5 block w-full"
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Custo por 1M tokens de saída (centavos)</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={config.output_cost_per_1m_cents}
              onChange={(e) =>
                setConfig({ ...config, output_cost_per_1m_cents: Number(e.target.value) })
              }
              className="cf-input px-2 py-1.5 block w-full"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {FEATURE_LABELS.map((f) => (
            <label key={f.key} className="space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Limite mensal · {f.label}</span>
              <input
                type="number"
                min={0}
                max={100000}
                value={config.feature_limits[f.key] ?? 0}
                onChange={(e) => setFeatureLimit(f.key, Number(e.target.value))}
                className="cf-input px-2 py-1.5 block w-full"
                placeholder="0 = usa o limite geral"
              />
            </label>
          ))}
        </div>

        <label
          className="flex items-start gap-2 p-3 rounded-xl border"
          style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
        >
          <input
            type="checkbox"
            checked={config.generative_assistant_enabled}
            onChange={(e) =>
              setConfig({ ...config, generative_assistant_enabled: e.target.checked })
            }
            className="mt-0.5"
          />
          <span style={{ color: "var(--ink-2)" }}>
            <strong>Usar IA generativa no assistente financeiro e nos relatórios.</strong> Quando
            desmarcado, o assistente responde apenas por regras determinísticas (sem custo e sem envio a
            provedores externos). Quando marcado, a pergunta do gestor e os números agregados são enviados
            ao provedor escolhido.
          </span>
        </label>

        <label
          className="flex items-start gap-2 p-3 rounded-xl border"
          style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
        >
          <input
            type="checkbox"
            checked={config.whatsapp_agent_enabled}
            onChange={(e) => setConfig({ ...config, whatsapp_agent_enabled: e.target.checked })}
            className="mt-0.5"
          />
          <span style={{ color: "var(--ink-2)" }}>
            <strong>Usar IA no agente de WhatsApp.</strong> O agente passa pelo controle central (limite
            mensal, consentimento, cache e registro de uso). Envia ao provedor a mensagem recebida, o nome
            do contato, as cobranças em aberto e a base de conhecimento da empresa. CPF, e-mail e
            documentos não são enviados.
          </span>
        </label>

        <label
          className="flex items-start gap-2 p-3 rounded-xl border"
          style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
        >
          <input
            type="checkbox"
            checked={config.consent_granted}
            onChange={(e) => setConfig({ ...config, consent_granted: e.target.checked })}
            className="mt-0.5"
          />
          <span style={{ color: "var(--ink-2)" }}>
            <strong>Consentimento de envio de dados ao provedor externo.</strong> Sem este consentimento
            registrado, nenhuma chamada é feita ao provedor. Provedor selecionado:{" "}
            <strong>{config.provider}</strong>
            {config.consent_granted_at
              ? ` · registrado em ${new Date(config.consent_granted_at).toLocaleString("pt-BR")}`
              : ""}
            {config.consent_version ? ` · versão ${config.consent_version}` : ""}.
          </span>
        </label>

        {consent ? (
          <div
            className="rounded-xl border p-3 space-y-1 text-[11px]"
            style={{ borderColor: "var(--line)", color: "var(--ink-2)" }}
          >
            <p className="font-semibold" style={{ color: "var(--ink)" }}>
              Dados que podem ser enviados ao provedor ({consent.provider})
            </p>
            <ul className="list-disc pl-4 space-y-0.5">
              {consent.data_sent.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <p className="font-semibold pt-1" style={{ color: "var(--ink)" }}>
              Dados que nunca são enviados
            </p>
            <ul className="list-disc pl-4 space-y-0.5">
              {consent.data_not_sent.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void save({ ...config, api_key: apiKey || undefined })}
            className="cf-btn-primary px-3 py-2 disabled:opacity-60"
          >
            {saving ? "Salvando..." : "Salvar configuração"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save({ ...config, enabled: !config.enabled })}
            className="cf-btn-secondary px-3 py-2 disabled:opacity-60"
          >
            {config.enabled ? "Desativar IA" : "Ativar IA"}
          </button>
          <button
            type="button"
            disabled={testing || !config.has_key}
            onClick={() => void testConnection()}
            className="cf-btn-secondary px-3 py-2 disabled:opacity-60"
          >
            {testing ? "Testando..." : "Testar conexão"}
          </button>
          {config.has_key ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save({ ...config, clear_key: true })}
              className="cf-btn-secondary px-3 py-2 disabled:opacity-60"
            >
              Remover chave
            </button>
          ) : null}
        </div>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          Status: <strong>{config.enabled ? "IA ativada" : "IA desativada"}</strong> · Uso generativo:{" "}
          <strong>
            {config.generative_assistant_enabled ? "habilitado" : "desabilitado (determinístico)"}
          </strong>{" "}
          · Agente WhatsApp: <strong>{config.whatsapp_agent_enabled ? "habilitado" : "desabilitado"}</strong>{" "}
          · Consentimento: <strong>{config.consent_granted ? "registrado" : "pendente"}</strong> · Uso no
          mês: {used} de {config.monthly_request_limit} requisições.
        </p>
        {config.last_verified_at ? (
          <p
            className="text-[11px]"
            style={{
              color: config.last_verified_status === "ok" ? "var(--good)" : "var(--warn)",
            }}
          >
            Último teste em {new Date(config.last_verified_at).toLocaleString("pt-BR")}:{" "}
            {config.last_verified_message}
          </p>
        ) : (
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Conexão ainda não verificada. Use "Testar conexão" para comprovar o funcionamento do provedor.
          </p>
        )}
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          O limite mensal geral, os limites por funcionalidade, o cache por empresa e a trava contra
          requisições simultâneas são aplicados no servidor. Ao atingir o limite, novas consultas são
          bloqueadas até o próximo mês e o assistente continua respondendo de forma determinística.
        </p>
      </section>

      <section className="cf-card p-4 flex items-start gap-2 text-[11px]" style={{ color: "var(--ink-3)" }}>
        <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: "var(--good)" }} />
        <span>
          As respostas do assistente são calculadas no servidor com dados da própria empresa. Nenhum dado
          pessoal desnecessário é enviado ao provedor e nenhuma empresa acessa dados de outra.
        </span>
      </section>
    </div>
  );
};
