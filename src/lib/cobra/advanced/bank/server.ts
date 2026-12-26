import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import type { AdvCtx } from "../context";
import {
  movementFingerprint,
  parseStatement,
  type ParsedMovement,
} from "./parsers";
import { detectDuplicates, suggestMatches, summarizeDivergences, type ChargeForMatch, type MovementForMatch } from "./reconcile";
import { sha256Hex } from "../../crypto.server";

async function logHistory(
  ctx: AdvCtx,
  movementId: string,
  chargeId: string | null,
  action: string,
  previousStatus: string,
  newStatus: string,
  reason: string,
) {
  await ctx.admin.from("cf_bank_reconciliation_history").insert({
    workspace_id: ctx.auth.workspaceId,
    movement_id: movementId,
    charge_id: chargeId,
    action,
    previous_status: previousStatus,
    new_status: newStatus,
    reason: reason.slice(0, 400),
    actor_user_id: ctx.auth.userId,
  });
}

/**
 * Fase 55 — Conciliação bancária: contas, importação (CSV/OFX/CNAB), movimentações,
 * conciliação automática e manual com justificativa e auditoria, indicadores e relatórios.
 */

async function audit(
  ctx: AdvCtx,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown>,
) {
  await ctx.admin.from("cf_audit_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    actor_user_id: ctx.auth.userId,
    action,
    entity_type: entity,
    entity_id: entityId ?? "",
    metadata: details,
  });
}

function toInt(value: unknown, fallback = 0): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

async function loadAccounts(ctx: AdvCtx) {
  const { data } = await ctx.admin
    .from("cf_bank_accounts")
    .select("*")
    .eq("workspace_id", ctx.auth.workspaceId)
    .order("created_at", { ascending: true });
  return (data ?? []) as Array<Record<string, unknown>>;
}

async function buildSummary(ctx: AdvCtx, accountId?: string) {
  let q = ctx.admin
    .from("cf_bank_movements")
    .select("bank_account_id, amount_cents, direction, kind, status, movement_date")
    .eq("workspace_id", ctx.auth.workspaceId)
    .limit(5000);
  if (accountId) q = q.eq("bank_account_id", accountId);
  const { data } = await q;
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const accounts = await loadAccounts(ctx);
  const initialByAccount = new Map<string, number>();
  for (const a of accounts) initialByAccount.set(String(a["id"]), toInt(a["initial_balance_cents"]));
  let importedBalance = 0;
  let received = 0;
  let reconciled = 0;
  let pending = 0;
  let divergent = 0;
  let fees = 0;
  let refunds = 0;
  let unidentified = 0;
  let duplicates = 0;
  for (const r of rows) {
    const amount = toInt(r["amount_cents"]);
    const credit = r["direction"] === "credit";
    importedBalance += credit ? amount : -amount;
    if (credit) received += amount;
    if (["auto_matched", "manual_matched"].includes(String(r["status"]))) reconciled += amount;
    if (r["status"] === "pending") pending += amount;
    if (r["status"] === "divergent") divergent += amount;
    if (r["status"] === "unidentified") unidentified += amount;
    if (r["status"] === "duplicate") duplicates += 1;
    if (r["kind"] === "fee") fees += amount;
    if (r["kind"] === "refund") refunds += amount;
  }
  const initialTotal = accounts.reduce((s, a) => s + toInt(a["initial_balance_cents"]), 0);
  return {
    accounts_count: accounts.length,
    initial_balance_cents: initialTotal,
    imported_balance_cents: initialTotal + importedBalance,
    received_cents: received,
    reconciled_cents: reconciled,
    pending_cents: pending,
    divergent_cents: divergent,
    fees_cents: fees,
    refunds_cents: refunds,
    unidentified_count: unidentified,
    duplicate_count: duplicates,
    movements_count: rows.length,
  };
}

/**
 * Etapa 61 — Pré-visualização da importação: identifica banco, layout e finalidade,
 * valida estrutura, aponta duplicidades e transações já conciliadas antes de gravar.
 * Nada é importado nesta etapa; o resultado fica em cf_bank_import_previews.
 */
