import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CATEGORY_LABEL,
  INTEGRATION_SPECS,
  STATUS_LABEL,
  type IntegrationCategory,
  type IntegrationSpec,
  type IntegrationStatus,
} from "./catalog";

/**
 * Fase 58 — Painel consolidado de status das integrações.
 * Separa conexão técnica (credencial salva + teste) de homologação funcional
 * (teste real registrado em cf_integration_homologations). Nada é presumido.
 */

export interface IntegrationStatusRow {
  key: string;
  label: string;
  category: IntegrationCategory;
  category_label: string;
  source: IntegrationSpec["source"];
  status: IntegrationStatus;
  status_label: string;
  technical_connected: boolean;
  functional_homologated: boolean;
  configured: boolean;
  enabled: boolean;
  environment: string;
  last_verified_at: string | null;
  last_verified_message: string;
  last_sync_at: string | null;
  last_error: string;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_message: string;
  last_test_code: string;
  missing_credentials: string[];
  external_requirement: string;
  limitations: string;
  docs_url: string;
  evidence: Record<string, unknown>;
}

interface SourceState {
  configured: boolean;
  enabled: boolean;
  environment: string;
  status: string;
  last_verified_at: string | null;
  last_verified_message: string;
  last_sync_at: string | null;
  last_error: string;
  awaiting_authorization?: boolean;
}

const EMPTY_STATE: SourceState = {
  configured: false,
  enabled: false,
  environment: "production",
  status: "unconfigured",
  last_verified_at: null,
  last_verified_message: "",
  last_sync_at: null,
  last_error: "",
};

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function mapPsp(rows: Array<Record<string, unknown>>): Map<string, SourceState> {
  const out = new Map<string, SourceState>();
  for (const r of rows) {
    out.set(str(r["psp_key"]), {
      configured: Boolean(str(r["credentials_ciphertext"])),
      enabled: r["is_enabled"] === true,
      environment: str(r["environment"]) || "sandbox",
      status: str(r["status"]) || "unconfigured",
      last_verified_at: (r["last_verified_at"] as string) ?? null,
      last_verified_message: str(r["last_verified_message"]),
      last_sync_at: null,
      last_error: str(r["last_error"]),
    });
  }
  return out;
}

function mapComm(rows: Array<Record<string, unknown>>): Map<string, SourceState> {
  const out = new Map<string, SourceState>();
  for (const r of rows) {
    out.set(str(r["provider_key"]), {
      configured: Boolean(str(r["credentials_ciphertext"])),
      enabled: r["is_enabled"] === true,
      environment: str(r["environment"]) || "production",
      status: str(r["status"]) || "unconfigured",
      last_verified_at: (r["last_verified_at"] as string) ?? null,
      last_verified_message: str(r["last_verified_message"]),
      last_sync_at: null,
      last_error: str(r["last_error"]),
    });
  }
  return out;
}

function mapErp(rows: Array<Record<string, unknown>>): Map<string, SourceState> {
  const out = new Map<string, SourceState>();
  for (const r of rows) {
    out.set(str(r["provider"]), {
      configured: Boolean(str(r["credentials_ciphertext"])),
      enabled: r["sync_enabled"] === true,
      environment: "production",
      status: str(r["status"]) || "disconnected",
      last_verified_at: null,
      last_verified_message: "",
      last_sync_at: (r["last_sync_at"] as string) ?? null,
      last_error: str(r["last_error"]),
    });
  }
  return out;
}

function mapHub(rows: Array<Record<string, unknown>>): Map<string, SourceState> {
  const out = new Map<string, SourceState>();
  for (const r of rows) {
    const cfg = (r["config"] ?? {}) as Record<string, unknown>;
    const hasConfig = Object.values(cfg).some((v) => str(v).trim().length > 0);
    const lastTestOk = r["last_test_ok"] === true;
    const rawStatus = str(r["status"]) || "disconnected";
    out.set(str(r["provider"]), {
      configured: Boolean(str(r["credentials_ciphertext"])) || hasConfig,
      enabled: r["is_active"] !== false,
      environment: "production",
      status: lastTestOk ? "verified" : rawStatus,
      last_verified_at: (r["last_test_at"] as string) ?? null,
      last_verified_message: str(r["last_test_message"]),
      last_sync_at: (r["last_sync_at"] as string) ?? null,
      last_error: str(r["last_error"]),
    });
  }
  return out;
}

function mapOpenFinance(rows: Array<Record<string, unknown>>): Map<string, SourceState> {
  const out = new Map<string, SourceState>();
  for (const r of rows) {
    const provider = str(r["provider"]);
    const status = str(r["status"]) || "pending";
    const prev = out.get(provider);
    const state: SourceState = {
      configured: Boolean(str(r["credentials_ciphertext"])) || Boolean(prev?.configured),
      enabled: status !== "revoked",
      environment: "production",
      status,
      last_verified_at: (r["last_sync_at"] as string) ?? prev?.last_verified_at ?? null,
      last_verified_message: "",
      last_sync_at: (r["last_sync_at"] as string) ?? prev?.last_sync_at ?? null,
      last_error: str(r["last_error"]) || prev?.last_error || "",
      awaiting_authorization: status === "pending" || status === "awaiting_consent",
    };
    out.set(provider, state);
  }
  return out;
}

