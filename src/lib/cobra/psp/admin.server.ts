/**
 * Fase 54 — Endpoints administrativos Multi-PSP.
 * Roteado por /api/cf-collection?resource=advanced&sub=psp&action=...
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { assertAdminRole, ResponseError, type AuthContext } from "../supabase.server";
import { assertCan, type MemberAccess } from "../access.server";
import {
  buildPspDashboard,
  createPixAutomaticAuthorization,
  createPspCharge,
  listPspRows,
  loadPspRow,
  pspCatalog,
  recordSplitTransfers,
  savePspConfig,
  syncPspCharge,
  updatePixAutomaticStatus,
  verifyPspConnection,
} from "./service.server";
import { pspMeta, type PaymentMethod } from "./types";

interface PspCtx {
  req: Request;
  admin: SupabaseClient;
  auth: AuthContext;
  access: MemberAccess;
  url: URL;
  action: string;
  body: Record<string, unknown>;
  origin: string;
}

const VALID_METHODS = new Set(["pix", "boleto", "card"]);

function maskRow(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row["id"],
    psp_key: row["psp_key"],
    is_enabled: row["is_enabled"],
    is_primary: row["is_primary"],
    is_secondary: row["is_secondary"],
    environment: row["environment"],
    supported_methods: row["supported_methods"] ?? [],
    has_credentials: Boolean(row["credentials_ciphertext"]),
    credentials_last4: row["credentials_last4"] ?? "",
    status: row["status"],
    last_verified_at: row["last_verified_at"],
    last_verified_message: row["last_verified_message"],
    last_error: row["last_error"],
    priority: row["priority"],
    updated_at: row["updated_at"],
  };
}

export async function handlePsp(ctx: PspCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  const workspaceId = auth.workspaceId;

  try {
    if (action === "psp-catalog") {
      assertCan(ctx.access, "charges", "view");
      return jsonResponse(req, { data: pspCatalog(), error: null });
    }

    if (action === "psp-providers") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const rows = await listPspRows(admin, workspaceId);
        return jsonResponse(req, { data: rows.map((r) => maskRow(r as unknown as Record<string, unknown>)), error: null });
      }
      assertAdminRole(auth);
      const pspKey = String(body["psp_key"] ?? "").trim();
      if (!pspMeta(pspKey)) throw new ResponseError("PSP inválido.", 400);
      const saved = await savePspConfig({ admin, workspaceId, pspKey, body });
      return jsonResponse(req, { data: maskRow(saved as unknown as Record<string, unknown>), error: null });
    }

    if (action === "psp-provider-verify") {
      assertAdminRole(auth);
      const pspKey = String(body["psp_key"] ?? "").trim();
      if (!pspMeta(pspKey)) throw new ResponseError("PSP inválido.", 400);
      const result = await verifyPspConnection({ admin, workspaceId, pspKey });
      return jsonResponse(req, { data: result, error: null });
    }

    if (action === "psp-dashboard") {
      assertCan(ctx.access, "charges", "view");
      const data = await buildPspDashboard(admin, workspaceId, {
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined,
      });
      return jsonResponse(req, { data, error: null });
    }

    if (action === "psp-charges") {
      assertCan(ctx.access, "charges", "view");
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 60) || 60));
      let query = admin
        .from("cf_psp_charges")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(limit);
      const pspKey = url.searchParams.get("psp_key");
      const method = url.searchParams.get("method");
      const status = url.searchParams.get("status");
      if (pspKey) query = query.eq("psp_key", pspKey);
      if (method) query = query.eq("method", method);
      if (status) query = query.eq("status", status);
      const { data } = await query;
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    if (action === "psp-create-charge") {
      assertCan(ctx.access, "charges", "edit");
      const chargeId = String(body["charge_id"] ?? "").trim();
      const method = String(body["method"] ?? "pix") as PaymentMethod;
      if (!chargeId) throw new ResponseError("Informe a cobrança.", 400);
      if (!VALID_METHODS.has(method)) throw new ResponseError("Meio de pagamento inválido.", 400);
      const { data: charge } = await admin
        .from("cf_charges")
        .select("*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext)")
        .eq("id", chargeId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);
      if (charge.status === "paid" || charge.status === "cancelled") {
        throw new ResponseError("Cobrança já encerrada.", 400);
      }
      const client = (charge.cf_clients ?? {}) as Record<string, unknown>;
      const result = await createPspCharge({
        admin,
        workspaceId,
        chargeId,
        method,
        amountCents: Number(charge.amount_cents ?? 0),
        description: String(charge.title ?? "Cobrança"),
        externalReference: String(charge.charge_code ?? chargeId),
        payer: {
          name: String(client["name"] ?? "Cliente"),
          email: String(client["email"] ?? "") || undefined,
          document: String(client["cpf_masked"] ?? "").replace(/\D/g, "") || undefined,
          phone: String(client["phone_sanitized"] ?? "") || undefined,
        },
        dueDate: String(charge.due_date ?? "").slice(0, 10) || undefined,
        installments: Number(body["installments"] ?? 1) || 1,
        cardToken: body["card_token"] ? String(body["card_token"]) : undefined,
        cardPaymentToken: body["card_payment_token"] ? String(body["card_payment_token"]) : undefined,
        preferredPsp: body["psp_key"] ? String(body["psp_key"]) : undefined,
        origin: ctx.origin,
      });
      if (result.ok && result.status === "paid") {
        await recordSplitTransfers({
          admin,
          workspaceId,
          chargeId,
          pspChargeRecordId: result.recordId,
          pspKey: result.pspKey,
          method,
          amountCents: Number(charge.amount_cents ?? 0),
          nativeSplit: ["asaas", "pagbank"].includes(result.pspKey),
        });
      }
      return jsonResponse(req, { data: result, error: null });
    }

    if (action === "psp-sync") {
      assertCan(ctx.access, "charges", "edit");
      const recordId = String(body["record_id"] ?? "").trim();
      if (!recordId) throw new ResponseError("Informe o registro multi-PSP.", 400);
      const result = await syncPspCharge({ admin, workspaceId, pspChargeRecordId: recordId });
      return jsonResponse(req, { data: result, error: null });
    }

    if (action === "psp-refund") {
      assertAdminRole(auth);
      const recordId = String(body["record_id"] ?? "").trim();
      const amountCents = body["amount_cents"] ? Number(body["amount_cents"]) : null;
      const { data: record } = await admin
        .from("cf_psp_charges")
        .select("*")
        .eq("id", recordId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!record) throw new ResponseError("Registro multi-PSP não encontrado.", 404);
      const { PSP_ADAPTERS } = await import("./adapters.server");
      const { openPspCredentials, loadPspRow } = await import("./service.server");
      const adapter = PSP_ADAPTERS[String(record.psp_key)];
      if (!adapter?.refund) throw new ResponseError("Este PSP não suporta estorno pelo adaptador.", 400);
      const row = await loadPspRow(admin, workspaceId, String(record.psp_key));
      const creds = await openPspCredentials(row);
      const result = await adapter.refund(String(record.psp_charge_id), amountCents, creds, {});
      if (result.ok) {
        await admin
          .from("cf_psp_charges")
          .update({ status: "refunded", updated_at: new Date().toISOString() })
          .eq("id", recordId);
        await admin
          .from("cf_charges")
          .update({ status: "refunded", updated_at: new Date().toISOString() })
          .eq("id", String(record.charge_id))
          .eq("workspace_id", workspaceId);
        // Etapa 60 — evento de saída: estorno realizado.
        try {
          const payload = {
            id: String(record.charge_id),
            charge_id: String(record.charge_id),
            psp_key: String(record.psp_key ?? ""),
            amount_cents: amountCents ?? null,
            refund_id: result.refundId ?? "",
          };
          const { dispatchWorkspaceWebhook } = await import("../advanced/webhooks.server");
          await dispatchWorkspaceWebhook({
            admin,
            workspaceId,
            event: "payment.refunded",
            dedupeKey: `payment.refunded:${recordId}`,
            data: payload,
          });
          const { dispatchIntegrationEvent } = await import("../advanced/integrations/dispatch.server");
          await dispatchIntegrationEvent(admin, workspaceId, "payment.refunded", payload);
        } catch {
          // best-effort
        }
      }
      return jsonResponse(req, { data: result, error: null });
    }

    // ── PIX Automático ──────────────────────────────────────────────────────
    if (action === "pix-auto-list") {
      assertCan(ctx.access, "charges", "view");
      const { data } = await admin
        .from("cf_pix_automatic_authorizations")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(100);
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    if (action === "pix-auto-create") {
      assertCan(ctx.access, "charges", "edit");
      const clientId = String(body["client_id"] ?? "").trim();
      const pspKey = String(body["psp_key"] ?? "").trim();
      if (!clientId || !pspKey) throw new ResponseError("Informe cliente e PSP.", 400);
      const created = await createPixAutomaticAuthorization({
        admin,
        workspaceId,
        clientId,
        contractId: body["contract_id"] ? String(body["contract_id"]) : undefined,
        pspKey,
        periodicity: String(body["periodicity"] ?? "monthly"),
        customDays: Number(body["custom_days"] ?? 0),
        amountCents: Number(body["amount_cents"] ?? 0),
        maxAmountCents: Number(body["max_amount_cents"] ?? body["amount_cents"] ?? 0),
        nextChargeDate: body["next_charge_date"] ? String(body["next_charge_date"]) : undefined,
      });
      return jsonResponse(req, { data: created, error: null });
    }

    if (action === "pix-auto-status") {
      assertCan(ctx.access, "charges", "edit");
      const id = String(body["id"] ?? "").trim();
      const status = String(body["status"] ?? "").trim();
      if (!id || !status) throw new ResponseError("Informe a autorização e o status.", 400);
      const updated = await updatePixAutomaticStatus({
        admin,
        workspaceId,
        authorizationId: id,
        status,
        reason: body["reason"] ? String(body["reason"]) : undefined,
      });
      return jsonResponse(req, { data: updated, error: null });
    }

    // ── Split ───────────────────────────────────────────────────────────────
    if (action === "split-recipients") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_split_recipients")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false });
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      assertAdminRole(auth);
      const name = String(body["name"] ?? "").trim();
      if (!name) throw new ResponseError("Informe o nome do recebedor.", 400);
      const { data, error } = await admin
        .from("cf_split_recipients")
        .insert({
          workspace_id: workspaceId,
          name,
          document: String(body["document"] ?? ""),
          email: String(body["email"] ?? ""),
          psp_key: String(body["psp_key"] ?? ""),
          psp_recipient_id: String(body["psp_recipient_id"] ?? ""),
          kind: String(body["kind"] ?? "partner"),
          is_active: body["is_active"] !== false,
        })
        .select("*")
        .single();
      if (error) throw new ResponseError("Não foi possível salvar. Confira os dados informados.", 400);
      return jsonResponse(req, { data, error: null });
    }

    if (action === "split-rules") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_split_rules")
          .select("*, cf_split_recipients(id, name, psp_key, psp_recipient_id)")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false });
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      assertAdminRole(auth);
      const recipientId = String(body["recipient_id"] ?? "").trim();
      if (!recipientId) throw new ResponseError("Informe o recebedor.", 400);
      const { data: recipient } = await admin.from("cf_split_recipients").select("id").eq("id", recipientId).eq("workspace_id", workspaceId).maybeSingle();
      if (!recipient) throw new ResponseError("Recebedor não encontrado nesta empresa.", 400);
      const { data, error } = await admin
        .from("cf_split_rules")
        .insert({
          workspace_id: workspaceId,
          recipient_id: recipientId,
          name: String(body["name"] ?? "Regra de split"),
          split_type: body["split_type"] === "fixed" ? "fixed" : "percentage",
          percentage: Number(body["percentage"] ?? 0),
          fixed_cents: Number(body["fixed_cents"] ?? 0),
          applies_to: String(body["applies_to"] ?? "all"),
          is_active: body["is_active"] !== false,
        })
        .select("*")
        .single();
      if (error) throw new ResponseError("Não foi possível salvar. Confira os dados informados.", 400);
      return jsonResponse(req, { data, error: null });
    }

    if (action === "split-transfers") {
      assertCan(ctx.access, "charges", "view");
      const { data } = await admin
        .from("cf_split_transfers")
        .select("*, cf_split_recipients(name)")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(200);
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    // ── Webhooks recebidos ──────────────────────────────────────────────────
    if (action === "psp-webhooks") {
      assertCan(ctx.access, "charges", "view");
      const { data } = await admin
        .from("cf_psp_webhook_events")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("received_at", { ascending: false })
        .limit(100);
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    return jsonResponse(req, { data: null, error: "Ação multi-PSP não encontrada." }, 404);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    return jsonResponse(
      req,
      { data: null, error: "Não foi possível concluir a operação multi-PSP." },
      500,
    );
  }
}

export async function loadPspRowForWebhook(admin: SupabaseClient, workspaceId: string, pspKey: string) {
  return loadPspRow(admin, workspaceId, pspKey);
}