async function previewStatement(ctx: AdvCtx): Promise<Response> {
  const { body, admin, auth } = ctx;
  const accountId = String(body.bank_account_id ?? "").trim();
  if (!accountId) throw new ResponseError("Selecione a conta bancária.", 400);
  const { data: account } = await admin
    .from("cf_bank_accounts")
    .select("id, name")
    .eq("id", accountId)
    .eq("workspace_id", auth.workspaceId)
    .maybeSingle();
  if (!account) throw new ResponseError("Conta bancária não encontrada.", 404);
  const content = String(body.content ?? "");
  if (content.trim().length < 10) throw new ResponseError("Envie o conteúdo do arquivo (CSV, OFX ou CNAB).", 400);
  if (content.length > 4_000_000) throw new ResponseError("Arquivo acima de 4 MB. Divida o arquivo em partes.", 413);
  const parsed = parseStatement(content, String(body.format ?? ""));
  const fileHash = await sha256Hex(`${accountId}:${content}`);
  const { data: priorStatement } = await admin
    .from("cf_bank_statements")
    .select("id, created_at")
    .eq("workspace_id", auth.workspaceId)
    .eq("bank_account_id", accountId)
    .eq("file_hash", fileHash)
    .maybeSingle();
  const fingerprints = parsed.movements.map((m) => movementFingerprint(accountId, m));
  let existingCount = 0;
  let reconciledCount = 0;
  if (fingerprints.length > 0) {
    const { data: existing } = await admin
      .from("cf_bank_movements")
      .select("fingerprint, status")
      .eq("workspace_id", auth.workspaceId)
      .eq("bank_account_id", accountId)
      .in("fingerprint", fingerprints.slice(0, 500));
    const rows = (existing ?? []) as Array<Record<string, unknown>>;
    existingCount = rows.length;
    reconciledCount = rows.filter((r) => ["matched", "manual", "ignored"].includes(String(r["status"] ?? ""))).length;
  }
  const nowIso = new Date().toISOString();
  const { data: preview, error } = await admin
    .from("cf_bank_import_previews")
    .insert({
      workspace_id: auth.workspaceId,
      bank_account_id: accountId,
      filename: String(body.file_name ?? "").slice(0, 160),
      file_hash: fileHash,
      format: parsed.format,
      layout: parsed.layout ?? "",
      bank_code: parsed.bank_code ?? "",
      bank_name: parsed.bank_name ?? "",
      purpose: parsed.purpose ?? "extrato",
      total_lines: parsed.movements.length + parsed.errors.length,
      valid_count: parsed.movements.length,
      rejected_count: parsed.errors.length,
      duplicate_count: existingCount,
      already_reconciled_count: reconciledCount,
      movements: parsed.movements.slice(0, 300).map((m) => ({
        date: m.date,
        amount_cents: m.amount_cents,
        direction: m.direction,
        kind: m.kind,
        description: m.description.slice(0, 160),
        document: m.document,
        end_to_end_id: m.end_to_end_id ?? "",
        nosso_numero: m.nosso_numero ?? "",
        barcode: m.barcode ?? "",
        charge_reference: m.charge_reference ?? "",
      })),
      line_errors: (parsed.line_errors ?? []).slice(0, 200),
      status: "preview",
      created_by: auth.userId,
    })
    .select("id")
    .single();
  if (error || !preview) throw new ResponseError("Erro ao registrar a pré-visualização.", 500);
  return jsonResponse(ctx.req, {
    data: {
      preview_id: preview.id,
      format: parsed.format,
      layout: parsed.layout ?? null,
      bank_code: parsed.bank_code ?? "",
      bank_name: parsed.bank_name ?? "",
      purpose: parsed.purpose ?? "extrato",
      total: parsed.movements.length,
      valid: parsed.movements.length,
      rejected: parsed.errors.length,
      duplicates: existingCount,
      already_reconciled: reconciledCount,
      already_imported: Boolean(priorStatement),
      errors: parsed.errors.slice(0, 20),
      line_errors: (parsed.line_errors ?? []).slice(0, 50),
      movements: parsed.movements.slice(0, 100).map((m) => ({
        date: m.date,
        amount_cents: m.amount_cents,
        direction: m.direction,
        kind: m.kind,
        description: m.description.slice(0, 160),
      })),
      created_at: nowIso,
    },
    error: null,
  });
}

