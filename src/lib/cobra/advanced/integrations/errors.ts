import { jsonResponse } from "../../cors.server";
import { ResponseError } from "../../supabase.server";
import { sanitizeErrorText } from "../health-utils";

/**
 * Fase 58 — Tratamento padronizado de erros das integrações.
 * Cada erro tem código interno estável (CF-INT-xxx) e status HTTP apropriado.
 * Mensagens nunca expõem segredos: passam por sanitizeErrorText.
 */

export type IntegrationErrorCode =
  | "CF-INT-400"
  | "CF-INT-401"
  | "CF-INT-403"
  | "CF-INT-404"
  | "CF-INT-409"
  | "CF-INT-422"
  | "CF-INT-429"
  | "CF-INT-502"
  | "CF-INT-503"
  | "CF-INT-504";

export class IntegrationError extends ResponseError {
  code: IntegrationErrorCode;
  constructor(code: IntegrationErrorCode, message: string) {
    super(sanitizeErrorText(message, 300) || "Erro na integração.", Number(code.replace("CF-INT-", "")));
    this.code = code;
  }
}

/** Converte falha de rede/timeout/HTTP do provedor externo em erro padronizado. */
export function providerError(status: number | null, rawMessage: string, providerLabel = "provedor"): IntegrationError {
  const msg = sanitizeErrorText(rawMessage, 240);
  if (status === null) {
    if (/timeout|abort|timed out|demorou/i.test(msg)) {
      return new IntegrationError("CF-INT-504", `${providerLabel} não respondeu no tempo limite. Tente novamente.`);
    }
    return new IntegrationError("CF-INT-503", `${providerLabel} indisponível no momento. ${msg}`.trim());
  }
  if (status === 401 || status === 403) {
    return new IntegrationError("CF-INT-401", `${providerLabel} recusou as credenciais (HTTP ${status}). Verifique token/chave.`);
  }
  if (status === 429) {
    return new IntegrationError("CF-INT-429", `${providerLabel} limitou as requisições (HTTP 429). Aguarde e tente novamente.`);
  }
  if (status === 404) {
    return new IntegrationError("CF-INT-404", `${providerLabel} não encontrou o recurso (HTTP 404). ${msg}`.trim());
  }
  if (status === 400 || status === 422) {
    return new IntegrationError("CF-INT-422", `${providerLabel} rejeitou os dados (HTTP ${status}). ${msg}`.trim());
  }
  if (status >= 500) {
    return new IntegrationError("CF-INT-502", `${providerLabel} retornou falha (HTTP ${status}). ${msg}`.trim());
  }
  return new IntegrationError("CF-INT-400", `${providerLabel} retornou HTTP ${status}. ${msg}`.trim());
}

/** Resposta JSON padronizada de erro: { data: null, error, code }. */
export function errorResponse(req: Request, err: unknown): Response {
  if (err instanceof IntegrationError) {
    return jsonResponse(req, { data: null, error: err.message, code: err.code }, err.status);
  }
  if (err instanceof ResponseError) {
    const code = `CF-INT-${err.status}` as IntegrationErrorCode;
    return jsonResponse(req, { data: null, error: sanitizeErrorText(err.message, 300), code }, err.status);
  }
  return jsonResponse(
    req,
    { data: null, error: sanitizeErrorText(err instanceof Error ? err.message : "Erro interno na integração.", 240), code: "CF-INT-503" },
    503,
  );
}
