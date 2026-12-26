import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { addDaysIso, isIsoDate, todayIso, type AdvCtx } from "../context";
import { loadIntelData } from "./data.server";
import { buildAnalytics } from "./analytics";
import { buildForecast } from "./forecast";
import { computeClientRisks, DEFAULT_RISK_SETTINGS, type RiskSettings } from "./risk";
import { generateAlerts } from "./alerts";
import { answerQuestion } from "./assistant";
import { buildSmartReport } from "./reports.server";
import { buildIndicators } from "./indicators";
import { buildBehavior, type BehaviorMessage } from "./behavior";
import { readIntelCache, writeIntelCache } from "./cache.server";
import { tryGenerativeAnswer } from "./generative.server";
import {
  loadProviderConfig,
  logUsage,
  monthlyUsageCount,
  saveProviderConfig,
} from "./provider.server";

async function loadRiskSettings(ctx: AdvCtx): Promise<RiskSettings> {
  const { data } = await ctx.admin
    .from("cf_risk_settings")
    .select("attention_score, high_score")
    .eq("workspace_id", ctx.auth.workspaceId)
    .maybeSingle();
  if (!data) return DEFAULT_RISK_SETTINGS;
  return {
    attention_score: Number(data.attention_score ?? DEFAULT_RISK_SETTINGS.attention_score),
    high_score: Number(data.high_score ?? DEFAULT_RISK_SETTINGS.high_score),
  };
}

async function syncAlerts(ctx: AdvCtx, alerts: ReturnType<typeof generateAlerts>) {
  const ws = ctx.auth.workspaceId;
  const now = new Date().toISOString();
  for (const a of alerts) {
    const { data: existing } = await ctx.admin
      .from("cf_financial_alerts")
      .select("id, status")
      .eq("workspace_id", ws)
      .eq("dedupe_key", a.dedupe_key)
      .maybeSingle();
    if (existing) {
      await ctx.admin
        .from("cf_financial_alerts")
        .update({
          severity: a.severity,
          title: a.title,
          reason: a.reason,
          impact_cents: a.impact_cents,
          period_start: a.period_start,
          period_end: a.period_end,
          recommendation: a.recommendation,
          evidence: a.evidence,
          last_seen_at: now,
        })
        .eq("id", existing.id)
        .eq("workspace_id", ws);
    } else {
      await ctx.admin.from("cf_financial_alerts").insert({
        workspace_id: ws,
        dedupe_key: a.dedupe_key,
        kind: a.kind,
        severity: a.severity,
        title: a.title,
        reason: a.reason,
        impact_cents: a.impact_cents,
        period_start: a.period_start,
        period_end: a.period_end,
        recommendation: a.recommendation,
        evidence: a.evidence,
        status: "active",
      });
    }
  }
}

