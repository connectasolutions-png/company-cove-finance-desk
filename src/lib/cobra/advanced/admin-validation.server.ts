import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { buildValidationItems, summarizeValidation } from "./validation-checks.server";
import {
  backupIntegrityCheck,
  cronAuthCheck,
  domainResolutionCheck,
  evolutionConfigCheck,
  evolutionControlledSend,
  mpCredentialsCheck,
  mpSignatureSelfTest,
  type ControlledTestResult,
} from "./validation-tests.server";
import { isValidationStatus } from "./validation-types";

/**
 * Etapa 39 — Validação de produção e testes controlados (somente administrador global).
 * Nunca executa pagamentos reais, nunca envia mensagens a clientes reais, nunca altera DNS/SSL.
 */

const MANUAL_TEST_KEYS = [
  "ci_typecheck",
  "ci_lint",
  "ci_build",
  "ci_vitest",
  "ci_routes",
  "ci_auth",
  "ci_authz",
  "ci_tenant_isolation",
  "mp_sandbox_pix",
  "mp_webhook_flows",
];

async function recordTest(
  admin: SupabaseClient,
  userId: string,
  result: ControlledTestResult,
  workspaceId: string | null = null,
) {
  await admin.from("cf_controlled_test_runs").insert({
    test_key: result.test_key,
    area: result.area,
    workspace_id: workspaceId,
    status: result.status,
    detail: result.detail.slice(0, 1000),
    evidence: result.evidence,
    executed_by: userId,
  });
}

async function loadPayload(admin: SupabaseClient) {
  const [items, testsRes, recipientsRes, runsRes] = await Promise.all([
    buildValidationItems(admin),
    admin
      .from("cf_controlled_test_runs")
      .select("id, test_key, area, status, detail, evidence, executed_at")
      .order("executed_at", { ascending: false })
      .limit(40),
    admin
      .from("cf_test_recipients")
      .select("id, workspace_id, phone, label, consent_confirmed, active, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("cf_prod_validation_runs")
      .select("id, overall_status, summary, executed_at")
      .order("executed_at", { ascending: false })
      .limit(10),
  ]);
  return {
    generated_at: new Date().toISOString(),
    items,
    summary: summarizeValidation(items),
    tests: testsRes.data ?? [],
    recipients: recipientsRes.data ?? [],
    runs: runsRes.data ?? [],
  };
}

export async function handleAdminValidation(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-validation";

  if (req.method === "GET" && action === "central-validation") {
    return jsonResponse(req, { data: await loadPayload(admin), error: null });
  }

  if (req.method === "POST" && action === "central-validation-run") {
    const results: ControlledTestResult[] = [];
    results.push(await mpSignatureSelfTest());
    results.push(await mpCredentialsCheck(admin));
    results.push(await evolutionConfigCheck(admin));
    results.push(await cronAuthCheck());
    results.push(await backupIntegrityCheck(admin));
    for (const r of results) await recordTest(admin, userId, r);

    const items = await buildValidationItems(admin);
    const summary = summarizeValidation(items);
    const { data: run } = await admin
      .from("cf_prod_validation_runs")
      .insert({
        scope: "platform",
        environment: process.env["NODE_ENV"] ?? "unknown",
        overall_status: summary.overall,
        summary,
        executed_by: userId,
      })
      .select("id")
      .single();
    if (run?.id) {
      const rows = items.map((i) => ({
        run_id: run.id,
        item_key: i.key,
        area: i.area,
        label: i.label,
        status: i.status,
        blocking: i.blocking,
        detail: i.detail.slice(0, 1000),
        evidence: i.evidence,
      }));
      if (rows.length) await admin.from("cf_prod_validation_items").insert(rows);
    }
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "validation.run",
      details: { overall: summary.overall, tests: results.map((r) => ({ key: r.test_key, status: r.status })) },
    });
    return jsonResponse(req, { data: await loadPayload(admin), error: null });
  }

  if (req.method === "POST" && action === "central-validation-test") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const testKey = String(body["test_key"] ?? "").trim();
    if (!MANUAL_TEST_KEYS.includes(testKey)) throw new ResponseError("Teste inválido.", 400);
    const status = isValidationStatus(body["status"]) ? body["status"] : "not_tested";
    const detail = String(body["detail"] ?? "").slice(0, 1000);
    const evidence = (body["evidence"] && typeof body["evidence"] === "object"
      ? body["evidence"]
      : {}) as Record<string, unknown>;
    await recordTest(admin, userId, {
      test_key: testKey,
      area: testKey.startsWith("ci_") ? "Validação técnica" : "Mercado Pago",
      status,
      detail,
      evidence,
    });
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "validation.test_recorded",
      details: { test_key: testKey, status },
    });
    return jsonResponse(req, { data: await loadPayload(admin), error: null });
  }

  if (req.method === "POST" && action === "central-validation-domain") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const domain = String(body["domain"] ?? "").trim().toLowerCase().slice(0, 253);
    if (!domain) throw new ResponseError("Informe o domínio a verificar.", 400);
    const result = await domainResolutionCheck(admin, domain);
    await recordTest(admin, userId, result);
    return jsonResponse(req, { data: await loadPayload(admin), error: null });
  }

  if (req.method === "POST" && action === "central-validation-recipient") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const workspaceId = String(body["workspace_id"] ?? "").trim();
    const phone = String(body["phone"] ?? "").replace(/\D/g, "");
    if (!workspaceId || phone.length < 10) throw new ResponseError("Informe empresa e telefone válidos.", 400);
    if (body["remove"] === true) {
      await admin.from("cf_test_recipients").delete().eq("workspace_id", workspaceId).eq("phone", phone);
    } else {
      const { error } = await admin.from("cf_test_recipients").upsert(
        {
          workspace_id: workspaceId,
          phone,
          label: String(body["label"] ?? "").slice(0, 120),
          consent_confirmed: body["consent_confirmed"] === true,
          active: true,
          authorized_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id,phone" },
      );
      if (error) throw new ResponseError("Não foi possível salvar o destinatário de teste.", 500);
    }
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "validation.test_recipient",
      details: { workspace_id: workspaceId, phone_last4: phone.slice(-4), removed: body["remove"] === true },
    });
    return jsonResponse(req, { data: await loadPayload(admin), error: null });
  }

  if (req.method === "POST" && action === "central-validation-send") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const workspaceId = String(body["workspace_id"] ?? "").trim();
    const phone = String(body["phone"] ?? "").replace(/\D/g, "");
    if (!workspaceId || phone.length < 10) throw new ResponseError("Informe empresa e telefone válidos.", 400);
    const result = await evolutionControlledSend({ admin, workspaceId, phone });
    await recordTest(admin, userId, result, workspaceId);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "validation.evolution_send_test",
      details: { workspace_id: workspaceId, phone_last4: phone.slice(-4), status: result.status },
    });
    return jsonResponse(req, { data: await loadPayload(admin), error: null });
  }

  throw new ResponseError("Operação de validação inválida.", 400);
}
