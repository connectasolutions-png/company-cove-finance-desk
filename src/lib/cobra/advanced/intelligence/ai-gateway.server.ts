/**
 * Etapa 41 — Serviço central de autorização e consumo de Inteligência Artificial.
 * TODA chamada a provedor externo (OpenAI, Gemini, Anthropic) passa por aqui.
 * Controla: empresa, plano/recurso, provedor, limite mensal (global e por funcionalidade),
 * consentimento, cache por empresa, timeout, concorrência, custo estimado e registro de uso.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeErrorText } from "../health-utils";
import {
  AI_CONSENT_VERSION,
  loadProviderSettings,
  logUsageForWorkspace,
  monthlyUsageCountForWorkspace,
  resolveApiKeyForWorkspace,
  type AiProviderConfig,
  type AiProviderName,
} from "./provider.server";

export type AiFeature = "assistant" | "narrative" | "whatsapp_agent" | "provider_test" | string;

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface CentralAiRequest {
  workspaceId: string;
  userId?: string | null;
  feature: AiFeature;
  /** Recurso da matriz de planos exigido (padrão: int_ai). */
  featureKey?: string;
  systemPrompt: string;
  userContent: string;
  history?: AiMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** Quando informado, ativa cache por empresa (TTL = cache_ttl_minutes da configuração). */
  cacheKey?: string;
  dataSentSummary?: Record<string, unknown>;
  /** Permite executar mesmo com o uso generativo desligado (usado apenas no teste de conexão). */
  bypassFeatureFlag?: boolean;
}

export type AiBlockCode =
  | "ok"
  | "feature_disabled"
  | "provider_disabled"
  | "no_key"
  | "no_consent"
  | "feature_flag_off"
  | "limit_reached"
  | "feature_limit_reached"
  | "busy";

export interface AiAuthorization {
  allowed: boolean;
  code: AiBlockCode;
  reason: string;
  config: AiProviderConfig;
  provider: AiProviderName;
  model: string;
  apiKey: string;
  lockKey: string;
}

export interface CentralAiResult {
  ok: boolean;
  cached: boolean;
  text: string;
  provider: string;
  model: string;
  reason: string;
  code: AiBlockCode | "provider_error";
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostCents: number;
  latencyMs: number;
  dataSent: Record<string, unknown>;
}

const LOCK_TTL_MS = 45_000;
const DEFAULT_TIMEOUT_MS = 20_000;

function featureFlagEnabled(config: AiProviderConfig, feature: AiFeature): boolean {
  if (feature === "whatsapp_agent") return config.whatsapp_agent_enabled;
  if (feature === "provider_test") return true;
  return config.generative_assistant_enabled;
}

function featureFlagLabel(feature: AiFeature): string {
  if (feature === "whatsapp_agent") return "Agente de WhatsApp com IA";
  if (feature === "provider_test") return "Teste de conexão";
  if (feature === "narrative") return "Relatórios inteligentes";
  return "Assistente financeiro generativo";
}

export function estimateCostCents(
  config: Pick<AiProviderConfig, "input_cost_per_1m_cents" | "output_cost_per_1m_cents">,
  promptTokens: number,
  completionTokens: number,
): number {
  const input = (Math.max(0, promptTokens) / 1_000_000) * config.input_cost_per_1m_cents;
  const output = (Math.max(0, completionTokens) / 1_000_000) * config.output_cost_per_1m_cents;
  return Math.round((input + output) * 10000) / 10000;
}

async function acquireLock(
  admin: SupabaseClient,
  workspaceId: string,
  lockKey: string,
): Promise<boolean> {
  const now = Date.now();
  try {
    // Limpa travas expiradas desta chave antes de tentar adquirir.
    await admin
      .from("cf_ai_request_locks")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("lock_key", lockKey)
      .lt("expires_at", new Date(now).toISOString());
    const { error } = await admin.from("cf_ai_request_locks").insert({
      workspace_id: workspaceId,
      lock_key: lockKey,
      expires_at: new Date(now + LOCK_TTL_MS).toISOString(),
    });
    if (error) return false;
    return true;
  } catch {
    // Sem tabela de trava (migração pendente): não bloqueia a operação.
    return true;
  }
}

async function releaseLock(
  admin: SupabaseClient,
  workspaceId: string,
  lockKey: string,
): Promise<void> {
  try {
    await admin
      .from("cf_ai_request_locks")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("lock_key", lockKey);
  } catch {
    // best-effort
  }
}

