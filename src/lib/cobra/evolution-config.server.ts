import type { SupabaseClient } from "@supabase/supabase-js";
import { sealIntegration, openIntegration } from "./integration-secrets.server";
import {
  safeEvolutionUrl,
  evolutionApiBaseUrl,
  evolutionControl,
  evolutionPlatformProbe,
} from "./evolution-control.server";
import { ResponseError } from "./supabase.server";
import { fixedCentralEvolution } from "./evolution-central.server";

export function validateEvolutionConfiguration(
  row: Record<string, unknown> | null,
  hasFixedFallback = false,
) {
  const missing: string[] = [];
  if (!row?.base_url) missing.push("URL base HTTPS");
  if (!row?.selected_instance) missing.push("nome da instância");
  if (!(row?.auth_token_ciphertext || row?.api_key_ciphertext) && !hasFixedFallback)
    missing.push("token da instância ou API Key");
  if (missing.length)
    throw new ResponseError(
      `Configuração incompleta neste ambiente: informe ${missing.join(", ")}. Em Administração → Integrações → Evolution API, selecione a empresa ou salve a infraestrutura central da plataforma.`,
      400,
    );
  safeEvolutionUrl(String(row?.base_url));
}

export async function saveEvolutionConfiguration(
  admin: SupabaseClient,
  workspaceId: string | null,
  userId: string,
  existing: Record<string, unknown> | null,
  body: Record<string, unknown>,
  extras: Record<string, unknown> = {},
) {
  const table = workspaceId ? "cf_evolution_config" : "cf_platform_evolution_config";
  const field = workspaceId ? "workspace_id" : "id";
  const target = workspaceId ?? "global";
  const revision = Number(existing?.revision ?? 0);
  if (body.revision !== undefined && body.revision !== revision)
    throw new ResponseError("A configuração mudou. Atualize a página antes de salvar.", 409);
  const fixed = !workspaceId ? fixedCentralEvolution() : null;
  let base = String(body.base_url ?? existing?.base_url ?? "").trim();
  // Infraestrutura central pré-cadastrada: usa a URL fixa quando o campo vier vazio.
  if (!workspaceId && !base && fixed) base = fixed.baseUrl;
  let instance = String(body.selected_instance ?? existing?.selected_instance ?? "").trim();
  // Infraestrutura central da plataforma: não há instância única — cada empresa recebe a sua.
  if (!workspaceId && !instance) instance = "platform";
  if (base.length > 500 || instance.length > 80 || !/^[\w.-]*$/.test(instance))
    throw new ResponseError(
      "Confira a URL e o nome da instância (letras, números, ponto, hífen ou sublinhado).",
      400,
    );
  const webhook = String(body.webhook_url ?? existing?.webhook_url ?? "").trim();
  if (webhook) safeEvolutionUrl(webhook);
  const values: Record<string, unknown> = {
    ...extras,
    [field]: target,
    base_url: base ? evolutionApiBaseUrl(base) : "",
    selected_instance: instance,
    webhook_url: webhook,
    api_key_ciphertext: existing?.api_key_ciphertext ?? "",
    auth_token_ciphertext: existing?.auth_token_ciphertext ?? "",
    api_version: "2",
    updated_by: userId,
    updated_at: new Date().toISOString(),
    revision: revision + 1,
  };
  for (const [input, output] of [
    ["api_key", "api_key_ciphertext"],
    ["auth_token", "auth_token_ciphertext"],
  ]) {
    const value = body[input];
    if (value !== undefined && (typeof value !== "string" || value.length > 4096))
      throw new ResponseError("Confira o campo de credencial informado.", 400);
    if (typeof value === "string" && value.trim())
      values[output] = await sealIntegration(value.trim());
  }
  // Infraestrutura central: se nenhuma credencial foi informada, grava a API Key fixa cifrada
  // (quando a chave de cifra estiver disponível) e mantém o fallback fixo de qualquer forma.
  if (!workspaceId && fixed && !values["api_key_ciphertext"] && !values["auth_token_ciphertext"]) {
    try {
      values["api_key_ciphertext"] = await sealIntegration(fixed.apiKey);
    } catch {
      /* sem chave de cifra: o fallback fixo do servidor continua valendo */
    }
  }
  validateEvolutionConfiguration(values, Boolean(fixed));
  const changed = [
    "base_url",
    "selected_instance",
    "api_key_ciphertext",
    "auth_token_ciphertext",
  ].some((k) => values[k] !== existing?.[k]);
  values.connection_status = changed
    ? "not_verified"
    : (existing?.connection_status ?? "not_verified");
  values.last_checked_at = changed ? null : (existing?.last_checked_at ?? null);
  values.last_error = changed ? null : (existing?.last_error ?? null);
  const result = existing
    ? await admin
        .from(table)
        .update(values)
        .eq(field, target)
        .eq("revision", revision)
        .select("*")
        .maybeSingle()
    : await admin.from(table).insert(values).select("*").maybeSingle();
  if (result.error)
    throw new ResponseError(
      result.error.code === "23505"
        ? "A configuração mudou. Atualize antes de salvar."
        : "Não foi possível gravar a configuração. Verifique seu acesso e tente novamente.",
      result.error.code === "23505" ? 409 : 500,
    );
  if (!result.data || result.data.revision !== revision + 1)
    throw new ResponseError(
      "A gravação não foi confirmada. Atualize a configuração e tente novamente.",
      409,
    );
  return result.data as Record<string, unknown>;
}

