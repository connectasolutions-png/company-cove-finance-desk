import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { sanitizeErrorText } from "./health-utils";

/**
 * Etapa 45 — Backup, integridade e recuperação (somente administrador global).
 * Somente leitura sobre dados de negócio: registra conferências, testes de restauração
 * em ambiente separado, verificação de segredos (NUNCA valores) e inventário do Storage.
 * Nunca executa restauração, nunca exclui backups e nunca grava chaves/tokens em logs.
 */

export const BACKUP_CHECK_KINDS = [
  "database",
  "pitr",
  "storage",
  "storage_objects",
  "secrets",
  "retention",
  "frequency",
  "responsible",
  "rpo_rto",
  "integrity",
  "restore_test",
  "cron",
] as const;

export type BackupCheckKind = (typeof BACKUP_CHECK_KINDS)[number];

export const BACKUP_KIND_LABEL: Record<string, string> = {
  database: "Backup do banco de dados (Supabase)",
  pitr: "Point-in-Time Recovery (PITR)",
  storage: "Backup dos arquivos do Storage (cf-media)",
  storage_objects: "Cópia dos objetos do Storage em local separado",
  secrets: "Segredos e chave de criptografia preservados",
  retention: "Retenção dos backups",
  frequency: "Frequência dos backups",
  responsible: "Responsável pela operação",
  rpo_rto: "RPO e RTO definidos",
  integrity: "Integridade dos dados e referências de arquivos",
  restore_test: "Teste de restauração em ambiente separado",
  cron: "Agendador do cron",
};

const REQUIRED_KINDS: BackupCheckKind[] = [
  "database",
  "storage",
  "secrets",
  "retention",
  "frequency",
  "responsible",
];

const CHECK_STATUSES = ["pending", "ok", "failed", "not_confirmed"] as const;
const RESTORE_STATUSES = ["pending", "passed", "failed"] as const;
const SECRET_STATUSES = ["not_verified", "verified", "attention"] as const;

function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Remove qualquer segredo de textos livres antes de gravar em banco/auditoria. */
function cleanText(v: unknown, max = 1000): string {
  return sanitizeErrorText(v, max);
}

/** Sanitiza evidências: apenas valores simples, sem segredos, com limite de tamanho. */
function cleanEvidence(v: unknown): Record<string, unknown> {
  const src = rec(v);
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of Object.entries(src)) {
    if (count >= 25) break;
    const k = key.slice(0, 60);
    if (typeof value === "string") out[k] = cleanText(value, 300);
    else if (typeof value === "number" || typeof value === "boolean" || value === null) out[k] = value;
    else if (Array.isArray(value)) out[k] = value.slice(0, 20).map((x) => cleanText(x, 120));
    else out[k] = cleanText(JSON.stringify(value), 300);
    count += 1;
  }
  return out;
}