/** Autoriza uma chamada de IA considerando plano, consentimento, limites e concorrência. */
export async function authorizeAiCall(
  admin: SupabaseClient,
  input: {
    workspaceId: string;
    userId?: string | null;
    feature: AiFeature;
    featureKey?: string;
    bypassFeatureFlag?: boolean;
  },
): Promise<AiAuthorization> {
  const config = await loadProviderSettings(admin, input.workspaceId);
  const base: Omit<AiAuthorization, "allowed" | "code" | "reason"> = {
    config,
    provider: config.provider,
    model: config.model,
    apiKey: "",
    lockKey: `${input.feature}:${input.workspaceId}`,
  };
  const deny = (code: AiBlockCode, reason: string): AiAuthorization => ({
    ...base,
    allowed: false,
    code,
    reason,
  });

  // 1. Recurso do plano / overrides / permissões individuais (matriz central).
  try {
    const { loadWorkspaceFeatureContext } = await import("../../feature-access.server");
    const featureCtx = await loadWorkspaceFeatureContext(
      admin,
      input.workspaceId,
      input.userId ?? undefined,
    );
    const key = input.featureKey ?? "int_ai";
    const feature = featureCtx.features[key];
    if (feature && !feature.enabled) {
      return deny("feature_disabled", `Recurso de IA indisponível: ${feature.reason}`);
    }
  } catch {
    // Degradação segura: se a matriz não puder ser carregada, segue para as demais validações.
  }

  // 2. Provedor ativo, chave configurada e consentimento registrado.
  //    O teste de conexão envia apenas uma frase fixa (sem dados da empresa), por isso
  //    pode ser executado antes de ativar a IA ou registrar o consentimento.
  const isProbe = input.feature === "provider_test";
  if (!config.has_key) {
    return deny("no_key", "Chave do provedor de IA não configurada.");
  }
  if (!isProbe) {
    if (!config.enabled) {
      return deny("provider_disabled", "IA desativada pelo administrador da empresa.");
    }
    if (!config.consent_granted) {
      return deny(
        "no_consent",
        "Consentimento de envio de dados ao provedor não registrado. Ative o consentimento nas configurações de IA.",
      );
    }
    if (!input.bypassFeatureFlag && !featureFlagEnabled(config, input.feature)) {
      return deny(
        "feature_flag_off",
        `${featureFlagLabel(input.feature)} está desativado nas configurações de IA.`,
      );
    }
  }

  // 3. Limite mensal global e limite por funcionalidade.
  const used = await monthlyUsageCountForWorkspace(admin, input.workspaceId);
  if (config.monthly_request_limit > 0 && used >= config.monthly_request_limit) {
    return deny(
      "limit_reached",
      `Limite mensal de ${config.monthly_request_limit} requisições de IA atingido.`,
    );
  }
  // Etapa 61 — limite de consumo financeiro mensal (centavos) configurável por empresa.
  try {
    const { data: costRow } = await admin
      .from("cf_ai_provider_config")
      .select("monthly_limit_cents")
      .eq("workspace_id", input.workspaceId)
      .maybeSingle();
    const limitCents = Math.round(Number((costRow as Record<string, unknown> | null)?.["monthly_limit_cents"] ?? 0));
    if (limitCents > 0) {
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);
      const { data: usageRows } = await admin
        .from("cf_ai_usage_logs")
        .select("estimated_cost_cents")
        .eq("workspace_id", input.workspaceId)
        .gte("created_at", monthStart.toISOString())
        .limit(5000);
      const spent = ((usageRows ?? []) as Array<Record<string, unknown>>).reduce(
        (sum, r) => sum + Number(r["estimated_cost_cents"] ?? 0),
        0,
      );
      if (spent >= limitCents) {
        return deny(
          "limit_reached",
          `Limite mensal de consumo de IA atingido (${(spent / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} de ${(limitCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}).`,
        );
      }
    }
  } catch {
    // Se o limite financeiro não puder ser verificado, mantém apenas o limite por requisições.
  }
  const featureLimit = config.feature_limits[input.feature];
  if (typeof featureLimit === "number" && featureLimit > 0) {
    const usedFeature = await monthlyUsageCountForWorkspace(admin, input.workspaceId, input.feature);
    if (usedFeature >= featureLimit) {
      return deny(
        "feature_limit_reached",
        `Limite mensal de ${featureLimit} requisições para ${featureFlagLabel(input.feature)} atingido.`,
      );
    }
  }

  // 4. Chave decifrada no servidor (nunca sai do backend).
  const apiKey = await resolveApiKeyForWorkspace(admin, input.workspaceId);
  if (!apiKey) {
    return deny("no_key", "Não foi possível ler a chave do provedor configurada.");
  }

  // 5. Proteção contra requisições simultâneas da mesma empresa/funcionalidade.
  const lockKey = `${input.feature}:${input.workspaceId}`;
  const locked = await acquireLock(admin, input.workspaceId, lockKey);
  if (!locked) {
    return {
      ...base,
      lockKey,
      allowed: false,
      code: "busy",
      reason: "Já existe uma solicitação de IA em andamento para esta funcionalidade. Aguarde a conclusão.",
    };
  }

  return { ...base, apiKey, lockKey, allowed: true, code: "ok", reason: "Autorizado." };
}

