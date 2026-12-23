import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelProviderConfig } from "@/services/advanced";

export const ProviderPanel: React.FC = () => {
  const { notify } = useApp();
  const [config, setConfig] = useState<IntelProviderConfig | null>(null);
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

  if (loading || !config) {
    return <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Carregando configuração de IA...</div>;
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
              onChange={(e) => setConfig({ ...config, provider: e.target.value as IntelProviderConfig["provider"] })}
              className="cf-input px-2 py-1.5 block w-full"
            >
              <option value="openai">OpenAI</option>
              <option value="gemini">Google Gemini</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Modelo</span>
            <input value={config.model} onChange={(e) => setConfig({ ...config, model: e.target.value })} className="cf-input px-2 py-1.5 block w-full" />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Chave de API {config.has_key ? `(salva ••••${config.api_key_last4})` : "(não configurada)"}</span>
            <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Informe para substituir a chave" className="cf-input px-2 py-1.5 block w-full" />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Limite mensal de requisições</span>
            <input type="number" min={0} max={100000} value={config.monthly_request_limit} onChange={(e) => setConfig({ ...config, monthly_request_limit: Number(e.target.value) })} className="cf-input px-2 py-1.5 block w-full" />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Cache de respostas (minutos)</span>
            <input type="number" min={0} max={1440} value={config.cache_ttl_minutes} onChange={(e) => setConfig({ ...config, cache_ttl_minutes: Number(e.target.value) })} className="cf-input px-2 py-1.5 block w-full" />
          </label>
        </div>
        <label className="flex items-start gap-2 p-3 rounded-xl border" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
          <input
            type="checkbox"
            checked={config.generative_assistant_enabled}
            onChange={(e) => setConfig({ ...config, generative_assistant_enabled: e.target.checked })}
            className="mt-0.5"
          />
          <span style={{ color: "var(--ink-2)" }}>
            <strong>Usar IA generativa no assistente financeiro.</strong> Quando desmarcado, o assistente responde
            apenas por regras determinísticas (sem custo e sem envio a provedores externos). Quando marcado, a
            pergunta do gestor e os números agregados da resposta são enviados ao provedor escolhido.
          </span>
        </label>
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
          <strong>{config.generative_assistant_enabled ? "habilitado" : "desabilitado (determinístico)"}</strong> · Uso no
          mês: {used} de {config.monthly_request_limit} requisições.
        </p>
        {config.last_verified_at ? (
          <p className="text-[11px]" style={{ color: config.last_verified_status === "ok" ? "var(--good)" : "var(--warn)" }}>
            Último teste em {new Date(config.last_verified_at).toLocaleString("pt-BR")}: {config.last_verified_message}
          </p>
        ) : (
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Conexão ainda não verificada. Use "Testar conexão" para comprovar o funcionamento do provedor.
          </p>
        )}
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          Ao ativar a IA, a empresa autoriza o envio ao provedor escolhido apenas de números agregados
          (totais, contagens e período) e da pergunta digitada pelo gestor. Nomes, telefones, CPF e
          dados de clientes não são enviados. O limite mensal e o cache de respostas são aplicados no
          servidor; ao atingir o limite, novas consultas são bloqueadas até o próximo mês.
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