function isoOrNull(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export interface BackupReadinessPayload {
  generated_at: string;
  overall: "ready" | "attention" | "blocked" | "unverified";
  summary: { ok: number; pending: number; failed: number; total: number };
  checks: Array<Record<string, unknown>>;
  restore_test: Record<string, unknown> | null;
  secrets: { total: number; verified: number; pending: number; items: Array<Record<string, unknown>> };
  integrity: Array<{ check_name: string; mismatch_count: number }>;
  storage_references: Array<{ check_name: string; missing_count: number }>;
  storage: Record<string, unknown>;
  history: Array<Record<string, unknown>>;
  restore_tests: Array<Record<string, unknown>>;
  docs: string[];
}

function normalizeIntegrity(rows: unknown): Array<{ check_name: string; mismatch_count: number }> {
  if (!Array.isArray(rows)) return [];
  return (rows as Array<Record<string, unknown>>).map((r) => ({
    check_name: String(r["check_name"] ?? ""),
    mismatch_count: Number(r["mismatch_count"] ?? 0) || 0,
  }));
}

function normalizeRefs(rows: unknown): Array<{ check_name: string; missing_count: number }> {
  if (!Array.isArray(rows)) return [];
  return (rows as Array<Record<string, unknown>>).map((r) => ({
    check_name: String(r["check_name"] ?? ""),
    missing_count: Number(r["missing_count"] ?? 0) || 0,
  }));
}

export async function buildBackupPayload(admin: SupabaseClient): Promise<BackupReadinessPayload> {
  const [readinessRes, historyRes, testsRes, secretsRes] = await Promise.all([
    admin.rpc("cf_backup_readiness"),
    admin
      .from("cf_backup_checks")
      .select(
        "id, check_kind, status, notes, evidence, responsible, frequency, retention_days, backup_source, checked_at, checked_by",
      )
      .order("checked_at", { ascending: false })
      .limit(80),
    admin
      .from("cf_backup_restore_tests")
      .select(
        "id, environment, status, restore_point_at, rto_minutes, rpo_minutes, notes, backup_source, destination_environment, integrity_result, problems, evidence, authorized_by, restored_counts, executed_at",
      )
      .order("executed_at", { ascending: false })
      .limit(20),
    admin
      .from("cf_backup_secret_registry")
      .select(
        "secret_name, purpose, storage_location, recovery_procedure, rotation_owner, status, last_verified_at, notes, updated_at",
      )
      .order("secret_name", { ascending: true })
      .limit(50),
  ]);

  const readiness = rec(readinessRes.data);
  const rawChecks = rec(readiness["checks"]);
  const checks: Array<Record<string, unknown>> = BACKUP_CHECK_KINDS.map((kind) => {
    const c = rec(rawChecks[kind]);
    const effective = String(c["effective_status"] ?? "not_confirmed");
    return {
      kind,
      label: BACKUP_KIND_LABEL[kind] ?? kind,
      required: REQUIRED_KINDS.includes(kind),
      status: String(c["status"] ?? "not_confirmed"),
      effective_status: effective,
      checked_at: c["checked_at"] ?? null,
      age_days: c["age_days"] ?? null,
      has_evidence: c["has_evidence"] === true,
      responsible: String(c["responsible"] ?? ""),
      frequency: String(c["frequency"] ?? ""),
      retention_days: c["retention_days"] ?? null,
      backup_source: String(c["backup_source"] ?? ""),
      notes: String(c["notes"] ?? ""),
    };
  });

  const restoreTest = readiness["restore_test"] ? rec(readiness["restore_test"]) : null;
  const secretsRaw = rec(readiness["secrets"]);
  const secretItems = ((secretsRes.data ?? []) as Array<Record<string, unknown>>).map((s) => ({
    secret_name: String(s["secret_name"] ?? ""),
    purpose: String(s["purpose"] ?? ""),
    storage_location: String(s["storage_location"] ?? ""),
    recovery_procedure: String(s["recovery_procedure"] ?? ""),
    rotation_owner: String(s["rotation_owner"] ?? ""),
    status: String(s["status"] ?? "not_verified"),
    last_verified_at: s["last_verified_at"] ?? null,
    notes: String(s["notes"] ?? ""),
    updated_at: s["updated_at"] ?? null,
  }));

  const integrity = normalizeIntegrity(readiness["integrity"]);
  const storageReferences = normalizeRefs(readiness["storage_references"]);
  const storage = rec(readiness["storage"]);

  const okCount = checks.filter((c) => c["effective_status"] === "ok").length;
  const failedCount = checks.filter((c) => c["effective_status"] === "failed").length;
  const pendingCount = checks.length - okCount - failedCount;
  const requiredOk = REQUIRED_KINDS.every(
    (k) => checks.find((c) => c["kind"] === k)?.["effective_status"] === "ok",
  );
  const restoreValid = restoreTest?.["valid"] === true;
  const integrityOk =
    integrity.length > 0 && integrity.every((i) => i.mismatch_count === 0);
  const refsOk =
    storageReferences.length > 0 && storageReferences.every((r) => r.missing_count === 0);
  const secretsPending = Number(secretsRaw["pending"] ?? secretItems.length) || 0;

  let overall: BackupReadinessPayload["overall"];
  if (failedCount > 0 || !integrityOk || !refsOk) overall = "blocked";
  else if (okCount === 0 && !restoreTest) overall = "unverified";
  else if (requiredOk && restoreValid && secretsPending === 0 && integrityOk && refsOk) overall = "ready";
  else overall = "attention";

  return {
    generated_at: new Date().toISOString(),
    overall,
    summary: { ok: okCount, pending: pendingCount, failed: failedCount, total: checks.length },
    checks,
    restore_test: restoreTest,
    secrets: {
      total: Number(secretsRaw["total"] ?? secretItems.length) || 0,
      verified: Number(secretsRaw["verified"] ?? 0) || 0,
      pending: secretsPending,
      items: secretItems,
    },
    integrity,
    storage_references: storageReferences,
    storage,
    history: ((historyRes.data ?? []) as Array<Record<string, unknown>>).map((h) => ({
      id: String(h["id"] ?? ""),
      check_kind: String(h["check_kind"] ?? ""),
      label: BACKUP_KIND_LABEL[String(h["check_kind"] ?? "")] ?? String(h["check_kind"] ?? ""),
      status: String(h["status"] ?? ""),
      notes: String(h["notes"] ?? ""),
      evidence: rec(h["evidence"]),
      responsible: String(h["responsible"] ?? ""),
      frequency: String(h["frequency"] ?? ""),
      retention_days: h["retention_days"] ?? null,
      backup_source: String(h["backup_source"] ?? ""),
      checked_at: h["checked_at"] ?? null,
    })),
    restore_tests: ((testsRes.data ?? []) as Array<Record<string, unknown>>).map((t) => ({
      id: String(t["id"] ?? ""),
      environment: String(t["environment"] ?? ""),
      destination_environment: String(t["destination_environment"] ?? ""),
      status: String(t["status"] ?? ""),
      restore_point_at: t["restore_point_at"] ?? null,
      rto_minutes: t["rto_minutes"] ?? null,
      rpo_minutes: t["rpo_minutes"] ?? null,
      backup_source: String(t["backup_source"] ?? ""),
      integrity_result: String(t["integrity_result"] ?? ""),
      problems: String(t["problems"] ?? ""),
      notes: String(t["notes"] ?? ""),
      evidence: rec(t["evidence"]),
      authorized_by: String(t["authorized_by"] ?? ""),
      restored_counts: rec(t["restored_counts"]),
      executed_at: t["executed_at"] ?? null,
    })),
    docs: ["docs/etapa45-backup-integridade-recuperacao.md", "docs/backup-e-recuperacao.md"],
  };
}

async function audit(
  admin: SupabaseClient,
  userId: string,
  action: string,
  details: Record<string, unknown>,
) {
  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: userId,
    action,
    details: cleanEvidence(details),
  });
}