interface ProviderCallResult {
  text: string;
  promptTokens: number;
  completionTokens: number;
}

async function callProvider(params: {
  provider: AiProviderName;
  model: string;
  apiKey: string;
  systemPrompt: string;
  messages: AiMessage[];
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
}): Promise<ProviderCallResult> {
  const signal = AbortSignal.timeout(params.timeoutMs);
  if (params.provider === "openai") {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${params.apiKey}` },
      body: JSON.stringify({
        model: params.model,
        temperature: params.temperature,
        max_tokens: params.maxTokens,
        messages: [{ role: "system", content: params.systemPrompt }, ...params.messages],
      }),
      signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) throw new Error("Resposta vazia do provedor.");
    return {
      text,
      promptTokens: json.usage?.prompt_tokens ?? 0,
      completionTokens: json.usage?.completion_tokens ?? 0,
    };
  }
  if (params.provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemPrompt }] },
        contents: params.messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        generationConfig: { temperature: params.temperature, maxOutputTokens: params.maxTokens },
      }),
      signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text =
      json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
    if (!text) throw new Error("Resposta vazia do provedor.");
    return {
      text,
      promptTokens: json.usageMetadata?.promptTokenCount ?? 0,
      completionTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
    };
  }
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: params.maxTokens,
      temperature: params.temperature,
      system: params.systemPrompt,
      messages: params.messages,
    }),
    signal,
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const json = (await resp.json()) as {
    content?: Array<{ text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const text = json.content?.map((c) => c.text ?? "").join("").trim() ?? "";
  if (!text) throw new Error("Resposta vazia do provedor.");
  return {
    text,
    promptTokens: json.usage?.input_tokens ?? 0,
    completionTokens: json.usage?.output_tokens ?? 0,
  };
}

async function readAiCache(
  admin: SupabaseClient,
  workspaceId: string,
  key: string,
): Promise<{ text: string; model: string; provider: string } | null> {
  try {
    const { data } = await admin
      .from("cf_intel_cache")
      .select("payload, expires_at")
      .eq("workspace_id", workspaceId)
      .eq("cache_key", key)
      .maybeSingle();
    if (!data) return null;
    const expires = new Date(String((data as Record<string, unknown>)["expires_at"] ?? "")).getTime();
    if (!Number.isFinite(expires) || expires <= Date.now()) return null;
    const payload = ((data as Record<string, unknown>)["payload"] ?? {}) as Record<string, unknown>;
    const text = String(payload["text"] ?? "");
    if (!text) return null;
    return {
      text,
      model: String(payload["model"] ?? "deterministic"),
      provider: String(payload["provider"] ?? "cache"),
    };
  } catch {
    return null;
  }
}

async function writeAiCache(
  admin: SupabaseClient,
  workspaceId: string,
  key: string,
  payload: Record<string, unknown>,
  ttlMinutes: number,
): Promise<void> {
  if (ttlMinutes <= 0) return;
  try {
    await admin.from("cf_intel_cache").upsert(
      {
        workspace_id: workspaceId,
        cache_key: key,
        payload,
        expires_at: new Date(Date.now() + ttlMinutes * 60000).toISOString(),
      },
      { onConflict: "workspace_id,cache_key" },
    );
  } catch {
    // Cache é best-effort.
  }
}

function blockedResult(auth: AiAuthorization, dataSent: Record<string, unknown>): CentralAiResult {
  return {
    ok: false,
    cached: false,
    text: "",
    provider: "deterministic",
    model: "deterministic",
    reason: auth.reason,
    code: auth.code,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostCents: 0,
    latencyMs: 0,
    dataSent,
  };
}

/**
 * Executa uma chamada de IA com autorização, cache, timeout, registro de consumo e fallback.
 * Nunca lança exceção: em qualquer falha retorna ok=false com motivo claro.
 */
export async function runCentralAiCall(
  admin: SupabaseClient,
  req: CentralAiRequest,
): Promise<CentralAiResult> {
  const dataSent = req.dataSentSummary ?? {};
  const auth = await authorizeAiCall(admin, {
    workspaceId: req.workspaceId,
    userId: req.userId,
    feature: req.feature,
    featureKey: req.featureKey,
    bypassFeatureFlag: req.bypassFeatureFlag,
  });

  if (!auth.allowed) {
    if (auth.code !== "busy") {
      await logUsageForWorkspace(admin, req.workspaceId, req.userId ?? null, {
        feature: req.feature,
        provider: auth.config.provider,
        model: auth.config.model,
        status: auth.code === "provider_disabled" || auth.code === "feature_flag_off" ? "disabled" : "blocked",
        error_message: auth.reason,
        consent_version: auth.config.consent_version,
        data_sent_summary: dataSent,
      });
    }
    return blockedResult(auth, dataSent);
  }

  const config = auth.config;
  const cacheKey = req.cacheKey ? `ai:${req.feature}:${req.cacheKey}` : "";
  try {
    if (cacheKey && config.cache_ttl_minutes > 0) {
      const cached = await readAiCache(admin, req.workspaceId, cacheKey);
      if (cached) {
        await logUsageForWorkspace(admin, req.workspaceId, req.userId ?? null, {
          feature: req.feature,
          provider: cached.provider,
          model: cached.model,
          status: "cached",
          cache_key: req.cacheKey ?? "",
          consent_version: config.consent_version,
          data_sent_summary: dataSent,
        });
        return {
          ok: true,
          cached: true,
          text: cached.text,
          provider: cached.provider,
          model: cached.model,
          reason: "Resposta obtida do cache da empresa (sem nova chamada ao provedor).",
          code: "ok",
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCostCents: 0,
          latencyMs: 0,
          dataSent,
        };
      }
    }

    const started = Date.now();
    const messages: AiMessage[] = [
      ...(req.history ?? []).slice(-10),
      { role: "user", content: req.userContent },
    ];
    try {
      const res = await callProvider({
        provider: auth.provider,
        model: auth.model,
        apiKey: auth.apiKey,
        systemPrompt: req.systemPrompt,
        messages,
        temperature: Number.isFinite(req.temperature) ? Number(req.temperature) : 0.2,
        maxTokens: Math.max(64, Math.min(2000, Math.round(req.maxTokens ?? 400))),
        timeoutMs: Math.max(3000, Math.min(60000, Math.round(req.timeoutMs ?? DEFAULT_TIMEOUT_MS))),
      });
      const latency = Date.now() - started;
      const totalTokens = res.promptTokens + res.completionTokens;
      const cost = estimateCostCents(config, res.promptTokens, res.completionTokens);
      // Etapa 61 — registra disponibilidade do provedor principal (best-effort).
      const { recordProviderHealth } = await import("./ai-fallback.server");
      await recordProviderHealth({
        admin,
        workspaceId: req.workspaceId,
        provider: auth.provider,
        model: auth.model,
        ok: true,
        latencyMs: latency,
        message: "Chamada concluída com sucesso.",
      });
      await logUsageForWorkspace(admin, req.workspaceId, req.userId ?? null, {
        feature: req.feature,
        provider: auth.provider,
        model: auth.model,
        status: "ok",
        prompt_tokens: res.promptTokens,
        completion_tokens: res.completionTokens,
        total_tokens: totalTokens,
        estimated_cost_cents: cost,
        latency_ms: latency,
        cache_key: req.cacheKey ?? "",
        consent_version: config.consent_version,
        data_sent_summary: dataSent,
      });
      if (cacheKey && config.cache_ttl_minutes > 0) {
        await writeAiCache(
          admin,
          req.workspaceId,
          cacheKey,
          { text: res.text, model: auth.model, provider: auth.provider },
          config.cache_ttl_minutes,
        );
      }
      return {
        ok: true,
        cached: false,
        text: res.text,
        provider: auth.provider,
        model: auth.model,
        reason: "Resposta gerada pelo provedor de IA.",
        code: "ok",
        promptTokens: res.promptTokens,
        completionTokens: res.completionTokens,
        totalTokens,
        estimatedCostCents: cost,
        latencyMs: latency,
        dataSent,
      };
    } catch (err) {
      const latency = Date.now() - started;
      const message = sanitizeErrorText(err instanceof Error ? err.message : "Falha na chamada ao provedor.");
      await logUsageForWorkspace(admin, req.workspaceId, req.userId ?? null, {
        feature: req.feature,
        provider: auth.provider,
        model: auth.model,
        status: "error",
        latency_ms: latency,
        error_message: message,
        consent_version: config.consent_version,
        data_sent_summary: dataSent,
      });
      // Etapa 61 — monitoramento de disponibilidade do provedor principal.
      const { recordProviderHealth, loadFallbackConfig, resolveFallbackKey } = await import("./ai-fallback.server");
      await recordProviderHealth({
        admin,
        workspaceId: req.workspaceId,
        provider: auth.provider,
        model: auth.model,
        ok: false,
        latencyMs: latency,
        message,
      });
      // Etapa 61 — fallback automático para o provedor alternativo, quando configurado.
      const fb = await loadFallbackConfig(admin, req.workspaceId);
      if (fb.fallback_enabled && fb.fallback_provider && fb.fallback_model) {
        const fbKey = await resolveFallbackKey(admin, req.workspaceId);
        if (fbKey) {
          const fbStarted = Date.now();
          try {
            const fbRes = await callProvider({
              provider: fb.fallback_provider as AiProviderName,
              model: fb.fallback_model,
              apiKey: fbKey,
              systemPrompt: req.systemPrompt,
              messages,
              temperature: Number.isFinite(req.temperature) ? Number(req.temperature) : 0.2,
              maxTokens: Math.max(64, Math.min(2000, Math.round(req.maxTokens ?? 400))),
              timeoutMs: Math.max(3000, Math.min(60000, Math.round(req.timeoutMs ?? DEFAULT_TIMEOUT_MS))),
            });
            const fbLatency = Date.now() - fbStarted;
            const fbTotal = fbRes.promptTokens + fbRes.completionTokens;
            await logUsageForWorkspace(admin, req.workspaceId, req.userId ?? null, {
              feature: req.feature,
              provider: fb.fallback_provider,
              model: fb.fallback_model,
              status: "ok",
              prompt_tokens: fbRes.promptTokens,
              completion_tokens: fbRes.completionTokens,
              total_tokens: fbTotal,
              estimated_cost_cents: 0,
              latency_ms: fbLatency,
              cache_key: req.cacheKey ?? "",
              consent_version: config.consent_version,
              data_sent_summary: dataSent,
            });
            await recordProviderHealth({
              admin,
              workspaceId: req.workspaceId,
              provider: fb.fallback_provider,
              model: fb.fallback_model,
              ok: true,
              latencyMs: fbLatency,
              message: "Resposta obtida pelo provedor alternativo (fallback).",
            });
            return {
              ok: true,
              cached: false,
              text: fbRes.text,
              provider: fb.fallback_provider,
              model: fb.fallback_model,
              reason: `Provedor principal indisponível (${message}). Resposta obtida pelo provedor alternativo.`,
              code: "ok",
              promptTokens: fbRes.promptTokens,
              completionTokens: fbRes.completionTokens,
              totalTokens: fbTotal,
              estimatedCostCents: 0,
              latencyMs: fbLatency,
              dataSent,
            };
          } catch (fbErr) {
            const fbMessage = sanitizeErrorText(fbErr instanceof Error ? fbErr.message : "Falha no provedor alternativo.");
            await recordProviderHealth({
              admin,
              workspaceId: req.workspaceId,
              provider: fb.fallback_provider,
              model: fb.fallback_model,
              ok: false,
              latencyMs: Date.now() - fbStarted,
              message: fbMessage,
            });
          }
        }
      }
      return {
        ok: false,
        cached: false,
        text: "",
        provider: "deterministic",
        model: "deterministic",
        reason: `Falha na chamada ao provedor de IA: ${message}`,
        code: "provider_error",
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostCents: 0,
        latencyMs: latency,
        dataSent,
      };
    }
  } finally {
    await releaseLock(admin, req.workspaceId, auth.lockKey);
  }
}

/** Resumo de consentimento exibido ao administrador da empresa. */
export function consentSummary(config: AiProviderConfig): {
  version: string;
  granted: boolean;
  granted_at: string | null;
  provider: string;
  data_sent: string[];
  data_not_sent: string[];
} {
  return {
    version: AI_CONSENT_VERSION,
    granted: config.consent_granted,
    granted_at: config.consent_granted_at,
    provider: config.provider,
    data_sent: [
      "Pergunta digitada pelo gestor ou mensagem recebida no WhatsApp",
      "Números agregados (totais, contagens e período) calculados pela própria empresa",
      "Para o agente de WhatsApp: nome do contato, cobranças em aberto e base de conhecimento da empresa",
    ],
    data_not_sent: [
      "CPF, CNPJ, e-mail, endereço ou documentos",
      "Chaves de API e credenciais",
      "Dados financeiros de outras empresas",
    ],
  };
}
