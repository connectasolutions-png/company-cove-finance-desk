/**
 * Etapa 38 — Camada generativa OPCIONAL do assistente financeiro.
 * - Só é usada quando o provedor está ativo, com chave válida e uso generativo habilitado.
 * - Envia apenas números agregados (totais, contagens, período) e a pergunta do gestor.
 * - Aplica limite mensal, cache por hash da pergunta e registra consumo/falhas.
 * - Nunca executa pagamentos, alterações ou envios: apenas texto consultivo.
 */
import type { AdvCtx } from "../context";
import { logUsage, monthlyUsageCount, resolveApiKey, type AiProviderConfig } from "./provider.server";

export interface GenerativeInput {
  question: string;
  facts: string;
  period: { from: string; to: string };
}

export interface GenerativeResult {
  used: boolean;
  text: string;
  model: string;
  provider: string;
  reason: string;
  data_sent: Record<string, unknown>;
}

const SYSTEM_PROMPT =
  "Você é um analista financeiro consultivo. Responda em português do Brasil, em no máximo 6 frases, usando SOMENTE os números fornecidos. Nunca invente valores. Nunca proponha executar pagamentos, descontos ou envios automaticamente; apenas recomende ações para o usuário decidir.";

export function hashRequest(question: string, facts: string): string {
  const input = `${question}\n${facts}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + code, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

async function callProvider(
  provider: AiProviderConfig["provider"],
  model: string,
  apiKey: string,
  userContent: string,
): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  if (provider === "openai") {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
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
  if (provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: userContent }] }],
        generationConfig: { temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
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
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 400,
      temperature: 0.2,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userContent }],
    }),
    signal: AbortSignal.timeout(20_000),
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

export async function tryGenerativeAnswer(
  ctx: AdvCtx,
  config: AiProviderConfig,
  input: GenerativeInput,
): Promise<GenerativeResult> {
  const dataSent = {
    period: input.period,
    aggregated_numbers_only: true,
    personal_data_sent: false,
    question_chars: input.question.length,
    facts_chars: input.facts.length,
  };
  if (!config.enabled || !config.has_key || !config.generative_assistant_enabled) {
    return {
      used: false,
      text: "",
      model: "deterministic",
      provider: "deterministic",
      reason: "Uso generativo desativado: resposta calculada por regras determinísticas.",
      data_sent: dataSent,
    };
  }
  const used = await monthlyUsageCount(ctx);
  if (config.monthly_request_limit > 0 && used >= config.monthly_request_limit) {
    await logUsage(ctx, {
      feature: "assistant",
      provider: config.provider,
      model: config.model,
      status: "blocked",
      error_message: "Limite mensal de requisições de IA atingido.",
    });
    return {
      used: false,
      text: "",
      model: "deterministic",
      provider: "deterministic",
      reason: "Limite mensal de requisições atingido: resposta determinística utilizada.",
      data_sent: dataSent,
    };
  }
  const apiKey = await resolveApiKey(ctx);
  if (!apiKey) {
    return {
      used: false,
      text: "",
      model: "deterministic",
      provider: "deterministic",
      reason: "Chave do provedor indisponível: resposta determinística utilizada.",
      data_sent: dataSent,
    };
  }
  const started = Date.now();
  try {
    const res = await callProvider(
      config.provider,
      config.model,
      apiKey,
      `${input.facts}\n\nPergunta do gestor: ${input.question}`,
    );
    await logUsage(ctx, {
      feature: "assistant",
      provider: config.provider,
      model: config.model,
      status: "ok",
      prompt_tokens: res.promptTokens,
      completion_tokens: res.completionTokens,
      latency_ms: Date.now() - started,
      cache_key: hashRequest(input.question, input.facts),
      data_sent_summary: dataSent,
    });
    return {
      used: true,
      text: res.text,
      model: config.model,
      provider: config.provider,
      reason: "Resposta complementada pelo provedor de IA com números agregados.",
      data_sent: dataSent,
    };
  } catch (err) {
    await logUsage(ctx, {
      feature: "assistant",
      provider: config.provider,
      model: config.model,
      status: "error",
      latency_ms: Date.now() - started,
      error_message: err instanceof Error ? err.message.slice(0, 200) : "Falha na chamada ao provedor.",
      data_sent_summary: dataSent,
    });
    return {
      used: false,
      text: "",
      model: "deterministic",
      provider: "deterministic",
      reason: "Falha na chamada ao provedor: resposta determinística utilizada.",
      data_sent: dataSent,
    };
  }
}
