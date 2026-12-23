import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { todayIso, type AdvCtx } from "../context";
import { loadMercadoPagoCredentials, verifyAndSyncChargePayment } from "../../mercadopago.server";

interface RecoveryEvent {
  kind: string;
  charge_id: string | null;
  client_id: string | null;
  transaction_id: string | null;
  delivery_id: string | null;
  dedupe_key: string;
  payload: Record<string, unknown>;
  last_error: string;
}

/**
 * Detecta pendências de recuperação a partir dos dados reais da empresa.
 * Nunca cria cobranças, nunca altera valores e nunca envia mensagens.
 */
async function detectEvents(ctx: AdvCtx): Promise<RecoveryEvent[]> {
  const ws = ctx.auth.workspaceId;
  const today = todayIso();
  const nowIso = new Date().toISOString();
  const events: RecoveryEvent[] = [];

  const [chargesRes, txRes, deliveriesRes] = await Promise.all([
    ctx.admin
      .from("cf_charges")
      .select("id, client_id, charge_code, status, amount_cents, paid_amount_cents, due_date, pix_expires_at, mp_payment_id, mp_status_detail, updated_at")
      .eq("workspace_id", ws)
      .in("status", ["pending", "overdue"])
      .limit(800),
    ctx.admin
      .from("cf_transactions")
      .select("id, description, amount_cents, status, occurred_at, charge_id")
      .eq("workspace_id", ws)
      .eq("type", "income")
      .limit(800),
    ctx.admin
      .from("cf_webhook_deliveries")
      .select("id, webhook_id, event, status, attempts, last_error, dedupe_key, created_at")
      .eq("workspace_id", ws)
      .eq("status", "failed")
      .limit(200),
  ]);

  for (const raw of (chargesRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw.id);
    const clientId = raw.client_id ? String(raw.client_id) : null;
    const status = String(raw.status ?? "");
    const expires = raw.pix_expires_at ? String(raw.pix_expires_at) : "";
    const detail = String(raw.mp_status_detail ?? "").toLowerCase();
    const open = Math.max(0, Number(raw.amount_cents ?? 0) - Number(raw.paid_amount_cents ?? 0));
    if (open <= 0) continue;

    if (detail.includes("reject") || detail.includes("cc_rejected") || detail.includes("recus")) {
      events.push({
        kind: "rejected_payment",
        charge_id: id,
        client_id: clientId,
        transaction_id: null,
        delivery_id: null,
        dedupe_key: `rejected:${id}:${detail.slice(0, 40)}`,
        payload: { charge_code: raw.charge_code, open_cents: open, detail },
        last_error: "Pagamento recusado pelo provedor.",
      });
    }
    if (expires && expires < nowIso) {
      events.push({
        kind: "expired_link",
        charge_id: id,
        client_id: clientId,
        transaction_id: null,
        delivery_id: null,
        dedupe_key: `expired:${id}:${expires.slice(0, 10)}`,
        payload: { charge_code: raw.charge_code, open_cents: open, pix_expires_at: expires },
        last_error: "Link/PIX expirado sem confirmação.",
      });
    }
    if (status === "overdue" || (raw.due_date && String(raw.due_date).slice(0, 10) < today)) {
      events.push({
        kind: "unconfirmed_charge",
        charge_id: id,
        client_id: clientId,
        transaction_id: null,
        delivery_id: null,
        dedupe_key: `unconfirmed:${id}:${String(raw.due_date ?? "").slice(0, 10)}`,
        payload: { charge_code: raw.charge_code, open_cents: open, due_date: raw.due_date },
        last_error: "Cobrança vencida sem pagamento confirmado.",
      });
    }
    if (raw.mp_payment_id && status === "pending") {
      events.push({
        kind: "pending_payment",
        charge_id: id,
        client_id: clientId,
        transaction_id: null,
        delivery_id: null,
        dedupe_key: `pending:${id}:${String(raw.mp_payment_id)}`,
        payload: { charge_code: raw.charge_code, open_cents: open, mp_payment_id: raw.mp_payment_id },
        last_error: "Pagamento pendente de confirmação no provedor.",
      });
    }
  }

  for (const raw of (txRes.data ?? []) as Array<Record<string, unknown>>) {
    const status = String(raw.status ?? "");
    const linked = raw.charge_id ? String(raw.charge_id) : "";
    if (!linked && status !== "cancelled") {
      const id = String(raw.id);
      events.push({
        kind: "unidentified_pix",
        charge_id: null,
        client_id: null,
        transaction_id: id,
        delivery_id: null,
        dedupe_key: `unidentified:${id}`,
        payload: {
          description: raw.description,
          amount_cents: Number(raw.amount_cents ?? 0),
          occurred_at: raw.occurred_at,
        },
        last_error: "Entrada sem vínculo com cobrança (PIX não identificado).",
      });
    }
  }

  for (const raw of (deliveriesRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw.id);
    events.push({
      kind: "webhook_failure",
      charge_id: null,
      client_id: null,
      transaction_id: null,
      delivery_id: id,
      dedupe_key: `webhook:${id}:${String(raw.dedupe_key ?? "")}`,
      payload: {
        event: raw.event,
        attempts: Number(raw.attempts ?? 0),
        last_error: raw.last_error,
      },
      last_error: String(raw.last_error ?? "Falha na entrega do webhook."),
    });
  }

  return events;
}