function mapFiscal(row: Record<string, unknown> | null): Map<string, SourceState> {
  const out = new Map<string, SourceState>();
  if (!row) return out;
  out.set(str(row["provider"]) || "focus_nfe", {
    configured: Boolean(str(row["credentials_ciphertext"])),
    enabled: true,
    environment: str(row["environment"]) || "homologation",
    status: str(row["credentials_ciphertext"]) ? "configured" : "unconfigured",
    last_verified_at: null,
    last_verified_message: "",
    last_sync_at: (row["updated_at"] as string) ?? null,
    last_error: "",
  });
  return out;
}

function mapAi(row: Record<string, unknown> | null): Map<string, SourceState> {
  const out = new Map<string, SourceState>();
  if (!row) return out;
  const provider = str(row["provider"]) || "openai";
  out.set(provider, {
    configured: Boolean(str(row["api_key_ciphertext"])),
    enabled: row["enabled"] === true,
    environment: "production",
    status: str(row["api_key_ciphertext"]) ? "configured" : "unconfigured",
    last_verified_at: (row["last_verified_at"] as string) ?? null,
    last_verified_message: str(row["last_verified_message"]),
    last_sync_at: (row["updated_at"] as string) ?? null,
    last_error: "",
  });
  return out;
}

export async function loadSourceStates(admin: SupabaseClient, workspaceId: string): Promise<Map<string, SourceState>> {
  const [psp, comm, erp, hub, of, fiscal, ai] = await Promise.all([
    admin.from("cf_psp_providers").select("*").eq("workspace_id", workspaceId),
    admin.from("cf_comm_providers").select("*").eq("workspace_id", workspaceId),
    admin.from("cf_erp_connections").select("*").eq("workspace_id", workspaceId),
    admin.from("cf_integration_connections").select("*").eq("workspace_id", workspaceId),
    admin.from("cf_open_finance_connections").select("*").eq("workspace_id", workspaceId),
    admin.from("cf_fiscal_settings").select("*").eq("workspace_id", workspaceId).maybeSingle(),
    admin.from("cf_ai_provider_config").select("*").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  const merged = new Map<string, SourceState>();
  for (const m of [
    mapPsp((psp.data ?? []) as Array<Record<string, unknown>>),
    mapComm((comm.data ?? []) as Array<Record<string, unknown>>),
    mapErp((erp.data ?? []) as Array<Record<string, unknown>>),
    mapHub((hub.data ?? []) as Array<Record<string, unknown>>),
    mapOpenFinance((of.data ?? []) as Array<Record<string, unknown>>),
    mapFiscal((fiscal.data ?? null) as Record<string, unknown> | null),
    mapAi((ai.data ?? null) as Record<string, unknown> | null),
  ]) {
    for (const [k, v] of m) merged.set(k, v);
  }
  return merged;
}

export function deriveStatus(spec: IntegrationSpec, state: SourceState, hom: Record<string, unknown> | null): IntegrationStatus {
  if (hom && hom["status"] === "homologated" && hom["functional_homologated"] === true) return "homologated";
  if (!state.configured) return "not_configured";
  if (!state.enabled) return "disabled";
  if (state.awaiting_authorization) return "awaiting_authorization";
  if (state.status === "error") return "auth_error";
  if (state.status === "verified" || state.status === "connected") {
    return hom && hom["functional_homologated"] === true ? "homologated" : "pending_homologation";
  }
  if (state.status === "configured") return "pending_homologation";
  return "incomplete";
}

export function buildStatusRows(
  states: Map<string, SourceState>,
  homs: Array<Record<string, unknown>>,
): IntegrationStatusRow[] {
  const homByProvider = new Map<string, Record<string, unknown>>();
  for (const h of homs) homByProvider.set(str(h["provider"]), h);
  return INTEGRATION_SPECS.map((spec) => {
    const state = states.get(spec.key) ?? EMPTY_STATE;
    const hom = homByProvider.get(spec.key) ?? null;
    const status = deriveStatus(spec, state, hom);
    const missing = state.configured ? [] : spec.requiredCredentials;
    return {
      key: spec.key,
      label: spec.label,
      category: spec.category,
      category_label: CATEGORY_LABEL[spec.category],
      source: spec.source,
      status,
      status_label: STATUS_LABEL[status],
      technical_connected: state.status === "verified" || state.status === "connected",
      functional_homologated: hom?.["functional_homologated"] === true,
      configured: state.configured,
      enabled: state.enabled,
      environment: state.environment,
      last_verified_at: state.last_verified_at,
      last_verified_message: state.last_verified_message,
      last_sync_at: state.last_sync_at,
      last_error: state.last_error,
      last_test_at: (hom?.["last_test_at"] as string) ?? null,
      last_test_ok: hom ? (hom["last_test_ok"] as boolean | null) : null,
      last_test_message: str(hom?.["last_test_message"]),
      last_test_code: str(hom?.["last_test_code"]),
      missing_credentials: Array.isArray(hom?.["missing_credentials"]) && (hom["missing_credentials"] as string[]).length > 0
        ? (hom["missing_credentials"] as string[])
        : missing,
      external_requirement: spec.externalRequirement,
      limitations: spec.limitations,
      docs_url: spec.docsUrl,
      evidence: (hom?.["evidence"] as Record<string, unknown>) ?? {},
    };
  });
}
