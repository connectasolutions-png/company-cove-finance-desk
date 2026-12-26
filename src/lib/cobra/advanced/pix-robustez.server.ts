import type { SupabaseClient } from "@supabase/supabase-js";
import { extractMercadoPagoError, loadMercadoPagoCredentials } from "../mercadopago.server";
import {
  backoffMinutes,
  computeFeeBreakdown,
  decideReconcile,
  evaluateAntifraud,
  isLocallyExpired,
  MAX_RECONCILE_ATTEMPTS,
  nextCheckAt,
  normalizeExpirationMinutes,
  type MpPaymentSnapshot,
} from "./pix-rules";

export interface PixSettings {
  enabled: boolean;
  workspace_id: string;
  expiration_minutes: number;
  allow_regeneration: boolean;
  max_regenerations: number;
  auto_reconcile_enabled: boolean;
  reconcile_interval_minutes: number;
  max_charges_per_client_day: number;
  max_amount_cents_per_client_day: number;
  max_pix_attempts_per_hour: number;
}

const DEFAULT_SETTINGS: Omit<PixSettings, "workspace_id"> = {
  expiration_minutes: 30,
  allow_regeneration: true,
  max_regenerations: 3,
  auto_reconcile_enabled: true,
  reconcile_interval_minutes: 15,
  enabled: true,
  max_charges_per_client_day: 20,
  max_amount_cents_per_client_day: 5_000_000,
  max_pix_attempts_per_hour: 30,
};

export async function loadPixSettings(admin: SupabaseClient, workspaceId: string): Promise<PixSettings> {
  const { data } = await admin
    .from("cf_pix_settings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    workspace_id: workspaceId,
    expiration_minutes: normalizeExpirationMinutes(row["expiration_minutes"] ?? DEFAULT_SETTINGS.expiration_minutes),
    allow_regeneration: row["allow_regeneration"] !== false,
    max_regenerations: Number(row["max_regenerations"] ?? DEFAULT_SETTINGS.max_regenerations),
    auto_reconcile_enabled: row["auto_reconcile_enabled"] !== false,
    reconcile_interval_minutes: Number(row["reconcile_interval_minutes"] ?? DEFAULT_SETTINGS.reconcile_interval_minutes),
    enabled: row["antifraud_enabled"] !== false,
    max_charges_per_client_day: Number(row["max_charges_per_client_day"] ?? DEFAULT_SETTINGS.max_charges_per_client_day),
    max_amount_cents_per_client_day: Number(
      row["max_amount_cents_per_client_day"] ?? DEFAULT_SETTINGS.max_amount_cents_per_client_day,
    ),
    max_pix_attempts_per_hour: Number(row["max_pix_attempts_per_hour"] ?? DEFAULT_SETTINGS.max_pix_attempts_per_hour),
  };
}

export async function savePixSettings(
  admin: SupabaseClient,
  workspaceId: string,
  input: Record<string, unknown>,
  actorUserId: string,
): Promise<PixSettings> {
  const current = await loadPixSettings(admin, workspaceId);
  const num = (v: unknown, fallback: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? n : fallback;
  };
  const payload = {
    workspace_id: workspaceId,
    expiration_minutes: normalizeExpirationMinutes(input.expiration_minutes ?? current.expiration_minutes),
    allow_regeneration: input.allow_regeneration !== undefined ? input.allow_regeneration !== false : current.allow_regeneration,
    max_regenerations: Math.max(0, Math.min(20, num(input.max_regenerations, current.max_regenerations))),
    auto_reconcile_enabled:
      input.auto_reconcile_enabled !== undefined ? input.auto_reconcile_enabled !== false : current.auto_reconcile_enabled,
    reconcile_interval_minutes: Math.max(5, Math.min(1440, num(input.reconcile_interval_minutes, current.reconcile_interval_minutes))),
    antifraud_enabled:
      input.antifraud_enabled !== undefined
        ? input.antifraud_enabled !== false
        : input.enabled !== undefined
          ? input.enabled !== false
          : current.enabled,
    max_charges_per_client_day: Math.max(0, num(input.max_charges_per_client_day, current.max_charges_per_client_day)),
    max_amount_cents_per_client_day: Math.max(
      0,
      num(input.max_amount_cents_per_client_day, current.max_amount_cents_per_client_day),
    ),
    max_pix_attempts_per_hour: Math.max(0, num(input.max_pix_attempts_per_hour, current.max_pix_attempts_per_hour)),
    updated_by: actorUserId,
    updated_at: new Date().toISOString(),
  };
  await admin.from("cf_pix_settings").upsert(payload, { onConflict: "workspace_id" });
  return loadPixSettings(admin, workspaceId);
}