export async function handleRecovery(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "charges", "view");
    const status = url.searchParams.get("status") ?? "";
    const kind = url.searchParams.get("kind") ?? "";
    let query = admin
      .from("cf_payment_recovery_events")
      .select("*")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .limit(300);
    if (status) query = query.eq("status", status);
    if (kind) query = query.eq("kind", kind);
    const { data, error } = await query;
    if (error) throw new ResponseError("Erro ao listar pendências de recuperação.", 500);
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const counts: Record<string, number> = {};
    for (const r of rows) {
      const k = String(r.kind ?? "");
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return jsonResponse(req, { data: { events: rows, counts }, error: null });
  }

  if (req.method === "POST" && action === "scan") {
    assertCan(ctx.access, "charges", "edit");
    const detected = await detectEvents(ctx);
    let created = 0;
    let updated = 0;
    const nowIso = new Date().toISOString();
    for (const ev of detected) {
      const { data: existing } = await admin
        .from("cf_payment_recovery_events")
        .select("id, status")
        .eq("workspace_id", ws)
        .eq("dedupe_key", ev.dedupe_key)
        .maybeSingle();
      if (existing) {
        if (existing.status === "resolved" || existing.status === "ignored") continue;
        await admin
          .from("cf_payment_recovery_events")
          .update({
            payload: ev.payload,
            last_error: ev.last_error,
            last_checked_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", existing.id)
          .eq("workspace_id", ws);
        updated += 1;
        continue;
      }
      const { error } = await admin.from("cf_payment_recovery_events").insert({
        workspace_id: ws,
        kind: ev.kind,
        charge_id: ev.charge_id,
        client_id: ev.client_id,
        transaction_id: ev.transaction_id,
        delivery_id: ev.delivery_id,
        dedupe_key: ev.dedupe_key,
        status: "open",
        payload: ev.payload,
        last_error: ev.last_error,
        last_checked_at: nowIso,
      });
      if (!error) created += 1;
    }
    return jsonResponse(req, {
      data: { detected: detected.length, created, updated },
      error: null,
    });
  }

  if (req.method === "POST" && action === "reprocess") {
    assertCan(ctx.access, "charges", "edit");
    const eventId = String(body.event_id ?? id ?? "").trim();
    const { data: ev } = await admin
      .from("cf_payment_recovery_events")
      .select("*")
      .eq("id", eventId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!ev) throw new ResponseError("Pendência não encontrada.", 404);
    if (ev.status === "resolved" || ev.status === "ignored") {
      throw new ResponseError("Pendência já finalizada.", 409);
    }
    const nowIso = new Date().toISOString();
    const attempts = Number(ev.attempts ?? 0) + 1;

    if (ev.kind === "webhook_failure" && ev.delivery_id) {
      // Reenfileira a entrega sem duplicar: mantém o mesmo registro e apenas reagenda.
      const { error } = await admin
        .from("cf_webhook_deliveries")
        .update({
          status: "pending",
          next_attempt_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", ev.delivery_id)
        .eq("workspace_id", ws)
        .eq("status", "failed");
      await admin
        .from("cf_payment_recovery_events")
        .update({
          status: error ? "manual_review" : "in_progress",
          attempts,
          last_error: error ? "Não foi possível reenfileirar a entrega." : "",
          last_checked_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", eventId)
        .eq("workspace_id", ws);
      return jsonResponse(req, {
        data: {
          event_id: eventId,
          status: error ? "manual_review" : "in_progress",
          attempts,
          note: "Entrega de webhook reenfileirada de forma idempotente (mesmo registro).",
        },
        error: null,
      });
    }

    if (ev.charge_id && (ev.kind === "pending_payment" || ev.kind === "unconfirmed_charge")) {
      const { data: charge } = await admin
        .from("cf_charges")
        .select("*")
        .eq("id", ev.charge_id)
        .eq("workspace_id", ws)
        .maybeSingle();
      if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);
      if (charge.status === "paid") {
        await admin
          .from("cf_payment_recovery_events")
          .update({
            status: "resolved",
            resolved_at: nowIso,
            resolved_by: auth.userId,
            resolution_note: "Cobrança já constava como paga.",
            last_checked_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", eventId)
          .eq("workspace_id", ws);
        return jsonResponse(req, { data: { event_id: eventId, status: "resolved" }, error: null });
      }
      const creds = await loadMercadoPagoCredentials(admin, ws).catch(() => null);
      if (!creds || !charge.mp_payment_id) {
        await admin
          .from("cf_payment_recovery_events")
          .update({
            status: "manual_review",
            attempts,
            last_error: !creds
              ? "Mercado Pago não configurado para esta empresa."
              : "Cobrança sem identificador de pagamento no provedor.",
            last_checked_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", eventId)
          .eq("workspace_id", ws);
        return jsonResponse(req, {
          data: {
            event_id: eventId,
            status: "manual_review",
            attempts,
            note: "Reprocessamento exige conferência manual.",
          },
          error: null,
        });
      }
      try {
        const result = await verifyAndSyncChargePayment({
          admin,
          workspaceId: ws,
          charge: charge as Record<string, unknown>,
          accessToken: creds.accessToken,
          source: "recovery_reprocess",
        });
        const resolved = result.transitionedToPaid || result.mpStatus === "approved";
        await admin
          .from("cf_payment_recovery_events")
          .update({
            status: resolved ? "resolved" : "awaiting_customer",
            attempts,
            last_error: resolved ? "" : `Status no provedor: ${result.mpStatus} (${result.mpStatusDetail}).`,
            resolution_note: resolved ? "Pagamento confirmado no reprocessamento." : "",
            resolved_at: resolved ? nowIso : null,
            resolved_by: resolved ? auth.userId : null,
            last_checked_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", eventId)
          .eq("workspace_id", ws);
        return jsonResponse(req, {
          data: {
            event_id: eventId,
            status: resolved ? "resolved" : "awaiting_customer",
            attempts,
            mp_status: result.mpStatus,
            transitioned_to_paid: result.transitionedToPaid,
          },
          error: null,
        });
      } catch (err) {
        await admin
          .from("cf_payment_recovery_events")
          .update({
            status: "manual_review",
            attempts,
            last_error: err instanceof Error ? err.message.slice(0, 300) : "Falha no reprocessamento.",
            last_checked_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", eventId)
          .eq("workspace_id", ws);
        return jsonResponse(req, {
          data: { event_id: eventId, status: "manual_review", attempts },
          error: null,
        });
      }
    }

    await admin
      .from("cf_payment_recovery_events")
      .update({
        status: "manual_review",
        attempts,
        last_error: "Pendência exige conferência manual (sem reprocessamento automático disponível).",
        last_checked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", eventId)
      .eq("workspace_id", ws);
    return jsonResponse(req, {
      data: { event_id: eventId, status: "manual_review", attempts },
      error: null,
    });
  }

  if (req.method === "POST" && (action === "resolve" || action === "ignore")) {
    assertCan(ctx.access, "charges", "edit");
    const eventId = String(body.event_id ?? id ?? "").trim();
    const note = String(body.note ?? "").slice(0, 400);
    const nowIso = new Date().toISOString();
    const { data, error } = await admin
      .from("cf_payment_recovery_events")
      .update({
        status: action === "resolve" ? "resolved" : "ignored",
        resolution_note: note,
        resolved_at: nowIso,
        resolved_by: auth.userId,
        updated_at: nowIso,
      })
      .eq("id", eventId)
      .eq("workspace_id", ws)
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Pendência não encontrada.", 404);
    return jsonResponse(req, { data: { event: data }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de recuperação não encontrada." }, 404);
}