export async function controlEvolutionConfiguration(
  admin: SupabaseClient,
  workspaceId: string | null,
  userId: string,
  existing: Record<string, unknown> | null,
  action: string,
) {
  const fixed = !workspaceId ? fixedCentralEvolution() : null;
  const baseExisting =
    !workspaceId && fixed
      ? {
          ...(existing ?? {}),
          base_url: String(existing?.base_url ?? "").trim() || fixed.baseUrl,
          selected_instance: String(existing?.selected_instance ?? "").trim() || "platform",
        }
      : existing;
  const normalized = !workspaceId
    ? { ...(baseExisting ?? {}), selected_instance: String(baseExisting?.selected_instance ?? "") || "platform" }
    : baseExisting;
  validateEvolutionConfiguration(normalized, Boolean(fixed));
  const isCentral = !workspaceId && String(normalized?.selected_instance ?? "") === "platform";
  if (isCentral && (action === "qr" || action === "disconnect")) {
    throw new ResponseError(
      "A infraestrutura central não possui instância única. Selecione a empresa para gerar QR Code ou desconectar.",
      400,
    );
  }
  let failure: ResponseError | null = null;
  let outcome: { state: string; qr_code: string | null; instances?: number };
  try {
    let credential = "";
    try {
      credential = await openIntegration(
        String(normalized?.auth_token_ciphertext || normalized?.api_key_ciphertext),
      );
    } catch {
      credential = "";
    }
    if (!credential && fixed) credential = fixed.apiKey;
    outcome = isCentral
      ? await evolutionPlatformProbe(String(normalized?.base_url), credential)
      : await evolutionControl(
          String(normalized?.base_url),
          String(normalized?.selected_instance),
          credential,
          action,
        );
  } catch (err) {
    failure =
      err instanceof ResponseError
        ? err
        : new ResponseError(
            "Não foi possível conectar à Evolution API. Verifique o servidor e as credenciais.",
            502,
          );
    outcome = { state: "error", qr_code: null };
  }
  const revision = Number(existing?.revision ?? 0);
  const patch = {
    connection_status: outcome.state,
    last_error: failure?.message ?? null,
    last_checked_at: new Date().toISOString(),
    updated_by: userId,
    revision: revision + 1,
    updated_at: new Date().toISOString(),
  };
  const table = workspaceId ? "cf_evolution_config" : "cf_platform_evolution_config";
  let result: { error: unknown; data: Array<{ id: string }> | null };
  if (existing) {
    result = await admin
      .from(table)
      .update(patch)
      .eq(workspaceId ? "workspace_id" : "id", workspaceId ?? "global")
      .eq("revision", revision)
      .select("id");
  } else if (!workspaceId) {
    // Primeira verificação da infraestrutura central: registra a linha global.
    result = await admin
      .from(table)
      .insert({
        ...patch,
        id: "global",
        base_url: String(normalized?.base_url ?? ""),
        selected_instance: "platform",
        webhook_url: String(normalized?.webhook_url ?? ""),
        api_key_ciphertext: "",
        auth_token_ciphertext: "",
        api_version: "2",
      })
      .select("id");
  } else {
    result = { error: null, data: [] };
  }
  if (result.error)
    throw new ResponseError("Não foi possível registrar a verificação da conexão.", 500);
  if (!result.data?.length)
    throw new ResponseError("A configuração mudou durante a verificação. Atualize o estado.", 409);
  if (failure) throw failure;
  return outcome;
}
