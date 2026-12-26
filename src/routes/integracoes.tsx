import { createFileRoute } from "@tanstack/react-router";
import React, { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import {
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wifi,
} from "lucide-react";
import { EvolutionPairingQR } from "@/components/EvolutionPairingQR";
import { PartnerManagedWhatsApp } from "@/components/PartnerManagedWhatsApp";
import { LazyBoundary } from "@/components/LazyPanel";

// Etapa 76 — painéis avançados de integração carregados sob demanda.
const IntegrationsHubPanel = lazy(() =>
  import("@/components/integrations/IntegrationsHubPanel").then((m) => ({
    default: m.IntegrationsHubPanel,
  })),
);
const OpenFinanceErpPanel = lazy(() =>
  import("@/components/integrations/OpenFinanceErpPanel").then((m) => ({
    default: m.OpenFinanceErpPanel,
  })),
);
const IntegrationStatusPanel = lazy(() =>
  import("@/components/integrations/IntegrationStatusPanel").then((m) => ({
    default: m.IntegrationStatusPanel,
  })),
);
const CredentialsCenterPanel = lazy(() =>
  import("@/components/integrations/CredentialsCenterPanel").then((m) => ({
    default: m.CredentialsCenterPanel,
  })),
);
const PaymentHomologationPanel = lazy(() =>
  import("@/components/integrations/PaymentHomologationPanel").then((m) => ({
    default: m.PaymentHomologationPanel,
  })),
);
const IntegrationPendenciesPanel = lazy(() =>
  import("@/components/integrations/IntegrationPendenciesPanel").then((m) => ({
    default: m.IntegrationPendenciesPanel,
  })),
);
const IntegrationSetupPanel = lazy(() =>
  import("@/components/integrations/IntegrationSetupPanel").then((m) => ({
    default: m.IntegrationSetupPanel,
  })),
);
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import type { EvolutionConfig, EvolutionInstance, MercadoPagoConfig, Workspace } from "../types";
import {
  isReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
  q,
} from "../utils/motionConfig";

const IntegrationsPage: React.FC = () => {
  const { workspace, refreshWorkspace, notify } = useApp();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [mpConfig, setMpConfig] = useState<MercadoPagoConfig | null>(null);
  const [evoConfig, setEvoConfig] = useState<EvolutionConfig | null>(null);

  // Mercado Pago form inputs (secrets stay blank unless updated)
  const [mpPublicKey, setMpPublicKey] = useState("");
  const [mpAccessToken, setMpAccessToken] = useState("");
  const [mpWebhookSecret, setMpWebhookSecret] = useState("");
  const [mpClearSecret, setMpClearSecret] = useState(false);
  const [mpEnv, setMpEnv] = useState<"sandbox" | "production">("production");
  const [mpPixEnabled, setMpPixEnabled] = useState(true);
  const [savingMp, setSavingMp] = useState(false);
  const [testingMp, setTestingMp] = useState(false);
  const [mpTestResult, setMpTestResult] = useState<{
    nickname: string;
    email: string;
    account_id: string;
    environment: string;
  } | null>(null);

  // Evolution API form
  const [evoBaseUrl, setEvoBaseUrl] = useState("");
  const [evoApiKey, setEvoApiKey] = useState("");
  const [evoSelectedInstance, setEvoSelectedInstance] = useState("");
  const [instances, setInstances] = useState<EvolutionInstance[]>([]);
  const [loadingInstances, setLoadingInstances] = useState(false);
  const [savingEvo, setSavingEvo] = useState(false);
  const [evoToken, setEvoToken] = useState("");
  const [evoFeedback, setEvoFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [evoControlPending, setEvoControlPending] = useState(false);
  const [evoQR, setEvoQR] = useState<string | null>(null);
  const evoDirty =
    evoBaseUrl.trim() !== evoConfig?.base_url ||
    evoSelectedInstance.trim() !== evoConfig?.selected_instance ||
    Boolean(evoApiKey || evoToken);
  const canControlEvo = Boolean(
    evoConfig?.base_url &&
    evoConfig.selected_instance &&
    (evoConfig.has_api_key || evoConfig.has_auth_token) &&
    !evoDirty &&
    !savingEvo &&
    !evoControlPending,
  );
  const handleControlEvo = async (action: "verify" | "status" | "qr" | "disconnect") => {
    if (
      action === "disconnect" &&
      !window.confirm("Desconectar esta instância do WhatsApp? Nenhuma mensagem será enviada.")
    )
      return;
    setEvoControlPending(true);
    setEvoFeedback(null);
    setEvoQR(null);
    try {
      const result = await api.controlEvolution(action);
      setEvoQR(result.qr_code);
      setEvoFeedback({
        text:
          result.state === "open"
            ? "Conexão confirmada pelo servidor."
            : result.state === "close"
              ? "Instância desconectada."
              : "Aguardando conexão da instância.",
        error: false,
      });
    } catch (err) {
      setEvoFeedback({
        text: err instanceof Error ? err.message : "Não foi possível verificar a conexão.",
        error: true,
      });
    } finally {
      try {
        setEvoConfig(await api.getEvolutionConfig());
      } catch {
        /* The operation error remains visible. */
      }
      setEvoControlPending(false);
    }
  };

  // Workspace profile & Auto reminders
  const [wsForm, setWsForm] = useState<Partial<Workspace>>({});
  const [savingWs, setSavingWs] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mp, evo] = await Promise.all([api.getMercadoPagoConfig(), api.getEvolutionConfig()]);
      setMpConfig(mp);
      setMpPublicKey(mp.public_key);
      setMpEnv(mp.environment);
      setMpPixEnabled(mp.pix_enabled);

      setEvoConfig(evo);
      setEvoBaseUrl(evo.base_url);
      setEvoSelectedInstance(evo.selected_instance);

      if (workspace) {
        setWsForm({
          name: workspace.name,
          document_cnpj: workspace.document_cnpj,
          phone: workspace.phone,
          email: workspace.email,
          address: workspace.address,
          pix_key_label: workspace.pix_key_label,
          logo_url: workspace.logo_url,
          auto_remind_days_before: workspace.auto_remind_days_before,
          auto_remind_on_due: workspace.auto_remind_on_due,
          auto_remind_days_after: workspace.auto_remind_days_after,
        });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar integrações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify, workspace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useLayoutEffect(() => {
    if (loading || !rootRef.current || isReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-int-anim]", {
        opacity: 0,
        y: 12,
        duration: q(MOTION_DURATION.routeEnter),
        stagger: q(MOTION_STAGGER.card),
        ease: MOTION_EASE.uiOut,
        clearProps: "transform,opacity",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [loading]);

  const copyUrl = (url: string, label: string) => {
    navigator.clipboard
      .writeText(url)
      .then(() => notify(`${label} copiada!`, "good"))
      .catch(() => notify("Não foi possível copiar.", "warn"));
  };

  const handleSaveMp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMp(true);
    try {
      await api.saveMercadoPagoConfig({
        public_key: mpPublicKey.trim(),
        ...(mpAccessToken.trim() ? { access_token: mpAccessToken.trim() } : {}),
        ...(mpWebhookSecret.trim() ? { webhook_secret: mpWebhookSecret.trim() } : {}),
        clear_webhook_secret: mpClearSecret,
        environment: mpEnv,
        pix_enabled: mpPixEnabled,
      });
      setMpAccessToken("");
      setMpWebhookSecret("");
      setMpClearSecret(false);
      const refreshed = await api.getMercadoPagoConfig();
      setMpConfig(refreshed);
      notify("Credenciais do Mercado Pago criptografadas e salvas.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar Mercado Pago.", "bad");
    } finally {
      setSavingMp(false);
    }
  };

  const handleTestMp = async () => {
    setTestingMp(true);
    try {
      const res = await api.testMercadoPagoConnection();
      setMpTestResult(res);
      notify(`Conectado à conta ${res.nickname} (${res.environment}).`, "good");
    } catch (err) {
      setMpTestResult(null);
      notify(err instanceof Error ? err.message : "Falha ao testar conexão Mercado Pago.", "bad");
    } finally {
      setTestingMp(false);
    }
  };

  const handleFetchInstances = async () => {
    setLoadingInstances(true);
    try {
      const list = await api.listEvolutionInstances(
        evoBaseUrl.trim() || undefined,
        evoApiKey.trim() || undefined,
      );
      setInstances(list);
      if (list.length === 0) {
        notify("Nenhuma instância encontrada neste servidor Evolution.", "warn");
      } else {
        notify(`${list.length} instância(s) carregada(s) em modo leitura.`, "good");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao listar instâncias Evolution.", "bad");
    } finally {
      setLoadingInstances(false);
    }
  };

  const handleSaveEvo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEvo(true);
    setEvoFeedback(null);
    setEvoQR(null);
    try {
      await api.saveEvolutionConfig({
        base_url: evoBaseUrl.trim(),
        selected_instance: evoSelectedInstance.trim(),
        revision: evoConfig?.revision,
        ...(evoToken.trim() ? { auth_token: evoToken.trim() } : {}),
        ...(evoApiKey.trim() ? { api_key: evoApiKey.trim() } : {}),
      });
      setEvoApiKey("");
      setEvoToken("");
      const refreshed = await api.getEvolutionConfig();
      setEvoConfig(refreshed);
      setEvoBaseUrl(refreshed.base_url);
      setEvoSelectedInstance(refreshed.selected_instance);
      setEvoFeedback({
        text: "Configuração gravada e recuperada para esta empresa. Verifique a conexão para obter o estado real.",
        error: false,
      });
      notify("Configuração Evolution API salva para esta empresa.", "good");
    } catch (err) {
      const text = err instanceof Error ? err.message : "Erro ao salvar Evolution API.";
      setEvoFeedback({ text, error: true });
      notify(text, "bad");
    } finally {
      setSavingEvo(false);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const uploaded = await api.uploadMedia(file, "logos");
      setWsForm((prev) => ({ ...prev, logo_url: uploaded.public_url }));
      await api.updateWorkspace({ logo_url: uploaded.public_url });
      await refreshWorkspace();
      notify("Logotipo enviado para o Storage e salvo!", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao enviar imagem.", "bad");
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWs(true);
    try {
      await api.updateWorkspace(wsForm);
      await refreshWorkspace();
      notify("Dados da empresa e régua automática atualizados.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar empresa.", "bad");
    } finally {
      setSavingWs(false);
    }
  };

  return (
    <div ref={rootRef} className="space-y-6">
      {/* Subtitle */}
      <div
        data-int-anim
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
      >
        <p className="text-sm" style={{ color: "var(--ink-3)" }}>
          Conecte sua conta Mercado Pago PIX, sua instância Evolution API e personalize a identidade
          do workspace.
        </p>
        <span className="text-xs font-semibold shrink-0" style={{ color: "var(--good)" }}>
          Criptografia AES-256-GCM ativa
        </span>
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="cf-card h-64 animate-pulse" />
          <div className="cf-card h-64 animate-pulse" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. MERCADO PAGO PIX */}
          <section data-int-anim className="cf-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: "var(--info-soft)", color: "var(--info)" }}
                >
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                    Mercado Pago — PIX Oficial
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                    Geração direta via POST /v1/payments com QR Code Base64, Copia e Cola e
                    confirmação via Webhook HMAC-SHA256.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={testingMp}
                onClick={() => void handleTestMp()}
                className="cf-btn-secondary px-4 py-2 text-xs inline-flex items-center gap-2 shrink-0"
              >
                <Wifi className="w-3.5 h-3.5" />
                {testingMp ? "Testando..." : "Testar Conexão"}
              </button>
            </div>

            {mpTestResult && (
              <div
                className="rounded-xl p-3.5 text-xs flex items-center gap-2.5"
                style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Conexão validada: <strong>{mpTestResult.nickname}</strong> ({mpTestResult.email})
                  · ID <span className="font-mono-num">{mpTestResult.account_id}</span>
                </span>
              </div>
            )}

            <form onSubmit={handleSaveMp} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Public Key
                  </label>
                  <input
                    type="text"
                    value={mpPublicKey}
                    onChange={(e) => setMpPublicKey(e.target.value)}
                    placeholder="APP_USR-..."
                    className="cf-input w-full px-3.5 py-2.5 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Access Token{" "}
                    {mpConfig?.has_access_token ? `(${mpConfig.access_token_masked})` : "*"}
                  </label>
                  <input
                    type="password"
                    value={mpAccessToken}
                    onChange={(e) => setMpAccessToken(e.target.value)}
                    placeholder={
                      mpConfig?.has_access_token
                        ? "Deixe em branco para manter o atual"
                        : "APP_USR-..."
                    }
                    className="cf-input w-full px-3.5 py-2.5 text-xs font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Assinatura Secreta do Webhook{" "}
                    {mpConfig?.has_webhook_secret ? `(${mpConfig.webhook_secret_masked})` : ""}
                  </label>
                  <input
                    type="password"
                    value={mpWebhookSecret}
                    onChange={(e) => setMpWebhookSecret(e.target.value)}
                    placeholder="Opcional — validação HMAC"
                    className="cf-input w-full px-3.5 py-2.5 text-xs font-mono-num"
                  />
                  {mpConfig?.has_webhook_secret && (
                    <label
                      className="inline-flex items-center gap-1.5 text-[11px] mt-1.5 cursor-pointer"
                      style={{ color: "var(--ink-3)" }}
                    >
                      <input
                        type="checkbox"
                        checked={mpClearSecret}
                        onChange={(e) => setMpClearSecret(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      Limpar assinatura secreta salva
                    </label>
                  )}
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Ambiente
                  </label>
                  <select
                    value={mpEnv}
                    onChange={(e) => setMpEnv(e.target.value as "sandbox" | "production")}
                    className="cf-input w-full px-3 py-2.5 text-xs"
                  >
                    <option value="production">Produção (dinheiro real)</option>
                    <option value="sandbox">Sandbox (testes)</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <label className="cf-card-subtle w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold cursor-pointer">
                    <span>Habilitar PIX</span>
                    <input
                      type="checkbox"
                      checked={mpPixEnabled}
                      onChange={(e) => setMpPixEnabled(e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent)]"
                    />
                  </label>
                </div>
              </div>

              {mpConfig?.webhook_url && (
                <div className="cf-card-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold" style={{ color: "var(--ink-3)" }}>
                      URL do Webhook Mercado Pago (cole no painel Suas Integrações &gt; Webhooks)
                    </p>
                    <p
                      className="font-mono-num text-xs truncate mt-0.5"
                      style={{ color: "var(--ink)" }}
                    >
                      {mpConfig.webhook_url}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyUrl(mpConfig.webhook_url, "URL Webhook Mercado Pago")}
                    className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </button>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingMp}
                  className="cf-btn-primary px-5 py-2.5 text-sm"
                >
                  {savingMp ? "Salvando..." : "Salvar Mercado Pago"}
                </button>
              </div>
            </form>
          </section>

          {/* 2. EVOLUTION API */}
          <section data-int-anim className="cf-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}
                >
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                    Evolution API 2.x — WhatsApp
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                    Conecta-se somente em modo leitura às instâncias existentes (fetchInstances),
                    sem criar ou remover instâncias remotas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loadingInstances}
                onClick={() => void handleFetchInstances()}
                className="cf-btn-secondary px-4 py-2 text-xs inline-flex items-center gap-2 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingInstances ? "animate-spin" : ""}`} />
                {loadingInstances ? "Consultando..." : "Listar Instâncias"}
              </button>
            </div>

            {evoConfig?.partner_managed ? (
              <PartnerManagedWhatsApp
                config={evoConfig}
                onRefresh={async () => {
                  try {
                    setEvoConfig(await api.getEvolutionConfig());
                  } catch {
                    /* mantém o estado atual em caso de falha de rede */
                  }
                }}
              />
            ) : (
            <>
            <div className="cf-card-subtle p-4 text-sm space-y-2">
              <p>
                <strong>Ambiente da empresa: {workspace?.name}</strong> · Esta é a configuração
                utilizada pelo envio de mensagens.
              </p>
              {evoConfig?.global_config_available &&
                !(evoConfig.has_api_key || evoConfig.has_auth_token) && (
                  <p role="status">
                    Há uma configuração no ambiente global, mas esta empresa ainda não está
                    configurada. Em Administração → Integrações, selecione esta empresa ou preencha
                    os campos abaixo. Credenciais globais não são herdadas.
                  </p>
                )}
              <p>
                Estado:{" "}
                {evoConfig?.connection_status === "open"
                  ? "Conectada"
                  : evoConfig?.connection_status === "close"
                    ? "Desconectada"
                    : evoConfig?.connection_status === "error"
                      ? "Erro de conexão"
                      : "Aguardando configuração ou verificação"}
              </p>
              {evoConfig?.last_checked_at && (
                <p>
                  Última verificação: {new Date(evoConfig.last_checked_at).toLocaleString("pt-BR")}
                </p>
              )}
              {evoConfig?.last_error && <p role="alert">{evoConfig.last_error}</p>}
            </div>
            <form noValidate onSubmit={handleSaveEvo} className="space-y-4" aria-busy={savingEvo}>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    URL Base da Evolution API (HTTPS)
                  </label>
                  <input
                    aria-label="URL Base da Evolution API (HTTPS)"
                    type="url"
                    disabled={savingEvo || evoControlPending}
                    value={evoBaseUrl}
                    onChange={(e) => setEvoBaseUrl(e.target.value)}
                    placeholder="https://evolution.suaempresa.com.br"
                    className="cf-input w-full px-3.5 py-2.5 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Global API Key {evoConfig?.has_api_key ? `(${evoConfig.api_key_masked})` : ""}
                  </label>
                  <input
                    aria-label="Global API Key"
                    type="password"
                    autoComplete="new-password"
                    disabled={savingEvo || evoControlPending}
                    value={evoApiKey}
                    onChange={(e) => setEvoApiKey(e.target.value)}
                    placeholder={
                      evoConfig?.has_api_key ? "Deixe em branco para manter" : "Sua chave Evolution"
                    }
                    className="cf-input w-full px-3.5 py-2.5 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Instância Selecionada
                  </label>
                  <input
                    aria-label="Instância Selecionada"
                    type="text"
                    disabled={savingEvo || evoControlPending}
                    value={evoSelectedInstance}
                    onChange={(e) => setEvoSelectedInstance(e.target.value)}
                    placeholder="Ex.: financeiro-principal"
                    className="cf-input w-full px-3.5 py-2.5 text-xs font-mono-num"
                  />
                </div>
              </div>

              <label className="block text-xs space-y-2">
                <span>Token de autenticação da instância</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={4096}
                  value={evoToken}
                  onChange={(e) => setEvoToken(e.target.value)}
                  disabled={savingEvo || evoControlPending}
                  className="cf-input w-full px-3.5 py-2.5"
                />
                <span>
                  {evoConfig?.has_auth_token
                    ? "Token salvo. Deixe vazio para manter."
                    : "Informe token da instância ou API Key."}
                </span>
              </label>
              {instances.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                    Clique em uma instância conectada para selecioná-la:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {instances.map((inst) => {
                      const active = evoSelectedInstance === inst.instanceName;
                      const online = inst.status === "open" || inst.status === "connected";
                      return (
                        <button
                          key={inst.instanceName}
                          type="button"
                          onClick={() => setEvoSelectedInstance(inst.instanceName)}
                          className="text-left p-3.5 rounded-xl border transition-colors"
                          style={{
                            backgroundColor: active ? "var(--accent-soft)" : "var(--card-2)",
                            borderColor: active ? "var(--accent)" : "var(--line)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="font-mono-num text-xs font-bold truncate"
                              style={{ color: "var(--ink)" }}
                            >
                              {inst.instanceName}
                            </span>
                            <span
                              className="text-[11px] font-semibold"
                              style={{ color: online ? "var(--good)" : "var(--warn)" }}
                            >
                              {online ? "Conectada" : inst.status}
                            </span>
                          </div>
                          {inst.profileName && (
                            <p className="text-xs mt-1 truncate" style={{ color: "var(--ink-3)" }}>
                              {inst.profileName}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {evoConfig?.webhook_url && (
                <div className="cf-card-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold" style={{ color: "var(--ink-3)" }}>
                      Webhook Evolution · referência pública (autenticação configurada no servidor)
                    </p>
                    <p
                      className="font-mono-num text-xs truncate mt-0.5"
                      style={{ color: "var(--ink)" }}
                    >
                      {evoConfig.webhook_url}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        !window.confirm(
                          "Configurar no servidor Evolution o webhook desta empresa? Publique o aplicativo antes de receber eventos.",
                        )
                      )
                        return;
                      void api
                        .configureEvolutionWebhook()
                        .then(() =>
                          notify(
                            "Webhook configurado no servidor. A recepção depende do aplicativo publicado.",
                            "good",
                          ),
                        )
                        .catch((err) =>
                          notify(
                            err instanceof Error
                              ? err.message
                              : "Não foi possível configurar o webhook.",
                            "bad",
                          ),
                        );
                    }}
                    className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    Configurar webhook no servidor
                  </button>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingEvo || evoControlPending}
                  className="cf-btn-primary px-5 py-2.5 text-sm"
                >
                  {savingEvo ? "Salvando..." : "Salvar Evolution API"}
                </button>
              </div>
            </form>
            <div className="flex flex-wrap gap-2">
              {(["verify", "status", "qr", "disconnect"] as const).map((action, i) => (
                <button
                  key={action}
                  type="button"
                  disabled={!canControlEvo}
                  onClick={() => void handleControlEvo(action)}
                  className="cf-btn-secondary px-4 py-2 text-sm"
                >
                  {["Verificar conexão", "Consultar estado", "Obter QR Code", "Desconectar"][i]}
                </button>
              ))}
            </div>
            {evoControlPending && <p role="status">Verificando no servidor Evolution...</p>}
            {evoDirty && (
              <p className="text-xs">Salve as alterações antes de consultar a instância.</p>
            )}
            {evoFeedback && (
              <p
                role={evoFeedback.error ? "alert" : "status"}
                className="cf-card-subtle p-3 text-sm"
              >
                {evoFeedback.text}
              </p>
            )}
            {evoQR && <EvolutionPairingQR code={evoQR} />}
            </>
            )}
          </section>

          {/* 3. WORKSPACE & LOGO STORAGE */}
          <section data-int-anim className="cf-card p-5 sm:p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                  Empresa & Régua de Cobrança Automática
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                  Personalize o logotipo no Storage seguro (cf-media) e os dias de lembrete antes e
                  depois do vencimento.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveWorkspace} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div
                  className="w-16 h-16 rounded-2xl border flex items-center justify-center overflow-hidden shrink-0"
                  style={{ borderColor: "var(--line-2)", backgroundColor: "var(--card-2)" }}
                >
                  {wsForm.logo_url ? (
                    <img
                      src={wsForm.logo_url}
                      alt="Logo da empresa"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ShieldCheck className="w-7 h-7" style={{ color: "var(--accent)" }} />
                  )}
                </div>
                <div>
                  <label className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-2 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingLogo ? "Enviando..." : "Enviar logotipo (PNG/JPG/WEBP)"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleUploadLogo}
                      disabled={uploadingLogo}
                    />
                  </label>
                  <p className="text-[11px] mt-1" style={{ color: "var(--ink-3)" }}>
                    Armazenado no bucket Supabase Storage{" "}
                    <span className="font-mono-num">cf-media</span>.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Nome da empresa
                  </label>
                  <input
                    type="text"
                    value={wsForm.name ?? ""}
                    onChange={(e) => setWsForm({ ...wsForm, name: e.target.value })}
                    className="cf-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    CNPJ
                  </label>
                  <input
                    type="text"
                    value={wsForm.document_cnpj ?? ""}
                    onChange={(e) => setWsForm({ ...wsForm, document_cnpj: e.target.value })}
                    placeholder="00.000.000/0001-00"
                    className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Rótulo da Chave PIX
                  </label>
                  <input
                    type="text"
                    value={wsForm.pix_key_label ?? ""}
                    onChange={(e) => setWsForm({ ...wsForm, pix_key_label: e.target.value })}
                    placeholder="financeiro@empresa.com.br"
                    className="cf-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Lembrar quantos dias antes
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={wsForm.auto_remind_days_before ?? 2}
                    onChange={(e) =>
                      setWsForm({ ...wsForm, auto_remind_days_before: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Cobrar após atraso (dias)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={wsForm.auto_remind_days_after ?? 3}
                    onChange={(e) =>
                      setWsForm({ ...wsForm, auto_remind_days_after: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>
                <div className="flex items-end">
                  <label className="cf-card-subtle w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold cursor-pointer">
                    <span>Avisar no dia do vencimento</span>
                    <input
                      type="checkbox"
                      checked={wsForm.auto_remind_on_due !== false}
                      onChange={(e) =>
                        setWsForm({ ...wsForm, auto_remind_on_due: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--accent)]"
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingWs}
                  className="cf-btn-primary px-5 py-2.5 text-sm"
                >
                  {savingWs ? "Salvando..." : "Salvar Empresa"}
                </button>
              </div>
            </form>
          </section>

          {/* Etapa 61 — Painel de pendências: status real, o que falta, quem resolve e tokens OAuth. */}
          <LazyBoundary label="Carregando pendências de integração...">
            <IntegrationPendenciesPanel />
          </LazyBoundary>

          {/* Etapa 61 — WhatsApp Cloud templates, certificado A1, fallback de IA e entregabilidade de e-mail. */}
          <LazyBoundary label="Carregando configuração de integrações...">
            <IntegrationSetupPanel />
          </LazyBoundary>

          {/* Etapa 59 — Central de Credenciais: configuração, teste real e histórico por integração. */}
          <LazyBoundary label="Carregando central de credenciais...">
            <CredentialsCenterPanel />
          </LazyBoundary>

          {/* Etapa 59 — Homologação técnica dos meios de pagamento (matriz recurso × provedor). */}
          <LazyBoundary label="Carregando homologação de pagamentos...">
            <PaymentHomologationPanel />
          </LazyBoundary>

          {/* Fase 58 — Painel consolidado de status e homologação das integrações. */}
          <LazyBoundary label="Carregando status das integrações...">
            <IntegrationStatusPanel />
          </LazyBoundary>

          {/* Fase 56 — Central de Integrações: n8n, Make, Zapier, CRM, Slack, Telegram, Calendar, Sheets. */}
          <LazyBoundary label="Carregando central de integrações...">
            <IntegrationsHubPanel />
          </LazyBoundary>

          {/* Fase 55 — Open Finance (Pluggy, Belvo, Quanto) e conectores ERP. */}
          <LazyBoundary label="Carregando Open Finance e ERP...">
            <OpenFinanceErpPanel />
          </LazyBoundary>
        </div>
      )}
    </div>
  );
};

export const Route = createFileRoute("/integracoes")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Integrações | Connect Finance 2.0" },
      {
        name: "description",
        content: "Integrações e gestão financeira da sua empresa no Connect Finance 2.0.",
      },
      { property: "og:title", content: "Integrações | Connect Finance 2.0" },
      { property: "og:description", content: "Integrações e gestão financeira da sua empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IntegrationsPage,
});
