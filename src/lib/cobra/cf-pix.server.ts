import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { decryptSecret, encryptSecret, maskLast4, sha256Hex } from "./crypto.server";
import { dispatchEvolutionMessage, loadEvolutionCredentials } from "./evolution.server";
import { ensurePortalLink } from "./portal.server";
import {
  extractMercadoPagoError,
  loadMercadoPagoCredentials,
  sendPaymentConfirmedWhatsAppOnce,
  verifyAndSyncChargePayment,
} from "./mercadopago.server";
import {
  assertAdminRole,
  getSupabaseUrl,
  requireAuthContext,
  ResponseError,
} from "./supabase.server";
import {
  formatCurrencyBRL,
  formatDateBR,
  isValidCpf,
  maskCpfDisplay,
  renderTemplate,
} from "./validators.server";

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const { auth, admin } = await requireAuthContext(req);
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "";
    const origin = new URL(req.url).origin;

    // Etapa 33 — Mercado Pago depende do recurso int_mercadopago habilitado para a empresa.
    if (!(req.method === "GET" && action === "config")) {
      const { assertFeature } = await import("./feature-access.server");
      await assertFeature(admin, auth.workspaceId, "int_mercadopago", auth.userId);
    }

    // =========================================================================
    // Fase 52 — ações de robustez PIX (configurações, conciliação, taxas,
    // antifraude, disputas, dashboard e regeneração) em módulo dedicado.
    // =========================================================================
    if (
      action === "pix-settings" ||
      action === "pix-reconcile" ||
      action === "pix-fee-report" ||
      action === "pix-dashboard" ||
      action === "pix-regenerate" ||
      action === "pix-reconciliation-list" ||
      action === "pix-reconciliation-reprocess" ||
      action === "antifraud-list" ||
      action === "antifraud-block" ||
      action === "antifraud-release" ||
      action === "antifraud-alert-review" ||
      action === "disputes" ||
      action === "dispute-save" ||
      action === "dispute-event" ||
      action === "dispute-sync"
    ) {
      const { handlePixAdmin } = await import("./advanced/pix-admin.server");
      return await handlePixAdmin({
        req,
        admin,
        auth,
        action,
        origin,
        assertAdminRole,
      });
    }

    // =========================================================================
    // GET ?action=config — credenciais Mercado Pago mascaradas + URL do webhook
    // =========================================================================
    if (req.method === "GET" && action === "config") {
      const { data } = await admin
        .from("cf_mp_credentials")
        .select(
          "public_key, access_token_ciphertext, access_token_last4, webhook_secret_ciphertext, webhook_secret_last4, environment, pix_enabled, updated_at",
        )
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();

      return jsonResponse(req, {
        data: {
          public_key: data?.public_key ?? "",
          has_access_token: Boolean(data?.access_token_ciphertext),
          access_token_masked: maskLast4(data?.access_token_last4),
          has_webhook_secret: Boolean(data?.webhook_secret_ciphertext),
          webhook_secret_masked: maskLast4(data?.webhook_secret_last4),
          environment: data?.environment === "production" ? "production" : "sandbox",
          pix_enabled: data?.pix_enabled !== false,
          webhook_url: `${new URL(req.url).origin}/api/public/cf-webhook-mp?workspace=${encodeURIComponent(auth.workspaceId)}`,
          updated_at: data?.updated_at ?? null,
        },
        error: null,
      });
    }

    // =========================================================================
    // PUT ?action=config — salva credenciais criptografadas em AES-256-GCM
    // =========================================================================
    if (req.method === "PUT" && action === "config") {
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const { data: existing } = await admin
        .from("cf_mp_credentials")
        .select(
          "access_token_ciphertext, access_token_last4, webhook_secret_ciphertext, webhook_secret_last4",
        )
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();

      const rawToken = typeof body.access_token === "string" ? body.access_token.trim() : "";
      let tokenCipher = existing?.access_token_ciphertext ?? "";
      let tokenLast4 = existing?.access_token_last4 ?? "";
      if (rawToken.length > 0) {
        tokenCipher = await encryptSecret(rawToken, "mercadopago");
        tokenLast4 = rawToken.slice(-4);
      }

      const rawWebhook = typeof body.webhook_secret === "string" ? body.webhook_secret.trim() : "";
      let webhookCipher = existing?.webhook_secret_ciphertext ?? null;
      let webhookLast4 = existing?.webhook_secret_last4 ?? null;
      if (body.clear_webhook_secret === true) {
        webhookCipher = null;
        webhookLast4 = null;
      } else if (rawWebhook.length > 0) {
        webhookCipher = await encryptSecret(rawWebhook, "mercadopago");
        webhookLast4 = rawWebhook.slice(-4);
      }

      const environment = body.environment === "production" ? "production" : "sandbox";

      const { error } = await admin.from("cf_mp_credentials").upsert(
        {
          workspace_id: auth.workspaceId,
          public_key: String(body.public_key ?? "")
            .trim()
            .slice(0, 160),
          access_token_ciphertext: tokenCipher,
          access_token_last4: tokenLast4,
          webhook_secret_ciphertext: webhookCipher,
          webhook_secret_last4: webhookLast4,
          environment,
          pix_enabled: body.pix_enabled !== false,
          // Etapa 44 — token novo invalida o recebedor conhecido até nova validação.
          ...(rawToken.length > 0 ? { mp_user_id: "" } : {}),
          updated_by: auth.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id" },
      );

      if (error) {
        return jsonResponse(
          req,
          { data: null, error: "Erro ao salvar credenciais do Mercado Pago." },
          500,
        );
      }

      await admin.from("cf_audit_logs").insert({
        workspace_id: auth.workspaceId,
        actor_user_id: auth.userId,
        action: "mercadopago.credentials_updated",
        entity_type: "mp_credentials",
        entity_id: auth.workspaceId,
        metadata: {
          environment,
          access_token_last4: tokenLast4,
          has_webhook_secret: Boolean(webhookCipher),
        },
      });

      return jsonResponse(req, {
        data: {
          saved: true,
          has_access_token: Boolean(tokenCipher),
          access_token_masked: maskLast4(tokenLast4),
          has_webhook_secret: Boolean(webhookCipher),
          webhook_secret_masked: maskLast4(webhookLast4),
          environment,
        },
        error: null,
      });
    }

    // =========================================================================
    // POST ?action=test — testa conexão real via GET /users/me
    // =========================================================================
    if (req.method === "POST" && action === "test") {
      assertAdminRole(auth);
      const creds = await loadMercadoPagoCredentials(admin, auth.workspaceId);
      if (!creds) {
        return jsonResponse(
          req,
          { data: null, error: "Salve o Access Token do Mercado Pago antes de testar a conexão." },
          400,
        );
      }

      const resp = await fetch("https://api.mercadopago.com/users/me", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(12_000),
      });
      const userData = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return jsonResponse(req, { data: null, error: extractMercadoPagoError(userData) }, 400);
      }

      // Etapa 44 — persiste o ID da conta recebedora para validar collector_id nos pagamentos.
      const mpUserId = String(userData.id ?? "").trim();
      if (mpUserId) {
        await admin
          .from("cf_mp_credentials")
          .update({ mp_user_id: mpUserId, updated_at: new Date().toISOString() })
          .eq("workspace_id", auth.workspaceId);
      }

      return jsonResponse(req, {
        data: {
          connected: true,
          account_id: String(userData.id ?? ""),
          nickname: String(userData.nickname ?? ""),
          email: String(userData.email ?? ""),
          site_id: String(userData.site_id ?? "MLB"),
          environment: creds.environment,
          checked_at: new Date().toISOString(),
        },
        error: null,
      });
    }

    // =========================================================================
    // POST ?action=create — emite PIX real no Mercado Pago + opcional envio WhatsApp
    // =========================================================================
    if (req.method === "POST" && action === "create") {
      // Auditoria Etapa 5: permissão de cobrança validada no backend.
      {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "charges",
          "edit",
        );
      }
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const chargeId = String(body.charge_id ?? "").trim();
      if (!chargeId) {
        return jsonResponse(
          req,
          { data: null, error: "Informe a cobrança para gerar o PIX." },
          400,
        );
      }

      const { data: charge } = await admin
        .from("cf_charges")
        .select(
          "*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext, company_name)",
        )
        .eq("id", chargeId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();

      if (!charge) {
        return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);
      }

      const creds = await loadMercadoPagoCredentials(admin, auth.workspaceId);
      if (!creds || !creds.pixEnabled) {
        return jsonResponse(
          req,
          {
            data: null,
            error: "Configure e ative o Mercado Pago PIX em Integrações antes de gerar cobranças.",
          },
          400,
        );
      }

      const client = (charge.cf_clients ?? {}) as Record<string, unknown>;
      const payerEmail = String(body.payer_email ?? client.email ?? "").trim();
      if (!payerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail)) {
        return jsonResponse(
          req,
          {
            data: null,
            error:
              "Informe um e-mail válido do pagador (diferente da conta recebedora Mercado Pago).",
          },
          400,
        );
      }

      const fullName = String(body.payer_name ?? client.name ?? "").trim();
      const nameParts = fullName.split(/\s+/).filter(Boolean);
      if (nameParts.length < 2) {
        return jsonResponse(
          req,
          {
            data: null,
            error:
              "Informe nome e sobrenome completos do pagador para emitir o PIX no Mercado Pago.",
          },
          400,
        );
      }
      const firstName = nameParts[0];
      const lastName = nameParts.slice(1).join(" ");

      // CPF obrigatório para Mercado Pago PIX: usa o informado ou descriptografa o CPF salvo no cliente
      const rawBodyCpf = String(body.payer_cpf ?? "").replace(/\D/g, "");
      let resolvedCpf = "";
      if (rawBodyCpf.length > 0) {
        if (!isValidCpf(rawBodyCpf)) {
          return jsonResponse(
            req,
            { data: null, error: "CPF do pagador inválido. Informe um CPF válido com 11 dígitos." },
            400,
          );
        }
        resolvedCpf = rawBodyCpf;
      } else if (typeof client.cpf_ciphertext === "string" && client.cpf_ciphertext.length > 0) {
        const decrypted = await decryptSecret(client.cpf_ciphertext, "client_cpf").catch(() => "");
        if (decrypted && isValidCpf(decrypted)) {
          resolvedCpf = decrypted;
        }
      }

      if (!resolvedCpf || !isValidCpf(resolvedCpf)) {
        return jsonResponse(
          req,
          {
            data: null,
            error: "CPF do pagador é obrigatório para gerar cobrança PIX no Mercado Pago.",
          },
          400,
        );
      }

      // Persiste CPF criptografado no cadastro do cliente caso tenha sido informado agora
      if (rawBodyCpf.length === 11 && charge.client_id) {
        const cpfMasked = maskCpfDisplay(rawBodyCpf);
        const cpfHash = await sha256Hex(`${auth.workspaceId}:${rawBodyCpf}`);
        const cpfCiphertext = await encryptSecret(rawBodyCpf, "client_cpf");
        await admin
          .from("cf_clients")
          .update({
            cpf_masked: cpfMasked,
            cpf_digits_hash: cpfHash,
            cpf_ciphertext: cpfCiphertext,
            ...(payerEmail && !client.email ? { email: payerEmail } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("id", charge.client_id)
          .eq("workspace_id", auth.workspaceId);
      }

      // Fase 52 — antifraude configurável antes de emitir novo PIX.
      {
        const { checkAntifraudForCharge } = await import("./advanced/pix-robustez.server");
        const verdict = await checkAntifraudForCharge({
          admin,
          workspaceId: auth.workspaceId,
          clientId: String(charge.client_id ?? ""),
          chargeId: String(charge.id),
          amountCents: Number(charge.amount_cents ?? 0),
        });
        if (verdict.action === "block") {
          return jsonResponse(
            req,
            { data: { rule: verdict.ruleKey }, error: `Emissão bloqueada pelo antifraude: ${verdict.message}` },
            429,
          );
        }
      }

      // Fase 52 — expiração configurável por empresa (15/30/60/120/1440 min ou personalizada).
      const { loadPixSettings, registerPixCode, enqueueReconciliation } = await import(
        "./advanced/pix-robustez.server"
      );
      const pixSettings = await loadPixSettings(admin, auth.workspaceId);
      const externalRef = `cf_${charge.id}`;
      const expiresAt = new Date(Date.now() + pixSettings.expiration_minutes * 60 * 1000).toISOString();
      const amountReais = Number((Number(charge.amount_cents) / 100).toFixed(2));
      const notificationUrl = `${new URL(req.url).origin}/api/public/cf-webhook-mp?workspace=${encodeURIComponent(auth.workspaceId)}`;

      const payerPayload: Record<string, unknown> = {
        email: payerEmail,
        first_name: firstName,
        last_name: lastName,
        identification: {
          type: "CPF",
          number: resolvedCpf,
        },
      };

      // Auditoria Etapa 5: chave de idempotência estável por cobrança evita PIX duplicado em duplo clique/retry.
      const idempotencyKey = req.headers.get("x-idempotency-key") || `${externalRef}_${charge.amount_cents}`;

      const mpResp = await fetch("https://api.mercadopago.com/v1/payments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          transaction_amount: amountReais,
          description: `${charge.title} (#${charge.charge_code})`.slice(0, 120),
          payment_method_id: "pix",
          external_reference: externalRef,
          notification_url: notificationUrl,
          payer: payerPayload,
          date_of_expiration: expiresAt,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      const mpData = (await mpResp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!mpResp.ok) {
        return jsonResponse(req, { data: null, error: extractMercadoPagoError(mpData) }, 400);
      }

      // Etapa 44 — registra o recebedor (collector_id) quando ainda não conhecido.
      const createdCollector = String(mpData.collector_id ?? "").trim();
      if (createdCollector) {
        await admin
          .from("cf_mp_credentials")
          .update({ mp_user_id: createdCollector })
          .eq("workspace_id", auth.workspaceId)
          .eq("mp_user_id", "");
      }

      const txData = ((mpData.point_of_interaction as Record<string, unknown> | undefined)
        ?.transaction_data ?? {}) as Record<string, unknown>;
      const qrCode = String(txData.qr_code ?? "").trim();
      const qrCodeBase64 = String(txData.qr_code_base64 ?? "").trim();
      const ticketUrl = String(txData.ticket_url ?? "").trim();
      const mpPaymentId = String(mpData.id ?? "").trim();

      if (!mpPaymentId || (!qrCode && !qrCodeBase64)) {
        return jsonResponse(
          req,
          {
            data: null,
            error:
              "O Mercado Pago não retornou QR Code PIX. Verifique se há uma chave PIX ativa na conta recebedora.",
          },
          502,
        );
      }

      const { data: updatedCharge, error: upErr } = await admin
        .from("cf_charges")
        .update({
          mp_payment_id: mpPaymentId,
          mp_external_reference: externalRef,
          mp_status_detail: String(mpData.status_detail ?? "pending_waiting_transfer"),
          mp_last_checked_at: new Date().toISOString(),
          pix_qr_code: qrCode,
          pix_qr_code_base64: qrCodeBase64,
          pix_ticket_url: ticketUrl,
          pix_expires_at: String(mpData.date_of_expiration ?? expiresAt),
          updated_at: new Date().toISOString(),
        })
        .eq("id", charge.id)
        .eq("workspace_id", auth.workspaceId)
        .select(
          "*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext, company_name)",
        )
        .single();

      if (upErr || !updatedCharge) {
        return jsonResponse(
          req,
          { data: null, error: "PIX gerado, mas falhou ao atualizar cobrança local." },
          500,
        );
      }

      // Fase 52 — histórico de QR Codes + fila de conciliação automática independente do webhook.
      await registerPixCode(admin, {
        workspaceId: auth.workspaceId,
        chargeId: String(charge.id),
        mpPaymentId,
        externalRef,
        qrCode,
        qrCodeBase64,
        ticketUrl,
        amountCents: Number(charge.amount_cents ?? 0),
        expiresAt: String(mpData.date_of_expiration ?? expiresAt),
        createdBy: auth.userId,
      }).catch(() => undefined);
      await enqueueReconciliation(admin, {
        workspaceId: auth.workspaceId,
        chargeId: String(charge.id),
        mpPaymentId,
      }).catch(() => undefined);

      // Envio automático via WhatsApp (QR Code + Chave PIX Copia e Cola) se solicitado
      let whatsappResult: Record<string, unknown> | null = null;
      if (body.send_whatsapp === true) {
        whatsappResult = await sendChargePixOnWhatsApp(
          admin,
          auth.workspaceId,
          updatedCharge,
          undefined,
          origin,
        );
      }

      const rawClientOut = (updatedCharge.cf_clients ?? null) as Record<string, unknown> | null;
      const sanitizedCharge = {
        ...updatedCharge,
        cf_clients: rawClientOut
          ? (() => {
              const { cpf_ciphertext, ...rest } = rawClientOut;
              return { ...rest, has_cpf: Boolean(cpf_ciphertext) };
            })()
          : null,
      };

      return jsonResponse(
        req,
        { data: { charge: sanitizedCharge, whatsapp: whatsappResult }, error: null },
        201,
      );
    }

    // =========================================================================
    // POST ?action=verify — consulta GET /v1/payments/:id e sincroniza via RPC atômica
    // =========================================================================
    if (req.method === "POST" && action === "verify") {
      // Etapa 26: verificação de pagamento exige a mesma permissão de cobrança do backend.
      {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "charges",
          "edit",
        );
      }
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const chargeId = String(body.charge_id ?? "").trim();
      const { data: charge } = await admin
        .from("cf_charges")
        .select("*, cf_clients(id, name, phone_sanitized)")
        .eq("id", chargeId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();

      if (!charge) return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);

      const creds = await loadMercadoPagoCredentials(admin, auth.workspaceId);
      if (!creds) {
        return jsonResponse(
          req,
          { data: null, error: "Credenciais Mercado Pago não configuradas." },
          400,
        );
      }

      const synced = await verifyAndSyncChargePayment({
        admin,
        workspaceId: auth.workspaceId,
        charge,
        accessToken: creds.accessToken,
        source: "manual_or_polling_verify",
      });

      if (synced.transitionedToPaid) {
        await sendPaymentConfirmedWhatsAppOnce(admin, auth.workspaceId, charge, origin);
      }

      return jsonResponse(req, {
        data: {
          charge: synced.updatedCharge,
          mp_status: synced.mpStatus,
          mp_status_detail: synced.mpStatusDetail,
          transitioned_to_paid: synced.transitionedToPaid,
        },
        error: null,
      });
    }

    // =========================================================================
    // POST ?action=send-whatsapp — dispara cobrança PIX (QR Code + Chave Copia e Cola)
    // =========================================================================
    if (req.method === "POST" && action === "send-whatsapp") {
      // Etapa 26: disparo de cobrança no WhatsApp exige permissão de edição de cobranças.
      {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "charges",
          "edit",
        );
      }
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const chargeId = String(body.charge_id ?? "").trim();
      const { data: charge } = await admin
        .from("cf_charges")
        .select("*, cf_clients(id, name, phone_sanitized)")
        .eq("id", chargeId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();

      if (!charge) return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);

      const result = await sendChargePixOnWhatsApp(
        admin,
        auth.workspaceId,
        charge,
        typeof body.custom_message === "string" ? body.custom_message : undefined,
        origin,
      );

      if (!result.ok) {
        return jsonResponse(
          req,
          { data: result, error: String(result.error || "Falha ao enviar no WhatsApp.") },
          400,
        );
      }
      return jsonResponse(req, { data: result, error: null });
    }

    // =========================================================================
    // POST ?action=refund — estorno total/parcial no Mercado Pago (idempotente)
    // =========================================================================
    if (req.method === "POST" && action === "refund") {
      assertAdminRole(auth);
      {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "charges",
          "edit",
        );
      }
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const chargeId = String(body.charge_id ?? "").trim();
      const { data: charge } = await admin
        .from("cf_charges")
        .select("*, cf_clients(id, name, phone_sanitized)")
        .eq("id", chargeId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!charge) return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);
      if (String(charge.status ?? "") !== "paid") {
        return jsonResponse(
          req,
          { data: null, error: "Somente cobranças pagas podem ser estornadas." },
          400,
        );
      }
      const mpPaymentId = String(charge.mp_payment_id ?? "").trim();
      if (!mpPaymentId) {
        return jsonResponse(
          req,
          { data: null, error: "Cobrança sem pagamento Mercado Pago vinculado." },
          400,
        );
      }
      const creds = await loadMercadoPagoCredentials(admin, auth.workspaceId);
      if (!creds) {
        return jsonResponse(req, { data: null, error: "Credenciais Mercado Pago não configuradas." }, 400);
      }
      const paidCents = Number(charge.paid_amount_cents ?? charge.amount_cents ?? 0);
      const requestedCents =
        body.amount_cents !== undefined ? Math.round(Number(body.amount_cents)) : paidCents;
      if (!Number.isFinite(requestedCents) || requestedCents <= 0 || requestedCents > paidCents) {
        return jsonResponse(
          req,
          { data: null, error: "Valor de estorno inválido (deve ser maior que zero e até o valor pago)." },
          400,
        );
      }
      const idempotencyKey = `refund_${charge.id}_${requestedCents}`;
      const { data: existingRefund } = await admin
        .from("cf_mp_refunds")
        .select("id, status, mp_refund_id")
        .eq("workspace_id", auth.workspaceId)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (existingRefund && existingRefund.status === "approved") {
        return jsonResponse(req, {
          data: { refunded: true, idempotent: true, mp_refund_id: existingRefund.mp_refund_id },
          error: null,
        });
      }
      const { data: refundRow } = await admin
        .from("cf_mp_refunds")
        .insert({
          workspace_id: auth.workspaceId,
          charge_id: charge.id,
          mp_payment_id: mpPaymentId,
          amount_cents: requestedCents,
          status: "pending",
          idempotency_key: idempotencyKey,
          requested_by: auth.userId,
        })
        .select("id")
        .single();

      const mpResp = await fetch(
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpPaymentId)}/refunds`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.accessToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({ amount: Number((requestedCents / 100).toFixed(2)) }),
          signal: AbortSignal.timeout(15_000),
        },
      );
      const mpData = (await mpResp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!mpResp.ok) {
        const message = extractMercadoPagoError(mpData);
        if (refundRow?.id) {
          await admin
            .from("cf_mp_refunds")
            .update({ status: "rejected", error_detail: message.slice(0, 300), updated_at: new Date().toISOString() })
            .eq("id", refundRow.id);
        }
        return jsonResponse(req, { data: null, error: message }, 400);
      }
      const mpRefundId = String(mpData.id ?? "");
      if (refundRow?.id) {
        await admin
          .from("cf_mp_refunds")
          .update({ status: "approved", mp_refund_id: mpRefundId, updated_at: new Date().toISOString() })
          .eq("id", refundRow.id);
      }
      // Reconsulta oficial para sincronizar o status da cobrança (nunca confia só na resposta do estorno).
      const synced = await verifyAndSyncChargePayment({
        admin,
        workspaceId: auth.workspaceId,
        charge: charge as Record<string, unknown>,
        accessToken: creds.accessToken,
        source: "refund",
      }).catch(() => null);
      await admin.from("cf_audit_logs").insert({
        workspace_id: auth.workspaceId,
        actor_user_id: auth.userId,
        action: "mercadopago.refund_requested",
        entity_type: "charge",
        entity_id: String(charge.id),
        metadata: { amount_cents: requestedCents, mp_refund_id: mpRefundId },
      });
      return jsonResponse(req, {
        data: {
          refunded: true,
          mp_refund_id: mpRefundId,
          amount_cents: requestedCents,
          charge_status: synced?.updatedCharge?.status ?? charge.status,
        },
        error: null,
      });
    }

    return jsonResponse(req, { data: null, error: "Ação PIX inválida." }, 400);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    // Etapa 47 — auditoria: erro interno sanitizado (sem tokens, chaves ou stack).
    const { sanitizeErrorText } = await import("./advanced/health-utils");
    return jsonResponse(
      req,
      {
        data: null,
        error: sanitizeErrorText(
          err instanceof Error ? err.message : "Erro ao processar pagamento PIX.",
        ),
      },
      500,
    );
  }
}

async function sendChargePixOnWhatsApp(
  admin: Awaited<ReturnType<typeof import("./supabase.server").createAdminClient>>,
  workspaceId: string,
  charge: Record<string, unknown>,
  customMessage?: string,
  origin?: string,
): Promise<Record<string, unknown>> {
  const client = (charge.cf_clients ?? {}) as Record<string, unknown>;
  const phone = String(client.phone_sanitized ?? "");
  if (!phone) {
    return { ok: false, error: "Cliente sem número de WhatsApp cadastrado." };
  }

  const pixCode = String(charge.pix_qr_code ?? "").trim();
  const pixBase64 = String(charge.pix_qr_code_base64 ?? "").trim();
  if (!pixCode && !pixBase64) {
    return {
      ok: false,
      error: "Gere o QR Code PIX no Mercado Pago antes de enviar esta cobrança no WhatsApp.",
    };
  }

  const expiresAtRaw = charge.pix_expires_at ? String(charge.pix_expires_at) : "";
  if (expiresAtRaw && new Date(expiresAtRaw).getTime() <= Date.now()) {
    return {
      ok: false,
      error: "O QR Code PIX desta cobrança expirou. Gere um novo PIX antes de enviar no WhatsApp.",
    };
  }

  const [{ data: ws }, evoCreds] = await Promise.all([
    admin.from("cf_workspaces").select("name").eq("id", workspaceId).maybeSingle(),
    loadEvolutionCredentials(admin, workspaceId),
  ]);

  const template =
    customMessage?.trim() ||
    String(
      evoCreds?.rawRow?.tpl_charge_pix ??
        "Olá {{nome}}! Sua cobrança #{{codigo}} ({{descricao}}) no valor de {{valor}} com vencimento em {{vencimento}} está disponível.\n\nUse o QR Code acima ou copie a chave PIX abaixo:\n{{pix_copia_cola}}",
    );

  // Link individual do portal do cliente — incluído automaticamente em toda mensagem de cobrança
  const portal = await ensurePortalLink(
    admin,
    workspaceId,
    String(charge.client_id ?? ""),
    origin,
  ).catch(() => null);
  const portalUrl = portal?.url ?? "";
  // Auditoria Etapa 5: não enviar cobrança sem o link individual do portal do cliente.
  if (!portalUrl) {
    return {
      ok: false,
      error: "Não foi possível gerar o link individual do portal do cliente. Tente novamente.",
    };
  }

  const renderedBase = renderTemplate(template, {
    nome: String(client.name ?? "Cliente"),
    primeiro_nome: String(client.name ?? "Cliente").split(/\s+/)[0] || "Cliente",
    codigo: String(charge.charge_code ?? ""),
    descricao: String(charge.title ?? ""),
    valor: formatCurrencyBRL(Number(charge.amount_cents ?? 0)),
    vencimento: formatDateBR(String(charge.due_date ?? "")),
    pix_copia_cola: pixCode,
    link_pagamento: String(charge.pix_ticket_url ?? ""),
    codigo_pix: pixCode,
    link_portal: portalUrl,
    empresa: String(ws?.name ?? "Nossa empresa"),
  }).trim();
  const rendered =
    portalUrl && !renderedBase.includes(portalUrl)
      ? `${renderedBase}\n\nAcompanhe sua cobrança no portal: ${portalUrl}`
      : renderedBase;

  const dispatch = await dispatchEvolutionMessage({
    admin,
    workspaceId,
    phoneRaw: phone,
    message: rendered,
    eventType: "charge_pix",
    clientId: String(charge.client_id ?? ""),
    chargeId: String(charge.id ?? ""),
    qrCodeBase64: pixBase64,
    qrCaption: `QR Code PIX — ${charge.title} (${formatCurrencyBRL(Number(charge.amount_cents ?? 0))}) · Venc. ${formatDateBR(String(charge.due_date ?? ""))}`,
    followUpText: pixCode || null,
    maxRetries: 2,
  });

  if (dispatch.ok) {
    await admin
      .from("cf_charges")
      .update({
        whatsapp_sent_at: new Date().toISOString(),
        whatsapp_send_count: Number(charge.whatsapp_send_count ?? 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", charge.id)
      .eq("workspace_id", workspaceId);
  }

  return dispatch as unknown as Record<string, unknown>;
}