export async function handleIntelligence(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  const section = url.searchParams.get("section") ?? "analytics";

  // Etapa 62 — o cliente final só acessa inteligência financeira se o proprietário White Label liberar o módulo.
  if (section !== "provider" && section !== "provider-test") {
    const { assertModuleAccess } = await import("../white-label.server");
    await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "financial_intelligence" });
  }

  // ── Configuração do provedor de IA (somente leitura para membros; edição exige permissão) ──
  if (section === "provider") {
    assertCan(ctx.access, "ai", req.method === "GET" ? "view" : "edit");
    if (req.method === "GET") {
      const config = await loadProviderConfig(ctx);
      const used = await monthlyUsageCount(ctx);
      const { consentSummary } = await import("./ai-gateway.server");
      return jsonResponse(req, {
        data: { config, monthly_used: used, consent: consentSummary(config) },
        error: null,
      });
    }
    if (req.method === "POST" || req.method === "PATCH") {
      // Etapa 62 — configuração de provedor/chaves de IA é exclusiva do administrador principal
      // e do proprietário White Label. O cliente final nunca altera gateway, provedores ou chaves.
      const { assertManager } = await import("../white-label.server");
      await assertManager(admin, auth.userId, auth.workspaceId);
      const config = await saveProviderConfig(ctx, body);
      return jsonResponse(req, { data: { config }, error: null });
    }
  }

  // ── Etapa 38: teste explícito de conexão com o provedor (consome 1 requisição) ──
  if (section === "provider-test") {
    assertCan(ctx.access, "ai", "edit");
    if (req.method !== "POST") throw new ResponseError("Método não permitido.", 405);
    const { assertManager } = await import("../white-label.server");
    await assertManager(admin, auth.userId, auth.workspaceId);
    const config = await loadProviderConfig(ctx);
    const now = new Date().toISOString();
    let status = "not_configured";
    let message = "Configure a chave do provedor antes de testar.";
    if (config.has_key) {
      // Etapa 41 — o teste de conexão também passa pelo serviço central (limite, trava e registro).
      const { runCentralAiCall } = await import("./ai-gateway.server");
      const probe = await runCentralAiCall(admin, {
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        feature: "provider_test",
        featureKey: "int_ai",
        systemPrompt: "Você é um verificador de conexão. Responda apenas: OK",
        userContent: "Teste de conexão do provedor de IA. Nenhum dado financeiro é enviado.",
        temperature: 0,
        maxTokens: 16,
        timeoutMs: 15_000,
        dataSentSummary: { connection_test: true, personal_data_sent: false },
      });
      if (probe.ok) {
        status = "ok";
        message = `Conexão validada com ${probe.provider}/${probe.model}.`;
      } else if (probe.code === "limit_reached" || probe.code === "feature_limit_reached") {
        status = "blocked";
        message = `${probe.reason} Teste não executado.`;
      } else {
        status = "error";
        message = probe.reason.slice(0, 200);
      }
    }
    await admin
      .from("cf_ai_provider_config")
      .update({ last_verified_at: now, last_verified_status: status, last_verified_message: message })
      .eq("workspace_id", auth.workspaceId);
    const updated = await loadProviderConfig(ctx);
    return jsonResponse(req, { data: { config: updated, status, message }, error: null });
  }

  if (section === "usage") {
    assertCan(ctx.access, "ai", "view");
    const { data } = await admin
      .from("cf_ai_usage_logs")
      .select("id, feature, provider, model, status, prompt_tokens, completion_tokens, total_tokens, estimated_cost_cents, latency_ms, error_message, cache_key, consent_version, data_sent_summary, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(60);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  // ── Alertas: listar, marcar como lido, arquivar e histórico ──
  if (section === "alerts") {
    assertCan(ctx.access, "ai", "view");
    if (req.method === "GET") {
      const status = url.searchParams.get("status") ?? "active";
      let query = admin
        .from("cf_financial_alerts")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("last_seen_at", { ascending: false })
        .limit(120);
      if (status !== "all") query = query.eq("status", status);
      const { data } = await query;
      return jsonResponse(req, { data: data ?? [], error: null });
    }
    if (req.method === "POST" && (action === "read" || action === "archive" || action === "restore")) {
      assertCan(ctx.access, "ai", "edit");
      const alertId = String(body.alert_id ?? "").trim();
      if (!alertId) throw new ResponseError("Alerta inválido.", 400);
      const patch =
        action === "read"
          ? { status: "read", read_at: new Date().toISOString() }
          : action === "archive"
            ? { status: "archived", archived_at: new Date().toISOString() }
            : { status: "active", read_at: null, archived_at: null };
      const { error } = await admin
        .from("cf_financial_alerts")
        .update(patch)
        .eq("id", alertId)
        .eq("workspace_id", auth.workspaceId);
      if (error) throw new ResponseError("Não foi possível atualizar o alerta.", 500);
      return jsonResponse(req, { data: { updated: true }, error: null });
    }
  }

  // ── Classificações de risco configuráveis ──
  if (section === "risk-settings") {
    assertCan(ctx.access, "ai", req.method === "GET" ? "view" : "edit");
    if (req.method === "GET") {
      return jsonResponse(req, { data: await loadRiskSettings(ctx), error: null });
    }
    const attention = Math.max(1, Math.min(98, Math.round(Number(body.attention_score ?? 25))));
    const high = Math.max(attention + 1, Math.min(100, Math.round(Number(body.high_score ?? 55))));
    await admin.from("cf_risk_settings").upsert(
      {
        workspace_id: auth.workspaceId,
        attention_score: attention,
        high_score: high,
        updated_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id" },
    );
    return jsonResponse(req, { data: { attention_score: attention, high_score: high }, error: null });
  }

  // ── Dados analíticos, previsão, risco, assistente e relatórios ──
  assertCan(ctx.access, "ai", "view");
  const data = await loadIntelData(ctx);
  const today = todayIso();

  if (section === "analytics") {
    const from = isIsoDate(url.searchParams.get("from")) ? String(url.searchParams.get("from")) : addDaysIso(today, -89);
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : today;
    const result = buildAnalytics(
      data,
      {
        from,
        to,
        clientId: url.searchParams.get("client_id") ?? undefined,
        category: url.searchParams.get("category") ?? undefined,
        status: url.searchParams.get("status") ?? undefined,
      },
      today,
    );
    return jsonResponse(req, { data: result, error: null });
  }

  if (section === "forecast") {
    return jsonResponse(req, { data: buildForecast(data, today), error: null });
  }

  // ── Etapa 38: indicadores inteligentes (determinísticos, com cache por empresa) ──
  if (section === "indicators") {
    const cacheKey = `indicators:${today}`;
    const cached = await readIntelCache<ReturnType<typeof buildIndicators>>(ctx, cacheKey);
    if (cached) return jsonResponse(req, { data: { ...cached, cached: true }, error: null });
    const result = buildIndicators(data, today);
    await writeIntelCache(ctx, cacheKey, result, 30);
    return jsonResponse(req, { data: { ...result, cached: false }, error: null });
  }

  // ── Etapa 38: análise de comportamento (determinística, com cache por empresa) ──
  if (section === "behavior") {
    const cacheKey = `behavior:${today}`;
    const cached = await readIntelCache<ReturnType<typeof buildBehavior>>(ctx, cacheKey);
    if (cached) return jsonResponse(req, { data: { ...cached, cached: true }, error: null });
    const { data: msgRows } = await admin
      .from("cf_messages")
      .select("id, charge_id, status, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(1500);
    const messages = (msgRows ?? []) as BehaviorMessage[];
    const result = buildBehavior(data, messages, today);
    await writeIntelCache(ctx, cacheKey, result, 30);
    return jsonResponse(req, { data: { ...result, cached: false }, error: null });
  }

  if (section === "risk") {
    const settings = await loadRiskSettings(ctx);
    const risks = computeClientRisks(data, settings, today);
    return jsonResponse(req, { data: { settings, clients: risks }, error: null });
  }

  if (section === "alerts-sync") {
    const generated = generateAlerts(data, today);
    await syncAlerts(ctx, generated);
    return jsonResponse(req, { data: { generated: generated.length }, error: null });
  }

  if (section === "assistant") {
    if (req.method === "GET") {
      const { data: history } = await admin
        .from("cf_ai_insights")
        .select("id, kind, title, content, created_at")
        .eq("workspace_id", auth.workspaceId)
        .eq("kind", "assistant")
        .order("created_at", { ascending: false })
        .limit(20);
      return jsonResponse(req, { data: history ?? [], error: null });
    }
    const question = String(body.question ?? "").trim().slice(0, 500);
    if (question.length < 3) throw new ResponseError("Descreva sua pergunta.", 400);
    const config = await loadProviderConfig(ctx);
    // Etapa 32 — cache por pergunta idêntica dentro do TTL configurado (evita reprocessar).
    if (config.cache_ttl_minutes > 0) {
      const since = new Date(Date.now() - config.cache_ttl_minutes * 60000).toISOString();
      const { data: cached } = await admin
        .from("cf_ai_insights")
        .select("content")
        .eq("workspace_id", auth.workspaceId)
        .eq("kind", "assistant")
        .eq("title", question.slice(0, 120))
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cached?.content) {
        await logUsage(ctx, {
          feature: "assistant",
          provider: config.enabled && config.has_key ? config.provider : "deterministic",
          model: config.enabled && config.has_key ? config.model : "deterministic",
          status: "cached",
        });
        return jsonResponse(req, { data: cached.content, error: null });
      }
    }
    // Etapa 32/38/41 — limite mensal de requisições: bloqueia apenas o uso generativo pago.
    // Respostas determinísticas (sem custo e sem envio a provedores) continuam disponíveis (fallback).
    const used = await monthlyUsageCount(ctx);
    const generativeActive =
      config.enabled &&
      config.has_key &&
      config.consent_granted &&
      config.generative_assistant_enabled;
    let generativeBlockedReason = "";
    if (generativeActive && config.monthly_request_limit > 0 && used >= config.monthly_request_limit) {
      generativeBlockedReason =
        "Limite mensal de requisições de IA atingido. A resposta determinística foi utilizada; ajuste o limite nas configurações ou aguarde o próximo mês.";
      await logUsage(ctx, {
        feature: "assistant",
        provider: config.provider,
        model: config.model,
        status: "blocked",
        error_message: "Limite mensal de requisições de IA atingido.",
      });
    }
    const assistantFeatureLimit = config.feature_limits["assistant"];
    if (
      !generativeBlockedReason &&
      generativeActive &&
      typeof assistantFeatureLimit === "number" &&
      assistantFeatureLimit > 0
    ) {
      const { monthlyUsageCountForWorkspace } = await import("./provider.server");
      const usedAssistant = await monthlyUsageCountForWorkspace(admin, auth.workspaceId, "assistant");
      if (usedAssistant >= assistantFeatureLimit) {
        generativeBlockedReason =
          "Limite mensal de requisições do assistente financeiro atingido. A resposta determinística foi utilizada.";
        await logUsage(ctx, {
          feature: "assistant",
          provider: config.provider,
          model: config.model,
          status: "blocked",
          error_message: "Limite mensal de requisições do assistente atingido.",
        });
      }
    }
    const answer = answerQuestion(data, question, today);
    // Etapa 38/41 — camada generativa OPCIONAL: só roda com provedor ativo + uso generativo habilitado.
    // Envia apenas números agregados (sem dados pessoais) e cai para a resposta determinística em falha.
    const gen = generativeBlockedReason
      ? {
          used: false,
          text: "",
          model: "deterministic",
          provider: "deterministic",
          reason: generativeBlockedReason,
          data_sent: { aggregated_numbers_only: true, personal_data_sent: false },
        }
      : await tryGenerativeAnswer(ctx, config, {
          question,
          facts: `${answer.answer} Critério: ${answer.criteria}`,
          period: answer.period,
        });
    const finalAnswer = {
      ...answer,
      answer: gen.used ? gen.text : answer.answer,
      generative: {
        used: gen.used,
        provider: gen.provider,
        model: gen.model,
        reason: gen.reason,
        data_sent: gen.data_sent,
      },
    };
    if (!gen.used && !generativeBlockedReason) {
      await logUsage(ctx, {
        feature: "assistant",
        provider: "deterministic",
        model: "deterministic",
        status: "disabled",
        data_sent_summary: gen.data_sent,
      });
    }
    await admin.from("cf_ai_insights").insert({
      workspace_id: auth.workspaceId,
      kind: "assistant",
      title: question.slice(0, 120),
      period_start: answer.period.from,
      period_end: answer.period.to,
      criteria: answer.criteria,
      content: finalAnswer as unknown as Record<string, unknown>,
      model: gen.used ? gen.model : "deterministic",
      created_by: auth.userId,
    });
    return jsonResponse(req, { data: finalAnswer, error: null });
  }

  // ── Etapa 20: padrões financeiros (melhor horário de cobrança e variações incomuns) ──
  if (section === "patterns") {
    const { bestCollectionHours, unusualReceipts } = await import("./patterns");
    const [messagesRes, chargesRes] = await Promise.all([
      admin
        .from("cf_messages")
        .select("id, charge_id, status, created_at")
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: false })
        .limit(1500),
      admin
        .from("cf_charges")
        .select("id, status, paid_at, amount_cents, due_date")
        .eq("workspace_id", auth.workspaceId)
        .order("due_date", { ascending: false })
        .limit(1500),
    ]);
    const messages = (messagesRes.data ?? []) as Array<{
      id: string;
      charge_id: string | null;
      status: string;
      created_at: string;
    }>;
    const charges = (chargesRes.data ?? []) as Array<{
      id: string;
      status: string;
      paid_at: string | null;
      amount_cents: number;
      due_date: string;
    }>;
    return jsonResponse(req, {
      data: {
        generated_at: new Date().toISOString(),
        today,
        best_hours: bestCollectionHours(messages, charges),
        unusual_receipts: unusualReceipts(charges, today),
        disclaimer:
          "Padrões calculados apenas com dados históricos da empresa. São recomendações: nenhuma cobrança, desconto ou mensagem é alterada automaticamente.",
      },
      error: null,
    });
  }

  if (section === "reports") {
    const kind = String(url.searchParams.get("kind") ?? body.kind ?? "monthly_summary");
    const from = isIsoDate(url.searchParams.get("from")) ? String(url.searchParams.get("from")) : addDaysIso(today, -29);
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : today;
    const report = buildSmartReport(data, kind, from, to, today);
    return jsonResponse(req, { data: report, error: null });
  }

  return jsonResponse(req, { data: null, error: "Seção de inteligência não encontrada." }, 404);
}