async function importStatement(ctx: AdvCtx): Promise<Response> {
  const { body, admin, auth } = ctx;
  const accountId = String(body.bank_account_id ?? "").trim();
  if (!accountId) throw new ResponseError("Selecione a conta bancária.", 400);
  const { data: account } = await admin
    .from("cf_bank_accounts")
    .select("id, name")
    .eq("id", accountId)
    .eq("workspace_id", auth.workspaceId)
    .maybeSingle();
  if (!account) throw new ResponseError("Conta bancária não encontrada.", 404);
  const content = String(body.content ?? "");
  if (content.trim().length < 10) throw new ResponseError("Envie o conteúdo do extrato (CSV, OFX ou CNAB).", 400);
  if (content.length > 4_000_000) throw new ResponseError("Arquivo acima de 4 MB. Divida o extrato em partes.", 413);
  const parsed = parseStatement(content, String(body.format ?? ""));
  if (parsed.movements.length === 0) {
    throw new ResponseError(
      `Nenhuma movimentação reconhecida no arquivo. ${parsed.errors.slice(0, 3).join(" ")}`.trim(),
      422,
    );
  }
  // Etapa 59 — idempotência por arquivo: o mesmo conteúdo não é importado duas vezes na conta.
  const fileHash = await sha256Hex(`${accountId}:${content}`);
  const { data: prior } = await admin
    .from("cf_bank_statements")
    .select("id, imported_rows, duplicate_rows, created_at")
    .eq("workspace_id", auth.workspaceId)
    .eq("bank_account_id", accountId)
    .eq("file_hash", fileHash)
    .maybeSingle();
  if (prior) {
    return jsonResponse(ctx.req, {
      data: {
        statement_id: prior.id,
        format: parsed.format,
        layout: parsed.layout ?? null,
        bank_code: parsed.bank_code ?? "",
        bank_name: parsed.bank_name ?? "",
        purpose: parsed.purpose ?? "extrato",
        total: parsed.movements.length,
        imported: 0,
        duplicates: parsed.movements.length,
        errors: [],
        line_errors: [],
        already_imported: true,
      },
      error: null,
    });
  }
  const dates = parsed.movements.map((m) => m.date).sort();
  const { data: statement, error: stErr } = await admin
    .from("cf_bank_statements")
    .insert({
      workspace_id: auth.workspaceId,
      bank_account_id: accountId,
      source: parsed.format,
      file_name: String(body.file_name ?? "").slice(0, 160),
      period_start: dates[0] ?? null,
      period_end: dates[dates.length - 1] ?? null,
      total_rows: parsed.movements.length,
      status: parsed.errors.length > 0 ? "partial" : "processed",
      error: parsed.errors.slice(0, 5).join(" | ").slice(0, 500),
      bank_code: parsed.bank_code ?? "",
      bank_name: parsed.bank_name ?? "",
      file_purpose: parsed.purpose ?? "extrato",
      layout: parsed.layout ?? "",
      line_errors: (parsed.line_errors ?? []).slice(0, 200),
      file_hash: fileHash,
      created_by: auth.userId,
    })
    .select("id")
    .single();
  if (stErr || !statement) throw new ResponseError("Erro ao registrar o lote de importação.", 500);

  const rows = parsed.movements.map((m: ParsedMovement) => ({
    workspace_id: auth.workspaceId,
    bank_account_id: accountId,
    statement_id: statement.id,
    fingerprint: movementFingerprint(accountId, m),
    external_id: m.external_id,
    movement_date: m.date,
    amount_cents: m.amount_cents,
    direction: m.direction,
    kind: m.kind,
    description: m.description,
    document: m.document,
    bank_reference: m.bank_reference,
    balance_after_cents: m.balance_after_cents,
    status: "pending",
    raw: m.raw,
    end_to_end_id: m.end_to_end_id ?? "",
    nosso_numero: m.nosso_numero ?? "",
    barcode: m.barcode ?? "",
    charge_reference: m.charge_reference ?? "",
  }));
  let imported = 0;
  let duplicates = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const { data: inserted, error } = await admin
      .from("cf_bank_movements")
      .upsert(chunk, { onConflict: "workspace_id,bank_account_id,fingerprint", ignoreDuplicates: true })
      .select("id");
    if (error) {
      await admin
        .from("cf_bank_statements")
        .update({ status: "failed", error: error.message.slice(0, 500) })
        .eq("id", statement.id);
      throw new ResponseError("Erro ao importar movimentações.", 500);
    }
    imported += inserted?.length ?? 0;
  }
  duplicates = rows.length - imported;
  await admin
    .from("cf_bank_statements")
    .update({ imported_rows: imported, duplicate_rows: duplicates, error_rows: parsed.errors.length })
    .eq("id", statement.id);
  await audit(ctx, "bank.statement.import", "cf_bank_statements", String(statement.id), {
    format: parsed.format,
    layout: parsed.layout ?? null,
    total: rows.length,
    imported,
    duplicates,
  });
  // Etapa 61 — marca a pré-visualização correspondente como importada (quando informada).
  const previewId = String(body.preview_id ?? "").trim();
  if (previewId) {
    await admin
      .from("cf_bank_import_previews")
      .update({ status: "imported", imported_statement_id: statement.id, imported_at: new Date().toISOString() })
      .eq("id", previewId)
      .eq("workspace_id", auth.workspaceId);
  }
  return jsonResponse(ctx.req, {
    data: {
      statement_id: statement.id,
      format: parsed.format,
      layout: parsed.layout ?? null,
      bank_code: parsed.bank_code ?? "",
      bank_name: parsed.bank_name ?? "",
      purpose: parsed.purpose ?? "extrato",
      total: rows.length,
      imported,
      duplicates,
      errors: parsed.errors.slice(0, 20),
      line_errors: (parsed.line_errors ?? []).slice(0, 50),
    },
    error: null,
  });
}

