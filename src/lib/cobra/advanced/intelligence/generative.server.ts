/**
 * Etapa 38/41 — Camada generativa OPCIONAL do assistente financeiro.
 * - Toda chamada passa pelo serviço central (ai-gateway.server.ts): autorização por plano,
 *   consentimento, limite mensal global e por funcionalidade, cache por empresa, timeout,
 *   trava de concorrência, custo estimado e registro de uso.
 * - Envia apenas números agregados (totais, contagens, período) e a pergunta do gestor.
 * - Nunca executa pagamentos, alterações ou envios: apenas texto consultivo.
 */
import type { AdvCtx } from "../context";
import { runCentralAiCall } from "./ai-gateway.server";
import type { AiProviderConfig } from "./provider.server";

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

export async function tryGenerativeAnswer(
  ctx: AdvCtx,
  _config: AiProviderConfig,
  input: GenerativeInput,
): Promise<GenerativeResult> {
  const dataSent = {
    period: input.period,
    aggregated_numbers_only: true,
    personal_data_sent: false,
    question_chars: input.question.length,
    facts_chars: input.facts.length,
  };
  const result = await runCentralAiCall(ctx.admin, {
    workspaceId: ctx.auth.workspaceId,
    userId: ctx.auth.userId,
    feature: "assistant",
    featureKey: "int_ai",
    systemPrompt: SYSTEM_PROMPT,
    userContent: `${input.facts}\n\nPergunta do gestor: ${input.question}`,
    temperature: 0.2,
    maxTokens: 400,
    timeoutMs: 20_000,
    cacheKey: hashRequest(input.question, input.facts),
    dataSentSummary: dataSent,
  });

  if (!result.ok) {
    return {
      used: false,
      text: "",
      model: "deterministic",
      provider: "deterministic",
      reason: `${result.reason} Resposta determinística utilizada.`,
      data_sent: dataSent,
    };
  }
  return {
    used: true,
    text: result.text,
    model: result.model,
    provider: result.provider,
    reason: result.cached
      ? "Resposta obtida do cache da empresa (sem nova chamada ao provedor)."
      : "Resposta complementada pelo provedor de IA com números agregados.",
    data_sent: dataSent,
  };
}
