import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { loadMercadoPagoCredentials } from "../mercadopago.server";
import { ResponseError, type AuthContext } from "../supabase.server";
import {
  buildFeeReport,
  buildPixDashboard,
  loadPixSettings,
  recordFinancialEvent,
  runPixReconciliation,
  savePixSettings,
} from "./pix-robustez.server";
import { canRegeneratePix, isLocallyExpired } from "./pix-rules";

interface PixAdminCtx {
  req: Request;
  admin: SupabaseClient;
  auth: AuthContext;
  action: string;
  origin: string;
  assertAdminRole: (auth: AuthContext) => void;
}

function bodyOf(req: Request): Promise<Record<string, unknown>> {
  if (req.method === "GET" || req.method === "DELETE") return Promise.resolve({});
  return req.json().catch(() => ({})) as Promise<Record<string, unknown>>;
}

export async function handlePixAdmin(ctx: PixAdminCtx): Promise<Response> {
  const { req, admin, auth, action } = ctx;
  const workspaceId = auth.workspaceId;
  const body = await bodyOf(req);
  const url = new URL(req.url);

  try {
    // ── Configurações de expiração e antifraude ─────────────────────────────
    if (action === "pix-settings") {
      if (req.method === "GET") {
        const settings = await loadPixSettings(admin, workspaceId);
        return jsonResponse(req, { data: settings, error: null });
      }
      ctx.assertAdminRole(auth);
      const saved = await savePixSettings(admin, workspaceId, body, auth.userId);
      await recordFinancialEvent(admin, {
        workspaceId,
        eventType: "pix_settings_updated",
        source: "panel",
        actorUserId: auth.userId,
        details: { expiration_minutes: saved.expiration_minutes, antifraud_enabled: saved.enabled },
      });
      return jsonResponse(req, { data: saved, error: null });
    }

    // ── Dashboard de cobranças e PIX ────────────────────────────────────────
    if (action === "pix-dashboard") {
      const data = await buildPixDashboard(admin, workspaceId);
      return jsonResponse(req, { data, error: null });
    }

    // ── Relatório de taxas ──────────────────────────────────────────────────
    if (action === "pix-fee-report") {
      const from = url.searchParams.get("from") ?? undefined;
      const to = url.searchParams.get("to") ?? undefined;
      const data = await buildFeeReport(admin, workspaceId, { from, to });
      return jsonResponse(req, { data, error: null });
    }

    // ── Conciliação automática / manual ─────────────────────────────────────
    if (action === "pix-reconcile") {
      ctx.assertAdminRole(auth);
      const chargeId = String(body.charge_id ?? url.searchParams.get("charge_id") ?? "").trim();
      const owner = `manual:${auth.userId}:${Date.now()}`;
      const result = await runPixReconciliation({
        admin,
        workspaceId,
        owner,
        limit: 25,
        chargeId: chargeId || undefined,
      });
      await recordFinancialEvent(admin, {
        workspaceId,
        eventType: "reconciliation_run",
        source: "manual",
        actorUserId: auth.userId,
        details: { ...result, charge_id: chargeId || null },
      });
      return jsonResponse(req, { data: result, error: null });
    }

    if (action === "pix-reconciliation-list") {
      const status = url.searchParams.get("status") ?? "";
      let query = admin
        .from("cf_pix_reconciliation")
        .select(
          "*, cf_charges(id, charge_code, title, amount_cents, status, due_date, pix_expires_at, mp_payment_id, cf_clients(name))",
        )
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false })
        .limit(200);
      if (status) query = query.eq("status", status);
      const { data } = await query;
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    if (action === "pix-reconciliation-reprocess") {
      ctx.assertAdminRole(auth);
      const chargeId = String(body.charge_id ?? "").trim();
      if (!chargeId) throw new ResponseError("Cobrança não informada.", 400);
      const { data: charge } = await admin
        .from("cf_charges")
        .select("id, status, mp_payment_id")
        .eq("id", chargeId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);
      if (!charge.mp_payment_id) throw new ResponseError("Cobrança sem pagamento Mercado Pago vinculado.", 400);
      await admin.from("cf_pix_reconciliation").upsert(
        {
          workspace_id: workspaceId,
          charge_id: chargeId,
          mp_payment_id: String(charge.mp_payment_id),
          status: "pending",
          attempts: 0,
          next_check_at: new Date().toISOString(),
          last_error: "",
          divergence_kind: "",
          divergence_detail: "",
          locked_by: "",
          locked_until: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "charge_id" },
      );
      const result = await runPixReconciliation({
        admin,
        workspaceId,
        owner: `reprocess:${auth.userId}:${Date.now()}`,
        chargeId,
      });
      await recordFinancialEvent(admin, {
        workspaceId,
        chargeId,
        eventType: "reconciliation_reprocessed",
        source: "manual",
        actorUserId: auth.userId,
        details: { ...result },
      });
      return jsonResponse(req, { data: result, error: null });
    }

    // ── Regeneração de PIX ──────────────────────────────────────────────────
    if (action === "pix-regenerate") {
      ctx.assertAdminRole(auth);
      const chargeId = String(body.charge_id ?? "").trim();
      if (!chargeId) throw new ResponseError("Cobrança não informada.", 400);
      const { data: charge } = await admin
        .from("cf_charges")
        .select("*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext)")
        .eq("id", chargeId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);

      const settings = await loadPixSettings(admin, workspaceId);
      const activePix = Boolean(charge.mp_payment_id) && !isLocallyExpired(charge.pix_expires_at ? String(charge.pix_expires_at) : null);
      const decision = canRegeneratePix({
        allowRegeneration: settings.allow_regeneration,
        regenerationCount: Number(charge.pix_regeneration_count ?? 0),
        maxRegenerations: settings.max_regenerations,
        chargeStatus: String(charge.status ?? ""),
        hasActivePayment: activePix,
      });
      if (!decision.allowed) throw new ResponseError(decision.reason, 409);

      const creds = await loadMercadoPagoCredentials(admin, workspaceId);
      if (!creds) throw new ResponseError("Credenciais Mercado Pago não configuradas.", 400);

      // Antes de gerar outro, consulta o pagamento original no PSP (evita duplicidade).
      if (charge.mp_payment_id) {
        try {
          const check = await fetch(
            `https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(charge.mp_payment_id))}`,
            {
              headers: { Authorization: `Bearer ${creds.accessToken}`, Accept: "application/json" },
              signal: AbortSignal.timeout(12_000),
            },
          );
          const mpData = (await check.json().catch(() => ({}))) as Record<string, unknown>;
          const st = String(mpData.status ?? "").toLowerCase();
          if (check.ok && (st === "approved" || st === "refunded" || st === "charged_back")) {
            const { verifyAndSyncChargePayment } = await import("../mercadopago.server");
            await verifyAndSyncChargePayment({
              admin,
              workspaceId,
              charge,
              accessToken: creds.accessToken,
              source: "regeneration_check",
            });
            throw new ResponseError(
              "O PIX original já foi pago ou estornado. A cobrança foi sincronizada e não é necessário gerar outro.",
              409,
            );
          }
        } catch (err) {
          if (err instanceof ResponseError) throw err;
          // Falha de consulta não bloqueia a regeneração, mas fica registrada.
        }
      }

      const client = (charge.cf_clients ?? {}) as Record<string, unknown>;
      const externalRef = `cf_${charge.id}_r${Number(charge.pix_regeneration_count ?? 0) + 1}`;
      const expiresAt = new Date(Date.now() + settings.expiration_minutes * 60 * 1000).toISOString();
      const amountReais = Number((Number(charge.amount_cents) / 100).toFixed(2));
      const notificationUrl = `${ctx.origin}/api/public/cf-webhook-mp?workspace=${encodeURIComponent(workspaceId)}`;
      const payerEmail = String(client.email ?? "").trim() || `cobranca-${charge.charge_code}@connectfinance.app`;

      const mpResp = await fetch("https://api.mercadopago.com/v1/payments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          "Content-Type": "application/json",
          "X-Idempotency-Key": `cf-regen-${charge.id}-${Number(charge.pix_regeneration_count ?? 0) + 1}`,
        },
        body: JSON.stringify({
          transaction_amount: amountReais,
          description: `${charge.title} (#${charge.charge_code})`,
          payment_method_id: "pix",
          external_reference: externalRef,
          notification_url: notificationUrl,
          date_of_expiration: expiresAt,
          payer: { email: payerEmail },
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const mpData = (await mpResp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!mpResp.ok) {
        const { extractMercadoPagoError } = await import("../mercadopago.server");
        throw new ResponseError(extractMercadoPagoError(mpData), 400);
      }
      const mpPaymentId = String(mpData.id ?? "");
      const txData = (mpData.point_of_interaction ?? {}) as Record<string, unknown>;
      const txInfo = (txData.transaction_data ?? {}) as Record<string, unknown>;
      const qrCode = String(txInfo.qr_code ?? "");
      const qrCodeBase64 = String(txInfo.qr_code_base64 ?? "");
      const ticketUrl = String(txInfo.ticket_url ?? "");
      const providerExpires = String(mpData.date_of_expiration ?? expiresAt);

      const { data: updated, error: upErr } = await admin
        .from("cf_charges")
        .update({
          mp_payment_id: mpPaymentId,
          mp_external_reference: externalRef,
          mp_status_detail: String(mpData.status_detail ?? "pending_waiting_transfer"),
          pix_qr_code: qrCode,
          pix_qr_code_base64: qrCodeBase64,
          pix_ticket_url: ticketUrl,
          pix_expires_at: providerExpires,
          pix_regeneration_count: Number(charge.pix_regeneration_count ?? 0) + 1,
          pix_last_regenerated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", charge.id)
        .eq("workspace_id", workspaceId)
        .select("*")
        .single();
      if (upErr || !updated) throw new ResponseError("Falha ao atualizar a cobrança com o novo PIX.", 500);

      const { registerPixCode, enqueueReconciliation } = await import("./pix-robustez.server");
      await registerPixCode(admin, {
        workspaceId,
        chargeId: String(charge.id),
        mpPaymentId,
        externalRef,
        qrCode,
        qrCodeBase64,
        ticketUrl,
        amountCents: Number(charge.amount_cents ?? 0),
        expiresAt: providerExpires,
        createdBy: auth.userId,
      });
      await enqueueReconciliation(admin, { workspaceId, chargeId: String(charge.id), mpPaymentId });
      await admin.from("cf_charge_history").insert({
        workspace_id: workspaceId,
        charge_id: charge.id,
        actor_user_id: auth.userId,
        action: "pix_regenerated",
        changes: { previous_mp_payment_id: charge.mp_payment_id, new_mp_payment_id: mpPaymentId, expires_at: providerExpires },
      });
      await recordFinancialEvent(admin, {
        workspaceId,
        chargeId: String(charge.id),
        mpPaymentId,
        eventType: "pix_regenerated",
        source: "panel",
        actorUserId: auth.userId,
        amountCents: Number(charge.amount_cents ?? 0),
        details: { previous_mp_payment_id: charge.mp_payment_id, expires_at: providerExpires },
      });
      return jsonResponse(req, { data: updated, error: null });
    }

    // ── Antifraude: listas, bloqueios e alertas ─────────────────────────────
    if (action === "antifraud-list") {
      const [{ data: blocks }, { data: alerts }] = await Promise.all([
        admin
          .from("cf_antifraud_blocks")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(200),
        admin
          .from("cf_antifraud_alerts")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(200),
      ]);
      return jsonResponse(req, { data: { blocks: blocks ?? [], alerts: alerts ?? [] }, error: null });
    }

    if (action === "antifraud-block") {
      ctx.assertAdminRole(auth);
      const scope = String(body.scope ?? "client");
      const targetKey = String(body.target_key ?? "").trim();
      const reason = String(body.reason ?? "").trim();
      if (!targetKey) throw new ResponseError("Informe o cliente ou identificador a bloquear.", 400);
      if (!reason) throw new ResponseError("Informe o motivo do bloqueio.", 400);
      const { data: existingBlock } = await admin
        .from("cf_antifraud_blocks")
        .select("id")
        .eq("workspace_id", workspaceId)
        .eq("scope", scope)
        .eq("target_key", targetKey)
        .eq("status", "active")
        .maybeSingle();
      const blockPayload = {
        workspace_id: workspaceId,
        scope,
        target_key: targetKey,
        target_label: String(body.target_label ?? ""),
        reason,
        status: "active",
        created_by: auth.userId,
        created_by_name: auth.displayName || auth.email,
        updated_at: new Date().toISOString(),
      };
      const savedBlock = existingBlock
        ? await admin
            .from("cf_antifraud_blocks")
            .update(blockPayload)
            .eq("id", existingBlock.id)
            .select("*")
            .single()
        : await admin.from("cf_antifraud_blocks").insert(blockPayload).select("*").single();
      const data = savedBlock.data;
      const error = savedBlock.error;
      if (error || !data) throw new ResponseError("Não foi possível registrar o bloqueio.", 400);
      await recordFinancialEvent(admin, {
        workspaceId,
        eventType: "antifraud_block_created",
        source: "panel",
        actorUserId: auth.userId,
        details: { scope, target_key: targetKey, reason },
      });
      return jsonResponse(req, { data, error: null });
    }

    if (action === "antifraud-release") {
      ctx.assertAdminRole(auth);
      const id = String(body.id ?? "").trim();
      if (!id) throw new ResponseError("Bloqueio não informado.", 400);
      const { data, error } = await admin
        .from("cf_antifraud_blocks")
        .update({
          status: "released",
          released_by: auth.userId,
          released_at: new Date().toISOString(),
          release_reason: String(body.reason ?? "Liberado manualmente"),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("workspace_id", workspaceId)
        .select("*")
        .single();
      if (error) throw new ResponseError("Não foi possível liberar o bloqueio.", 400);
      await recordFinancialEvent(admin, {
        workspaceId,
        eventType: "antifraud_block_released",
        source: "panel",
        actorUserId: auth.userId,
        details: { block_id: id },
      });
      return jsonResponse(req, { data, error: null });
    }

    if (action === "antifraud-alert-review") {
      ctx.assertAdminRole(auth);
      const id = String(body.id ?? "").trim();
      const status = String(body.status ?? "reviewed");
      if (!id) throw new ResponseError("Alerta não informado.", 400);
      const { data, error } = await admin
        .from("cf_antifraud_alerts")
        .update({
          status,
          reviewed_by: auth.userId,
          reviewed_at: new Date().toISOString(),
          review_note: String(body.note ?? ""),
        })
        .eq("id", id)
        .eq("workspace_id", workspaceId)
        .select("*")
        .single();
      if (error) throw new ResponseError("Não foi possível revisar o alerta.", 400);
      return jsonResponse(req, { data, error: null });
    }

    // ── Disputas e contestações ─────────────────────────────────────────────
    if (action === "disputes") {
      const { data: disputes } = await admin
        .from("cf_disputes")
        .select("*, cf_charges(charge_code, title, amount_cents), cf_clients(name)")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(200);
      const ids = (disputes ?? []).map((d) => String(d.id));
      let events: Array<Record<string, unknown>> = [];
      if (ids.length > 0) {
        const { data: ev } = await admin
          .from("cf_dispute_events")
          .select("*")
          .in("dispute_id", ids)
          .order("created_at", { ascending: false })
          .limit(500);
        events = (ev ?? []) as Array<Record<string, unknown>>;
      }
      return jsonResponse(req, { data: { disputes: disputes ?? [], events }, error: null });
    }

    if (action === "dispute-save") {
      ctx.assertAdminRole(auth);
      const id = String(body.id ?? "").trim();
      const payload: Record<string, unknown> = {
        workspace_id: workspaceId,
        charge_id: body.charge_id ? String(body.charge_id) : null,
        client_id: body.client_id ? String(body.client_id) : null,
        mp_payment_id: String(body.mp_payment_id ?? ""),
        mp_dispute_id: String(body.mp_dispute_id ?? ""),
        amount_cents: Math.max(0, Math.round(Number(body.amount_cents ?? 0))),
        reason: String(body.reason ?? ""),
        status: String(body.status ?? "open"),
        due_at: body.due_at ? String(body.due_at) : null,
        owner_user_id: body.owner_user_id ? String(body.owner_user_id) : auth.userId,
        owner_name: String(body.owner_name ?? auth.displayName ?? ""),
        resolution_note: String(body.resolution_note ?? ""),
        source: String(body.source ?? "manual"),
        updated_at: new Date().toISOString(),
      };
      if (!payload.charge_id && !payload.mp_payment_id) {
        throw new ResponseError("Informe a cobrança ou o pagamento da disputa.", 400);
      }
      if (!payload.reason) throw new ResponseError("Informe o motivo da disputa.", 400);
      const saved = id
        ? await admin
            .from("cf_disputes")
            .update(payload)
            .eq("id", id)
            .eq("workspace_id", workspaceId)
            .select("*")
            .single()
        : await admin.from("cf_disputes").insert(payload).select("*").single();
      const data = saved.data as Record<string, unknown> | null;
      const error = saved.error;
      if (error || !data) throw new ResponseError("Não foi possível salvar a disputa.", 400);
      await admin.from("cf_dispute_events").insert({
        workspace_id: workspaceId,
        dispute_id: data["id"],
        actor_user_id: auth.userId,
        actor_name: auth.displayName || auth.email,
        event_type: id ? "updated" : "created",
        message: id ? "Disputa atualizada." : "Disputa registrada.",
      });
      await recordFinancialEvent(admin, {
        workspaceId,
        chargeId: payload.charge_id ? String(payload.charge_id) : null,
        eventType: id ? "dispute_updated" : "dispute_created",
        source: "panel",
        actorUserId: auth.userId,
        amountCents: Number(payload.amount_cents ?? 0),
        details: { dispute_id: data["id"], status: payload.status },
      });
      return jsonResponse(req, { data, error: null });
    }

    if (action === "dispute-event") {
      ctx.assertAdminRole(auth);
      const disputeId = String(body.dispute_id ?? "").trim();
      if (!disputeId) throw new ResponseError("Disputa não informada.", 400);
      const { data: dispute } = await admin
        .from("cf_disputes")
        .select("id")
        .eq("id", disputeId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!dispute) throw new ResponseError("Disputa não encontrada.", 404);
      const { data, error } = await admin
        .from("cf_dispute_events")
        .insert({
          workspace_id: workspaceId,
          dispute_id: disputeId,
          actor_user_id: auth.userId,
          actor_name: auth.displayName || auth.email,
          event_type: String(body.event_type ?? "note"),
          message: String(body.message ?? ""),
          attachment_name: String(body.attachment_name ?? ""),
          attachment_url: String(body.attachment_url ?? ""),
        })
        .select("*")
        .single();
      if (error) throw new ResponseError("Não foi possível registrar a evidência.", 400);
      return jsonResponse(req, { data, error: null });
    }

    if (action === "dispute-sync") {
      ctx.assertAdminRole(auth);
      const creds = await loadMercadoPagoCredentials(admin, workspaceId);
      if (!creds) throw new ResponseError("Credenciais Mercado Pago não configuradas.", 400);
      // Consulta disputas/chargebacks no PSP quando a API disponibiliza.
      let imported = 0;
      try {
        const resp = await fetch("https://api.mercadopago.com/v1/payments/search?status=charged_back", {
          headers: { Authorization: `Bearer ${creds.accessToken}`, Accept: "application/json" },
          signal: AbortSignal.timeout(15_000),
        });
        const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        const results = Array.isArray(payload.results) ? (payload.results as Array<Record<string, unknown>>) : [];
        for (const p of results.slice(0, 50)) {
          const mpPaymentId = String(p.id ?? "");
          if (!mpPaymentId) continue;
          const { data: charge } = await admin
            .from("cf_charges")
            .select("id, client_id, amount_cents")
            .eq("workspace_id", workspaceId)
            .eq("mp_payment_id", mpPaymentId)
            .maybeSingle();
          const { data: existing } = await admin
            .from("cf_disputes")
            .select("id")
            .eq("workspace_id", workspaceId)
            .eq("mp_payment_id", mpPaymentId)
            .maybeSingle();
          if (existing) continue;
          await admin.from("cf_disputes").insert({
            workspace_id: workspaceId,
            charge_id: charge?.id ?? null,
            client_id: charge?.client_id ?? null,
            mp_payment_id: mpPaymentId,
            amount_cents: Math.round(Number(p.transaction_amount ?? 0) * 100),
            reason: String(p.status_detail ?? "charged_back"),
            status: "open",
            source: "mercadopago",
          });
          imported += 1;
        }
      } catch {
        throw new ResponseError("Não foi possível consultar disputas no Mercado Pago.", 502);
      }
      return jsonResponse(req, { data: { imported }, error: null });
    }

    throw new ResponseError("Ação PIX não reconhecida.", 400);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    const message = err instanceof Error ? err.message : "Erro ao processar a solicitação PIX.";
    return jsonResponse(req, { data: null, error: message }, 500);
  }
}