async function autoReconcile(ctx: AdvCtx): Promise<Response> {
  const { admin, auth, body } = ctx;
  const accountId = String(body.bank_account_id ?? "").trim();
  let mq = admin
    .from("cf_bank_movements")
    .select("id, movement_date, amount_cents, direction, description, document, kind, end_to_end_id, nosso_numero, barcode, charge_reference, bank_reference")
    .eq("workspace_id", auth.workspaceId)
    .eq("status", "pending")
    .limit(2000);
  if (accountId) mq = mq.eq("bank_account_id", accountId);
  const [{ data: movements }, { data: charges }] = await Promise.all([
    mq,
    admin
      .from("cf_charges")
      .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, cf_clients(name, cpf_masked)")
      .eq("workspace_id", auth.workspaceId)
      .in("status", ["pending", "overdue"])
      .limit(2000),
  ]);
  const chargeRows: ChargeForMatch[] = ((charges ?? []) as Array<Record<string, unknown>>).map((c) => {
    const client = (c["cf_clients"] ?? {}) as Record<string, unknown>;
    return {
      id: String(c["id"]),
      charge_code: String(c["charge_code"] ?? ""),
      title: String(c["title"] ?? ""),
      amount_cents: toInt(c["amount_cents"]),
      paid_amount_cents: toInt(c["paid_amount_cents"]),
      due_date: String(c["due_date"] ?? ""),
      status: String(c["status"] ?? ""),
      client_name: String(client["name"] ?? ""),
      client_document: String(client["cpf_masked"] ?? ""),
    };
  });
  const movementRows: MovementForMatch[] = ((movements ?? []) as Array<Record<string, unknown>>).map((m) => ({
    id: String(m["id"]),
    movement_date: String(m["movement_date"] ?? ""),
    amount_cents: toInt(m["amount_cents"]),
    direction: m["direction"] === "debit" ? "debit" : "credit",
    description: String(m["description"] ?? ""),
    document: String(m["document"] ?? ""),
    kind: String(m["kind"] ?? "other"),
    end_to_end_id: String(m["end_to_end_id"] ?? ""),
    nosso_numero: String(m["nosso_numero"] ?? ""),
    barcode: String(m["barcode"] ?? ""),
    charge_reference: String(m["charge_reference"] ?? ""),
    bank_reference: String(m["bank_reference"] ?? ""),
  }));
  const suggestions = suggestMatches(movementRows, chargeRows);
  const dupes = detectDuplicates(movementRows);
  let linked = 0;
  for (const s of suggestions) {
    const { data: updated } = await admin
      .from("cf_bank_movements")
      .update({
        status: "auto_matched",
        matched_charge_id: s.charge_id,
        match_confidence: s.confidence,
        match_reason: s.reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", s.movement_id)
      .eq("workspace_id", auth.workspaceId)
      .eq("status", "pending")
      .select("id");
    if (updated && updated.length > 0) {
      linked += 1;
      await logHistory(ctx, s.movement_id, s.charge_id, "auto_match", "pending", "auto_matched", s.reason);
    }
  }
  if (dupes.length > 0) {
    await admin
      .from("cf_bank_movements")
      .update({ status: "duplicate", match_reason: "Possível duplicidade no extrato" })
      .in("id", dupes)
      .eq("workspace_id", auth.workspaceId)
      .eq("status", "pending");
  }
  // Movimentações de crédito sem qualquer correspondência ficam como não identificadas.
  const matchedIds = new Set(suggestions.map((s) => s.movement_id));
  const unidentified = movementRows
    .filter((m) => m.direction === "credit" && !matchedIds.has(m.id) && !dupes.includes(m.id))
    .map((m) => m.id);
  if (unidentified.length > 0) {
    await admin
      .from("cf_bank_movements")
      .update({ status: "unidentified", match_reason: "Sem cobrança correspondente confiável" })
      .in("id", unidentified.slice(0, 500))
      .eq("workspace_id", auth.workspaceId)
      .eq("status", "pending");
  }
  await audit(ctx, "bank.reconcile.auto", "cf_bank_movements", null, {
    linked,
    suggestions: suggestions.length,
    duplicates: dupes.length,
    unidentified: unidentified.length,
  });
  return jsonResponse(ctx.req, {
    data: {
      linked,
      suggestions: suggestions.length,
      duplicates: dupes.length,
      unidentified: unidentified.length,
      remaining_pending: Math.max(0, movementRows.length - linked - dupes.length - unidentified.length),
    },
    error: null,
  });
}

async function manualMatch(ctx: AdvCtx): Promise<Response> {
  const { admin, auth, body } = ctx;
  const movementId = String(body.movement_id ?? "").trim();
  const chargeId = String(body.charge_id ?? "").trim();
  const justification = String(body.justification ?? "").trim();
  if (!movementId || !chargeId) throw new ResponseError("Informe a movimentação e a cobrança.", 400);
  if (justification.length < 10) {
    throw new ResponseError("A conciliação manual exige justificativa com pelo menos 10 caracteres.", 400);
  }
  const [{ data: movement }, { data: charge }] = await Promise.all([
    admin
      .from("cf_bank_movements")
      .select("id, amount_cents, direction, status, matched_charge_id")
      .eq("id", movementId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle(),
    admin
      .from("cf_charges")
      .select("id, charge_code, amount_cents, paid_amount_cents, status")
      .eq("id", chargeId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle(),
  ]);
  if (!movement) throw new ResponseError("Movimentação não encontrada.", 404);
  if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);
  if (movement.direction !== "credit") throw new ResponseError("Somente créditos podem ser conciliados com cobranças.", 400);
  const open = Math.max(0, toInt(charge.amount_cents) - toInt(charge.paid_amount_cents));
  const diff = toInt(movement.amount_cents) - open;
  const status = diff === 0 ? "manual_matched" : "divergent";
  const { error } = await admin
    .from("cf_bank_movements")
    .update({
      status,
      matched_charge_id: chargeId,
      match_confidence: 100,
      match_reason: `Manual: ${justification}`.slice(0, 400),
      reconciled_at: new Date().toISOString(),
      reconciled_by: auth.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", movementId)
    .eq("workspace_id", auth.workspaceId);
  if (error) throw new ResponseError("Erro ao conciliar manualmente.", 500);
  await logHistory(ctx, movementId, chargeId, "manual_match", String(movement.status ?? "pending"), status, justification);
  await audit(ctx, "bank.reconcile.manual", "cf_bank_movements", movementId, {
    charge_id: chargeId,
    charge_code: charge.charge_code,
    justification,
    difference_cents: diff,
    status,
  });
  // Etapa 60 — evento de saída: recebimento conciliado.
  try {
    const payload = {
      id: movementId,
      movement_id: movementId,
      charge_id: chargeId,
      charge_code: String(charge.charge_code ?? ""),
      amount_cents: toInt(movement.amount_cents),
      difference_cents: diff,
      status,
    };
    const { dispatchWorkspaceWebhook } = await import("../webhooks.server");
    await dispatchWorkspaceWebhook({
      admin,
      workspaceId: auth.workspaceId,
      event: "bank.reconciled",
      dedupeKey: `bank.reconciled:${movementId}`,
      data: payload,
    });
    const { dispatchIntegrationEvent } = await import("../integrations/dispatch.server");
    await dispatchIntegrationEvent(admin, auth.workspaceId, "bank.divergence", payload);
  } catch {
    // best-effort
  }
  return jsonResponse(ctx.req, {
    data: { matched: true, status, difference_cents: diff },
    error: null,
  });
}

async function handleBankInner(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body, id } = ctx;
  const isRead = req.method === "GET";
  assertCan(ctx.access, "finance", isRead ? "view" : "edit");

  if (isRead && action === "summary") {
    const accountId = url.searchParams.get("bank_account_id") ?? undefined;
    return jsonResponse(req, { data: await buildSummary(ctx, accountId), error: null });
  }

  if (isRead && action === "movements") {
    const status = url.searchParams.get("status") ?? "";
    const accountId = url.searchParams.get("bank_account_id") ?? "";
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    let q = admin
      .from("cf_bank_movements")
      .select("*, cf_bank_accounts(name, bank_name)")
      .eq("workspace_id", auth.workspaceId)
      .order("movement_date", { ascending: false })
      .limit(300);
    if (status) q = q.eq("status", status);
    if (accountId) q = q.eq("bank_account_id", accountId);
    if (from) q = q.gte("movement_date", from);
    if (to) q = q.lte("movement_date", to);
    const { data } = await q;
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (isRead && action === "statements") {
    const { data } = await admin
      .from("cf_bank_statements")
      .select("*, cf_bank_accounts(name)")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(60);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  // Etapa 61 — histórico de arquivos importados e pré-visualizações.
  if (isRead && action === "imports") {
    const { data } = await admin
      .from("cf_bank_import_previews")
      .select("id, filename, format, layout, bank_code, bank_name, purpose, total_lines, valid_count, rejected_count, duplicate_count, already_reconciled_count, status, created_at, imported_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(60);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (isRead) {
    const [accounts, summary, statements] = await Promise.all([
      loadAccounts(ctx),
      buildSummary(ctx),
      admin
        .from("cf_bank_statements")
        .select("id, bank_account_id, source, file_name, period_start, period_end, total_rows, imported_rows, duplicate_rows, error_rows, status, created_at")
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);
    return jsonResponse(req, {
      data: { accounts, summary, statements: statements.data ?? [] },
      error: null,
    });
  }

  if (req.method === "POST" && action === "create-account") {
    const name = String(body.name ?? "").trim();
    if (name.length < 2) throw new ResponseError("Informe o nome da conta.", 400);
    const { data, error } = await admin
      .from("cf_bank_accounts")
      .insert({
        workspace_id: auth.workspaceId,
        name: name.slice(0, 120),
        bank_name: String(body.bank_name ?? "").trim().slice(0, 80),
        bank_code: String(body.bank_code ?? "").trim().slice(0, 10),
        agency: String(body.agency ?? "").trim().slice(0, 20),
        account_number: String(body.account_number ?? "").trim().slice(0, 30),
        account_type: ["checking", "savings", "payment", "digital"].includes(String(body.account_type))
          ? String(body.account_type)
          : "checking",
        initial_balance_cents: toInt(body.initial_balance_cents),
        initial_balance_date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.initial_balance_date ?? ""))
          ? String(body.initial_balance_date)
          : new Date().toISOString().slice(0, 10),
        notes: String(body.notes ?? "").slice(0, 400),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Erro ao cadastrar conta bancária.", 500);
    await audit(ctx, "bank.account.create", "cf_bank_accounts", String(data.id), { name });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "PATCH" && id) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.name === "string") patch.name = body.name.trim().slice(0, 120);
    if (typeof body.bank_name === "string") patch.bank_name = body.bank_name.trim().slice(0, 80);
    if (typeof body.agency === "string") patch.agency = body.agency.trim().slice(0, 20);
    if (typeof body.account_number === "string") patch.account_number = body.account_number.trim().slice(0, 30);
    if (body.initial_balance_cents !== undefined) patch.initial_balance_cents = toInt(body.initial_balance_cents);
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
    if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 400);
    const { data, error } = await admin
      .from("cf_bank_accounts")
      .update(patch)
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Conta bancária não encontrada.", 404);
    await audit(ctx, "bank.account.update", "cf_bank_accounts", id, patch);
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && action === "preview") return previewStatement(ctx);
  if (req.method === "POST" && action === "import") return importStatement(ctx);
  if (req.method === "POST" && action === "auto-reconcile") return autoReconcile(ctx);
  if (req.method === "POST" && action === "manual-match") return manualMatch(ctx);

  if (req.method === "POST" && action === "unmatch") {
    const movementId = String(body.movement_id ?? "").trim();
    const { data, error } = await admin
      .from("cf_bank_movements")
      .update({
        status: "pending",
        matched_charge_id: null,
        matched_transaction_id: null,
        match_confidence: 0,
        match_reason: "",
        reconciled_at: null,
        reconciled_by: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", movementId)
      .eq("workspace_id", auth.workspaceId)
      .select("id")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Movimentação não encontrada.", 404);
    await logHistory(ctx, movementId, null, "unmatch", "matched", "pending", "Vínculo removido manualmente");
    await audit(ctx, "bank.reconcile.unmatch", "cf_bank_movements", movementId, {});
    return jsonResponse(req, { data: { unlinked: true }, error: null });
  }

  if (isRead && action === "history") {
    const movementId = url.searchParams.get("movement_id") ?? "";
    let hq = admin
      .from("cf_bank_reconciliation_history")
      .select("id, movement_id, charge_id, action, previous_status, new_status, reason, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (movementId) hq = hq.eq("movement_id", movementId);
    const { data } = await hq;
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (isRead && action === "divergences") {
    const [{ data: mv }, { data: ch }] = await Promise.all([
      admin
        .from("cf_bank_movements")
        .select("id, status, direction, kind, amount_cents, description, movement_date, match_reason")
        .eq("workspace_id", auth.workspaceId)
        .in("status", ["pending", "divergent", "duplicate", "unidentified"])
        .limit(2000),
      admin
        .from("cf_charges")
        .select("id, amount_cents, paid_amount_cents, status")
        .eq("workspace_id", auth.workspaceId)
        .in("status", ["pending", "overdue"])
        .limit(2000),
    ]);
    const movements = ((mv ?? []) as Array<Record<string, unknown>>).map((m) => ({
      id: String(m["id"]),
      status: String(m["status"] ?? ""),
      direction: String(m["direction"] ?? ""),
      kind: String(m["kind"] ?? ""),
      amount_cents: toInt(m["amount_cents"]),
    }));
    const charges = ((ch ?? []) as Array<Record<string, unknown>>).map((c) => ({
      id: String(c["id"]),
      amount_cents: toInt(c["amount_cents"]),
      paid_amount_cents: toInt(c["paid_amount_cents"]),
      status: String(c["status"] ?? ""),
    }));
    return jsonResponse(req, { data: { summary: summarizeDivergences(movements, charges), movements: mv ?? [] }, error: null });
  }

  if (req.method === "POST" && action === "ignore") {
    const movementId = String(body.movement_id ?? "").trim();
    const { data, error } = await admin
      .from("cf_bank_movements")
      .update({ status: "ignored", notes: String(body.notes ?? "").slice(0, 300), updated_at: new Date().toISOString() })
      .eq("id", movementId)
      .eq("workspace_id", auth.workspaceId)
      .select("id")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Movimentação não encontrada.", 404);
    await logHistory(ctx, movementId, null, "ignore", "pending", "ignored", String(body.notes ?? ""));
    await audit(ctx, "bank.movement.ignore", "cf_bank_movements", movementId, {});
    return jsonResponse(req, { data: { ignored: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de conciliação bancária não encontrada." }, 404);
}

/** Fase 58 — envolve o handler com respostas HTTP padronizadas (código interno, sem segredos). */
export async function handleBank(ctx: AdvCtx): Promise<Response> {
  try {
    return await handleBankInner(ctx);
  } catch (err) {
    const { errorResponse } = await import("../integrations/errors");
    return errorResponse(ctx.req, err);
  }
}