export async function handleAdminBackup(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-backup";

  if (action === "central-backup" && req.method === "GET") {
    return jsonResponse(req, { data: await buildBackupPayload(admin), error: null });
  }

  if (action === "central-backup-check" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const kind = String(body["check_kind"] ?? "").trim();
    if (!(BACKUP_CHECK_KINDS as readonly string[]).includes(kind))
      throw new ResponseError("Tipo de conferência de backup inválido.", 400);
    const status = String(body["status"] ?? "pending");
    if (!(CHECK_STATUSES as readonly string[]).includes(status))
      throw new ResponseError("Situação da conferência inválida.", 400);
    const evidence = cleanEvidence(body["evidence"]);
    if (status === "ok" && Object.keys(evidence).length === 0)
      throw new ResponseError(
        "Para registrar uma conferência como OK é obrigatório informar a evidência (ex.: data/hora e referência do backup no painel do provedor).",
        400,
      );
    const retention = num(body["retention_days"]);
    const { error } = await admin.from("cf_backup_checks").insert({
      check_kind: kind,
      status,
      notes: cleanText(body["notes"], 1000),
      evidence,
      responsible: cleanText(body["responsible"], 160),
      frequency: cleanText(body["frequency"], 120),
      retention_days: retention,
      backup_source: cleanText(body["backup_source"], 200),
      checked_by: userId,
      checked_at: new Date().toISOString(),
    });
    if (error) throw new ResponseError("Não foi possível registrar a conferência de backup.", 500);
    await audit(admin, userId, "backup.check_recorded", { check_kind: kind, status });
    return jsonResponse(req, { data: await buildBackupPayload(admin), error: null });
  }

  if (action === "central-backup-restore-test" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const environment = String(body["environment"] ?? "separate");
    if (environment !== "separate")
      throw new ResponseError(
        "Testes de restauração só podem ser registrados em ambiente separado. Restauração em produção não é permitida por este painel.",
        400,
      );
    const status = String(body["status"] ?? "pending");
    if (!(RESTORE_STATUSES as readonly string[]).includes(status))
      throw new ResponseError("Situação do teste de restauração inválida.", 400);
    const evidence = cleanEvidence(body["evidence"]);
    if (status === "passed" && Object.keys(evidence).length === 0)
      throw new ResponseError(
        "Para aprovar um teste de restauração é obrigatório informar a evidência (origem do backup, ambiente de destino e resultado da integridade).",
        400,
      );
    const { error } = await admin.from("cf_backup_restore_tests").insert({
      environment: "separate",
      destination_environment: cleanText(body["destination_environment"], 160),
      status,
      restore_point_at: isoOrNull(body["restore_point_at"]),
      rto_minutes: num(body["rto_minutes"]),
      rpo_minutes: num(body["rpo_minutes"]),
      backup_source: cleanText(body["backup_source"], 200),
      integrity_result: cleanText(body["integrity_result"], 500),
      problems: cleanText(body["problems"], 1000),
      notes: cleanText(body["notes"], 1000),
      evidence,
      authorized_by: cleanText(body["authorized_by"], 160),
      restored_counts: cleanEvidence(body["restored_counts"]),
      executed_by: userId,
      executed_at: new Date().toISOString(),
    });
    if (error) throw new ResponseError("Não foi possível registrar o teste de restauração.", 500);
    await audit(admin, userId, "backup.restore_test_recorded", {
      status,
      environment: "separate",
      rto_minutes: num(body["rto_minutes"]),
      rpo_minutes: num(body["rpo_minutes"]),
    });
    return jsonResponse(req, { data: await buildBackupPayload(admin), error: null });
  }

  if (action === "central-backup-secret-verify" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const secretName = String(body["secret_name"] ?? "").trim().slice(0, 120);
    if (!secretName) throw new ResponseError("Informe o segredo a verificar.", 400);
    const status = String(body["status"] ?? "verified");
    if (!(SECRET_STATUSES as readonly string[]).includes(status))
      throw new ResponseError("Situação do segredo inválida.", 400);
    const { error } = await admin
      .from("cf_backup_secret_registry")
      .update({
        status,
        notes: cleanText(body["notes"], 600),
        last_verified_at: status === "verified" ? new Date().toISOString() : null,
        verified_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("secret_name", secretName);
    if (error) throw new ResponseError("Não foi possível atualizar a verificação do segredo.", 500);
    await audit(admin, userId, "backup.secret_verified", { secret_name: secretName, status });
    return jsonResponse(req, { data: await buildBackupPayload(admin), error: null });
  }

  if (action === "central-backup-integrity-run" && req.method === "POST") {
    const [integrityRes, refsRes] = await Promise.all([
      admin.rpc("cf_backup_integrity_checks"),
      admin.rpc("cf_backup_reference_integrity"),
    ]);
    if (integrityRes.error)
      throw new ResponseError(
        `Não foi possível executar a verificação de integridade: ${sanitizeErrorText(integrityRes.error.message)}`,
        500,
      );
    const integrity = normalizeIntegrity(integrityRes.data);
    const refs = refsRes.error ? [] : normalizeRefs(refsRes.data);
    const mismatches = integrity.reduce((acc, i) => acc + i.mismatch_count, 0);
    const missing = refs.reduce((acc, r) => acc + r.missing_count, 0);
    const ok = mismatches === 0 && missing === 0 && !refsRes.error;
    const evidence = {
      checks_executed: integrity.length,
      mismatches,
      storage_reference_checks: refs.length,
      missing_objects: missing,
      reference_check_error: refsRes.error ? sanitizeErrorText(refsRes.error.message) : "",
    };
    await admin.from("cf_backup_checks").insert({
      check_kind: "integrity",
      status: ok ? "ok" : "failed",
      notes: ok
        ? "Verificação automática de integridade e referências de arquivos sem divergências."
        : "Verificação automática encontrou divergências de vínculo ou arquivos ausentes no Storage.",
      evidence,
      responsible: "Verificação automática (administrador global)",
      checked_by: userId,
      checked_at: new Date().toISOString(),
    });
    await admin.from("cf_controlled_test_runs").insert({
      test_key: "backup_integrity_check",
      area: "Backup",
      status: ok ? "approved" : "reproved",
      detail: ok
        ? `${integrity.length} verificação(ões) de integridade e ${refs.length} de referências de arquivos sem divergências.`
        : `${mismatches} divergência(s) de vínculo e ${missing} arquivo(s) ausente(s) no Storage.`,
      evidence,
      executed_by: userId,
    });
    await audit(admin, userId, "backup.integrity_run", evidence);
    return jsonResponse(req, { data: await buildBackupPayload(admin), error: null });
  }

  if (action === "central-backup-inventory" && req.method === "POST") {
    const [invRes, healthRes] = await Promise.all([
      admin.rpc("cf_storage_inventory"),
      admin.rpc("cf_backup_health"),
    ]);
    if (invRes.error)
      throw new ResponseError(
        `Não foi possível inventariar o Storage: ${sanitizeErrorText(invRes.error.message)}`,
        500,
      );
    await audit(admin, userId, "backup.inventory_run", { storage_ok: true, health_ok: !healthRes.error });
    return jsonResponse(req, {
      data: {
        storage: rec(invRes.data),
        inventory: rec(healthRes.data),
        generated_at: new Date().toISOString(),
      },
      error: null,
    });
  }

  return jsonResponse(req, { data: null, error: "Recurso de backup não encontrado." }, 404);
}