/** Histórico imutável de eventos financeiros (append-only). */
export async function recordFinancialEvent(
  admin: SupabaseClient,
  params: {
    workspaceId: string;
    chargeId?: string | null;
    mpPaymentId?: string | null;
    eventType: string;
    source: string;
    actorUserId?: string | null;
    amountCents?: number;
    previousStatus?: string;
    newStatus?: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await admin
    .from("cf_financial_events")
    .insert({
      workspace_id: params.workspaceId,
      charge_id: params.chargeId ?? null,
      mp_payment_id: params.mpPaymentId ?? "",
      event_type: params.eventType,
      source: params.source,
      actor_user_id: params.actorUserId ?? null,
      amount_cents: params.amountCents ?? 0,
      previous_status: params.previousStatus ?? "",
      new_status: params.newStatus ?? "",
      details: params.details ?? {},
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

export async function registerPixCode(
  admin: SupabaseClient,
  params: {
    workspaceId: string;
    chargeId: string;
    mpPaymentId: string;
    externalRef: string;
    qrCode: string;
    qrCodeBase64: string;
    ticketUrl: string;
    amountCents: number;
    expiresAt: string;
    createdBy?: string | null;
  },
): Promise<void> {
  // Marca QR Codes anteriores como substituídos (histórico preservado).
  await admin
    .from("cf_pix_codes")
    .update({ status: "replaced", updated_at: new Date().toISOString() })
    .eq("workspace_id", params.workspaceId)
    .eq("charge_id", params.chargeId)
    .eq("status", "active");
  await admin.from("cf_pix_codes").insert({
    workspace_id: params.workspaceId,
    charge_id: params.chargeId,
    mp_payment_id: params.mpPaymentId,
    mp_external_reference: params.externalRef,
    qr_code: params.qrCode,
    qr_code_base64: params.qrCodeBase64,
    ticket_url: params.ticketUrl,
    amount_cents: params.amountCents,
    expires_at: params.expiresAt,
    status: "active",
    created_by: params.createdBy ?? null,
  });
}

export async function enqueueReconciliation(
  admin: SupabaseClient,
  params: { workspaceId: string; chargeId: string; mpPaymentId: string },
): Promise<void> {
  const now = new Date();
  await admin.from("cf_pix_reconciliation").upsert(
    {
      workspace_id: params.workspaceId,
      charge_id: params.chargeId,
      mp_payment_id: params.mpPaymentId,
      status: "pending",
      attempts: 0,
      next_check_at: new Date(now.getTime() + 60_000).toISOString(),
      updated_at: now.toISOString(),
    },
    { onConflict: "charge_id" },
  );
}

export async function markReconciliationClosed(
  admin: SupabaseClient,
  chargeId: string,
  status: "confirmed" | "expired" | "closed",
  extra: Record<string, unknown> = {},
): Promise<void> {
  await admin
    .from("cf_pix_reconciliation")
    .update({ status, locked_by: "", locked_until: null, updated_at: new Date().toISOString(), ...extra })
    .eq("charge_id", chargeId);
}

export async function recordDivergence(
  admin: SupabaseClient,
  params: {
    workspaceId: string;
    chargeId: string;
    mpPaymentId?: string;
    kind: string;
    detail: string;
    severity?: "warn" | "critical";
  },
): Promise<void> {
  await admin
    .from("cf_pix_reconciliation")
    .update({
      status: "divergent",
      divergence_kind: params.kind,
      divergence_detail: params.detail.slice(0, 500),
      last_error: params.detail.slice(0, 500),
      updated_at: new Date().toISOString(),
    })
    .eq("charge_id", params.chargeId);
  await admin.from("cf_antifraud_alerts").insert({
    workspace_id: params.workspaceId,
    charge_id: params.chargeId,
    rule_key: `reconcile_${params.kind}`,
    severity: params.severity ?? "critical",
    action_taken: "review",
    message: params.detail.slice(0, 500),
    details: { mp_payment_id: params.mpPaymentId ?? "", kind: params.kind },
  });
  await recordFinancialEvent(admin, {
    workspaceId: params.workspaceId,
    chargeId: params.chargeId,
    mpPaymentId: params.mpPaymentId ?? "",
    eventType: "reconciliation_divergence",
    source: "reconciliation",
    details: { kind: params.kind, detail: params.detail },
  });
}

export interface ReconcileRunResult {
  checked: number;
  confirmed: number;
  recovered: number;
  still_pending: number;
  divergent: number;
  failed: number;
  expired_local: number;
}

/**
 * Conciliação automática PIX: consulta o PSP para cobranças pendentes com pagamento vinculado.
 * Independente do webhook. Usa claim atômico (SKIP LOCKED) contra concorrência e backoff exponencial.
 */
export async function runPixReconciliation(params: {
  admin: SupabaseClient;
  workspaceId: string;
  owner: string;
  limit?: number;
  chargeId?: string;
}): Promise<ReconcileRunResult> {
  const { admin, workspaceId, owner } = params;
  const result: ReconcileRunResult = {
    checked: 0,
    confirmed: 0,
    recovered: 0,
    still_pending: 0,
    divergent: 0,
    failed: 0,
    expired_local: 0,
  };
  const settings = await loadPixSettings(admin, workspaceId);
  if (!settings.auto_reconcile_enabled && !params.chargeId) return result;

  const creds = await loadMercadoPagoCredentials(admin, workspaceId);
  if (!creds) return result;

  const { data: mpCred } = await admin
    .from("cf_mp_credentials")
    .select("mp_user_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const expectedCollector = String(mpCred?.mp_user_id ?? "").trim();

  let queue: Array<Record<string, unknown>> = [];
  if (params.chargeId) {
    const { data } = await admin
      .from("cf_pix_reconciliation")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("charge_id", params.chargeId)
      .limit(1);
    queue = (data ?? []) as Array<Record<string, unknown>>;
  } else {
    const { data, error } = await admin.rpc("cf_pix_recon_claim", {
      p_workspace_id: workspaceId,
      p_owner: owner,
      p_limit: params.limit ?? 25,
      p_lease_seconds: 120,
    });
    if (!error && Array.isArray(data)) {
      queue = data as Array<Record<string, unknown>>;
    } else {
      // Fallback sem RPC: seleção simples com filtro de lease.
      const nowIso = new Date().toISOString();
      const { data: rows } = await admin
        .from("cf_pix_reconciliation")
        .select("*")
        .eq("workspace_id", workspaceId)
        .in("status", ["pending", "checking", "failed"])
        .lte("next_check_at", nowIso)
        .order("next_check_at", { ascending: true })
        .limit(params.limit ?? 25);
      queue = (rows ?? []) as Array<Record<string, unknown>>;
    }
  }

  const { verifyAndSyncChargePayment } = await import("../mercadopago.server");

  for (const item of queue) {
    const chargeId = String(item["charge_id"] ?? "");
    if (!chargeId) continue;
    const { data: charge } = await admin
      .from("cf_charges")
      .select("*, cf_clients(id, name, phone_sanitized)")
      .eq("id", chargeId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!charge) continue;
    const status = String(charge.status ?? "");
    if (status === "paid" || status === "refunded" || status === "cancelled") {
      await markReconciliationClosed(admin, chargeId, status === "paid" ? "confirmed" : "closed");
      continue;
    }
    const mpPaymentId = String(charge.mp_payment_id ?? "").trim();
    if (!mpPaymentId) {
      await markReconciliationClosed(admin, chargeId, "closed");
      continue;
    }
    const attempts = Number(item["attempts"] ?? 0);
    if (attempts >= MAX_RECONCILE_ATTEMPTS) {
      await admin
        .from("cf_pix_reconciliation")
        .update({
          status: "failed",
          last_error: "Limite de tentativas de conciliação atingido.",
          locked_by: "",
          locked_until: null,
          updated_at: new Date().toISOString(),
        })
        .eq("charge_id", chargeId);
      result.failed += 1;
      continue;
    }

    result.checked += 1;
    const now = new Date();
    try {
      const resp = await fetch(
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpPaymentId)}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${creds.accessToken}`, Accept: "application/json" },
          signal: AbortSignal.timeout(12_000),
        },
      );
      const mpData = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        const message = extractMercadoPagoError(mpData);
        const nextAttempts = attempts + 1;
        await admin
          .from("cf_pix_reconciliation")
          .update({
            status: "pending",
            attempts: nextAttempts,
            last_checked_at: now.toISOString(),
            last_error: message.slice(0, 300),
            next_check_at: nextCheckAt(nextAttempts, now),
            locked_by: "",
            locked_until: null,
            updated_at: now.toISOString(),
          })
          .eq("charge_id", chargeId);
        result.failed += 1;
        continue;
      }

      const snapshot = mpData as unknown as Partial<MpPaymentSnapshot>;
      const decision = decideReconcile({
        snapshot,
        expectedAmountCents: Number(charge.amount_cents ?? 0),
        expectedExternalRef: String(charge.mp_external_reference ?? ""),
        expectedCollectorId: expectedCollector,
        dueDateIso: charge.due_date ? String(charge.due_date) : null,
        now,
      });

      if (decision.kind === "divergent") {
        await recordDivergence(admin, {
          workspaceId,
          chargeId,
          mpPaymentId,
          kind: "validation_failed",
          detail: decision.reason,
        });
        result.divergent += 1;
        continue;
      }

      if (decision.kind === "confirm_paid" || decision.kind === "refunded" || decision.kind === "cancelled") {
        const synced = await verifyAndSyncChargePayment({
          admin,
          workspaceId,
          charge,
          accessToken: creds.accessToken,
          source: "auto_reconciliation",
        });
        const recovered = synced.transitionedToPaid;
        await admin
          .from("cf_pix_reconciliation")
          .update({
            status: synced.transitionedToPaid || decision.kind !== "confirm_paid" ? "confirmed" : "closed",
            attempts: attempts + 1,
            last_checked_at: now.toISOString(),
            last_mp_status: synced.mpStatus,
            last_mp_status_detail: synced.mpStatusDetail,
            last_error: "",
            confirmed_source: "auto_reconciliation",
            confirmed_at: synced.transitionedToPaid ? now.toISOString() : item["confirmed_at"] ?? null,
            recovered,
            locked_by: "",
            locked_until: null,
            updated_at: now.toISOString(),
          })
          .eq("charge_id", chargeId);
        if (synced.transitionedToPaid) {
          result.confirmed += 1;
          if (recovered) result.recovered += 1;
          await recordFinancialEvent(admin, {
            workspaceId,
            chargeId,
            mpPaymentId,
            eventType: "payment_recovered_by_reconciliation",
            source: "auto_reconciliation",
            amountCents: Number(charge.amount_cents ?? 0),
            previousStatus: status,
            newStatus: "paid",
            details: { attempts: attempts + 1 },
          });
          try {
            const { sendPaymentConfirmedWhatsAppOnce } = await import("../mercadopago.server");
            await sendPaymentConfirmedWhatsAppOnce(admin, workspaceId, charge);
          } catch {
            // best-effort
          }
          try {
            const { dispatchWorkspaceWebhook } = await import("./webhooks.server");
            const payload = {
              charge_id: charge.id,
              charge_code: charge.charge_code,
              amount_cents: charge.amount_cents,
              paid_at: now.toISOString(),
              client_id: charge.client_id,
              source: "auto_reconciliation",
            };
            await dispatchWorkspaceWebhook({
              admin,
              workspaceId,
              event: "charge.paid",
              dedupeKey: `charge.paid:${charge.id}`,
              data: payload,
            });
          } catch {
            // best-effort
          }
        }
        continue;
      }

      // still_pending
      const nextAttempts = attempts + 1;
      const locallyExpired = isLocallyExpired(charge.pix_expires_at ? String(charge.pix_expires_at) : null, now);
      if (locallyExpired) result.expired_local += 1;
      await admin
        .from("cf_pix_reconciliation")
        .update({
          status: "pending",
          attempts: nextAttempts,
          last_checked_at: now.toISOString(),
          last_mp_status: String(snapshot.status ?? ""),
          last_mp_status_detail: String(snapshot.status_detail ?? ""),
          last_error: "",
          next_check_at: nextCheckAt(nextAttempts, now),
          locked_by: "",
          locked_until: null,
          updated_at: now.toISOString(),
        })
        .eq("charge_id", chargeId);
      result.still_pending += 1;
    } catch (err) {
      const nextAttempts = attempts + 1;
      await admin
        .from("cf_pix_reconciliation")
        .update({
          status: "pending",
          attempts: nextAttempts,
          last_checked_at: now.toISOString(),
          last_error: (err instanceof Error ? err.message : "Falha na consulta").slice(0, 300),
          next_check_at: nextCheckAt(nextAttempts, now),
          locked_by: "",
          locked_until: null,
          updated_at: now.toISOString(),
        })
        .eq("charge_id", chargeId);
      result.failed += 1;
    }
  }
  return result;
}

/** Verifica antifraude antes de emitir PIX. */
export async function checkAntifraudForCharge(params: {
  admin: SupabaseClient;
  workspaceId: string;
  clientId: string;
  chargeId: string;
  amountCents: number;
}): Promise<{ action: "allow" | "flag" | "block"; ruleKey: string; severity: string; message: string }> {
  const { admin, workspaceId, clientId, chargeId, amountCents } = params;
  const settings = await loadPixSettings(admin, workspaceId);
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();

  const [{ data: block }, { data: todayCharges }, { data: recentPix }] = await Promise.all([
    admin
      .from("cf_antifraud_blocks")
      .select("id, reason")
      .eq("workspace_id", workspaceId)
      .eq("scope", "client")
      .eq("target_key", clientId)
      .eq("status", "active")
      .maybeSingle(),
    admin
      .from("cf_charges")
      .select("amount_cents")
      .eq("workspace_id", workspaceId)
      .eq("client_id", clientId)
      .gte("created_at", startOfDay.toISOString()),
    admin
      .from("cf_pix_codes")
      .select("id")
      .eq("workspace_id", workspaceId)
      .gte("created_at", hourAgo),
  ]);

  const chargesToday = (todayCharges ?? []) as Array<{ amount_cents: number }>;
  const verdict = evaluateAntifraud({
    enabled: settings.enabled,
    maxChargesPerClientDay: settings.max_charges_per_client_day,
    maxAmountCentsPerClientDay: settings.max_amount_cents_per_client_day,
    maxPixAttemptsPerHour: settings.max_pix_attempts_per_hour,
  }, {
    clientChargesToday: chargesToday.length,
    clientAmountCentsToday: chargesToday.reduce((s, c) => s + Number(c.amount_cents ?? 0), 0),
    pixAttemptsLastHour: (recentPix ?? []).length,
    chargeAmountCents: amountCents,
    blocked: Boolean(block),
    blockReason: block?.reason ? String(block.reason) : undefined,
  });

  if (verdict.action !== "allow") {
    await admin.from("cf_antifraud_alerts").insert({
      workspace_id: workspaceId,
      charge_id: chargeId,
      client_id: clientId,
      rule_key: verdict.ruleKey,
      severity: verdict.severity,
      action_taken: verdict.action === "block" ? "blocked" : "flagged",
      message: verdict.message,
      details: { amount_cents: amountCents, charges_today: chargesToday.length },
    });
  }
  return { action: verdict.action, ruleKey: verdict.ruleKey, severity: verdict.severity, message: verdict.message };
}

/** Relatório de taxas: dados oficiais do PSP separados de estimativas. */
export async function buildFeeReport(
  admin: SupabaseClient,
  workspaceId: string,
  params: { from?: string; to?: string; estimatedPct?: number } = {},
) {
  let query = admin
    .from("cf_charges")
    .select(
      "id, charge_code, title, amount_cents, paid_amount_cents, paid_at, mp_payment_id, mp_fee_cents, mp_net_amount_cents, mp_fee_source, mp_settlement_date, mp_payment_method_detail, status, cf_clients(name)",
    )
    .eq("workspace_id", workspaceId)
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(500);
  if (params.from) query = query.gte("paid_at", `${params.from}T00:00:00.000Z`);
  if (params.to) query = query.lte("paid_at", `${params.to}T23:59:59.999Z`);
  const { data } = await query;
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const items = rows.map((r) => {
    const gross = Number(r["paid_amount_cents"] ?? r["amount_cents"] ?? 0);
    const breakdown = computeFeeBreakdown({
      grossCents: gross,
      pspFeeCents: r["mp_fee_cents"] === null || r["mp_fee_cents"] === undefined ? null : Number(r["mp_fee_cents"]),
      pspNetCents:
        r["mp_net_amount_cents"] === null || r["mp_net_amount_cents"] === undefined
          ? null
          : Number(r["mp_net_amount_cents"]),
      estimatedPct: params.estimatedPct,
    });
    const client = (r["cf_clients"] ?? {}) as Record<string, unknown>;
    return {
      charge_id: String(r["id"]),
      charge_code: String(r["charge_code"] ?? ""),
      title: String(r["title"] ?? ""),
      client_name: String(client["name"] ?? ""),
      mp_payment_id: String(r["mp_payment_id"] ?? ""),
      paid_at: r["paid_at"] ? String(r["paid_at"]) : null,
      settlement_date: r["mp_settlement_date"] ? String(r["mp_settlement_date"]) : null,
      payment_method: String(r["mp_payment_method_detail"] || "pix"),
      ...breakdown,
    };
  });
  const pspRows = items.filter((i) => i.source === "psp");
  const estRows = items.filter((i) => i.source === "estimate");
  const sum = (arr: typeof items, key: "gross_cents" | "fee_cents" | "net_cents") =>
    arr.reduce((s, i) => s + Number(i[key] ?? 0), 0);
  return {
    items,
    summary: {
      total_transactions: items.length,
      psp_informed_count: pspRows.length,
      estimated_count: estRows.length,
      gross_cents: sum(items, "gross_cents"),
      fee_cents_psp: sum(pspRows, "fee_cents"),
      fee_cents_estimated: sum(estRows, "fee_cents"),
      net_cents_psp: sum(pspRows, "net_cents"),
      net_cents_estimated: sum(estRows, "net_cents"),
      effective_pct_psp:
        sum(pspRows, "gross_cents") > 0
          ? Number(((sum(pspRows, "fee_cents") / sum(pspRows, "gross_cents")) * 100).toFixed(2))
          : 0,
    },
  };
}

/** Dashboard de cobranças e PIX (indicadores da Fase 52). */
export async function buildPixDashboard(admin: SupabaseClient, workspaceId: string) {
  const now = new Date();
  const start30 = new Date(now.getTime() - 30 * 86400_000).toISOString();
  const [{ data: charges }, { data: recon }, { data: alerts }, { data: disputes }] = await Promise.all([
    admin
      .from("cf_charges")
      .select(
        "id, status, amount_cents, paid_amount_cents, pix_expires_at, mp_payment_id, mp_fee_cents, mp_net_amount_cents, confirmed_source, created_at, paid_at",
      )
      .eq("workspace_id", workspaceId)
      .gte("created_at", start30)
      .limit(2000),
    admin
      .from("cf_pix_reconciliation")
      .select("status, recovered, attempts, confirmed_source")
      .eq("workspace_id", workspaceId)
      .limit(2000),
    admin
      .from("cf_antifraud_alerts")
      .select("id, status, severity")
      .eq("workspace_id", workspaceId)
      .eq("status", "open")
      .limit(500),
    admin
      .from("cf_disputes")
      .select("id, status, amount_cents")
      .eq("workspace_id", workspaceId)
      .limit(500),
  ]);
  const list = (charges ?? []) as Array<Record<string, unknown>>;
  const reconList = (recon ?? []) as Array<Record<string, unknown>>;
  const withPix = list.filter((c) => Boolean(c["mp_payment_id"]));
  const paid = list.filter((c) => c["status"] === "paid");
  const pending = list.filter((c) => c["status"] === "pending" || c["status"] === "overdue");
  const expiredLocal = pending.filter((c) =>
    isLocallyExpired(c["pix_expires_at"] ? String(c["pix_expires_at"]) : null, now),
  );
  const recovered = reconList.filter((r) => r["recovered"] === true).length;
  const confirmedByRecon = reconList.filter((r) => r["confirmed_source"] === "auto_reconciliation").length;
  const confirmedTotal = reconList.filter((r) => r["status"] === "confirmed").length;
  const divergent = reconList.filter((r) => r["status"] === "divergent").length;
  const grossPaid = paid.reduce((s, c) => s + Number(c["paid_amount_cents"] ?? c["amount_cents"] ?? 0), 0);
  const feesPsp = paid.reduce((s, c) => s + Number(c["mp_fee_cents"] ?? 0), 0);
  const netPsp = paid.reduce((s, c) => s + Number(c["mp_net_amount_cents"] ?? 0), 0);
  const openDisputes = ((disputes ?? []) as Array<Record<string, unknown>>).filter(
    (d) => d["status"] !== "won" && d["status"] !== "lost" && d["status"] !== "cancelled",
  );
  return {
    generated_at: now.toISOString(),
    period_days: 30,
    totals: {
      pix_issued: withPix.length,
      paid_count: paid.length,
      paid_cents: grossPaid,
      pending_count: pending.length,
      pending_cents: pending.reduce((s, c) => s + Number(c["amount_cents"] ?? 0), 0),
      expired_local_count: expiredLocal.length,
      recovered_automatically: recovered,
      fees_psp_cents: feesPsp,
      net_psp_cents: netPsp,
      inconsistent_count: divergent,
      reconciliation_success_rate:
        confirmedTotal + divergent > 0 ? Number(((confirmedTotal / (confirmedTotal + divergent)) * 100).toFixed(1)) : 100,
      confirmed_by_reconciliation: confirmedByRecon,
      open_alerts: (alerts ?? []).length,
      open_disputes: openDisputes.length,
      open_disputes_cents: openDisputes.reduce((s, d) => s + Number(d["amount_cents"] ?? 0), 0),
    },
  };
}

export { backoffMinutes };
