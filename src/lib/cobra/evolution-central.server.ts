/**
 * Etapa 67 — Credenciais fixas da Evolution API central da plataforma.
 * A infraestrutura central é a padrão do modo White Label: os compradores não informam
 * URL nem API Key. As credenciais ficam somente no servidor (nunca vão para o frontend)
 * e podem ser sobrescritas por secrets de ambiente (EVOLUTION_API_URL / EVOLUTION_API_KEY)
 * ou pela configuração cifrada salva em cf_platform_evolution_config (id = 'global').
 */
import { validateEvolutionBaseUrl } from "./advanced/evolution-wl-rules";

/** Infraestrutura Evolution API central pré-cadastrada do Connect Finance. */
export const FIXED_CENTRAL_EVOLUTION = {
  baseUrl: "https://evo.sysautomatic.com.br",
  apiKey: "c83d6b0404b72d11aa06b801ef27455e",
} as const;

/**
 * Credenciais fixas da infraestrutura central.
 * Prioridade: secrets de ambiente (quando definidos) → constantes pré-cadastradas.
 */
export function fixedCentralEvolution(): { baseUrl: string; apiKey: string } | null {
  const envUrl =
    typeof process !== "undefined"
      ? String(process.env["EVOLUTION_API_URL"] ?? process.env["EVOLUTION_BASE_URL"] ?? "").trim()
      : "";
  const envKey =
    typeof process !== "undefined"
      ? String(process.env["EVOLUTION_API_KEY"] ?? process.env["EVOLUTION_APIKEY"] ?? "").trim()
      : "";
  const rawUrl = envUrl || FIXED_CENTRAL_EVOLUTION.baseUrl;
  const apiKey = envKey || FIXED_CENTRAL_EVOLUTION.apiKey;
  if (!rawUrl || !apiKey) return null;
  const check = validateEvolutionBaseUrl(rawUrl);
  if (!check.valid) return null;
  return { baseUrl: check.normalized, apiKey };
}
