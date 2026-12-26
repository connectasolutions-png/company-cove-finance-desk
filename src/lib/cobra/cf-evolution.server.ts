import { handleCorsPreflight, jsonResponse } from "./cors.server";
import {
  saveEvolutionConfiguration,
  controlEvolutionConfiguration,
} from "./evolution-config.server";
import { safeEvolutionConfig } from "./evolution-control.server";
import {
  dispatchEvolutionMessage,
  getEvolutionQuotaUsage,
  listEvolutionInstances,
  loadEvolutionCredentials,
} from "./evolution.server";
import { assertAdminRole, requireAuthContext, ResponseError } from "./supabase.server";
import { assertWithinLimit } from "./plan-limits.server";
import { ensurePortalLink } from "./portal.server";
import {
  clampAntiBanSettings,
  formatCurrencyBRL,
  formatDateBR,
  normalizeTemplateNewlines,
  renderTemplate,
  type AntiBanSettings,
} from "./validators.server";

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const { auth, admin } = await requireAuthContext(req);
    assertAdminRole(auth);
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "";

    // Etapa 33 — Evolution API / WhatsApp dependem dos recursos habilitados para a empresa.
    {
      const { assertAnyFeature } = await import("./feature-access.server");
      await assertAnyFeature(admin, auth.workspaceId, ["int_evolution", "int_whatsapp"], auth.userId);
    }

    if (req.method === "POST" && action === "configure_webhook") {
      const { installEvolutionWebhook } = await import("./evolution-webhook-setup.server");
      const data = await installEvolutionWebhook(admin, auth.workspaceId, url.origin);
      const logged = await admin
        .from("cf_platform_audit_logs")
        .insert({
          actor_user_id: auth.userId,
          action: "evolution.webhook_configured",
          details: { workspace_id: auth.workspaceId },
        });
      if (logged.error)
        throw new ResponseError(
          "Webhook configurado, mas não foi possível registrar o histórico.",
          500,
        );
      return jsonResponse(req, { data, error: null });
    }
    // =========================================================================
    // GET ?action=config — retorna config Evolution + Anti-Ban + cotas ao vivo
    // =========================================================================
    if (req.method === "GET" && (action === "config" || action === "")) {
      const [{ data: cfg, error: configError }, { data: ws }, usage, { data: globalConfig }] =
        await Promise.all([
          admin
            .from("cf_evolution_config")
            .select("*")
            .eq("workspace_id", auth.workspaceId)
            .maybeSingle(),
          admin.from("cf_workspaces").select("slug").eq("id", auth.workspaceId).maybeSingle(),
          getEvolutionQuotaUsage(admin, auth.workspaceId),
          admin
            .from("cf_platform_evolution_config")
            .select("base_url,selected_instance")
            .eq("id", "global")
            .maybeSingle(),
        ]);
      if (configError)
        throw new ResponseError("Não foi possível carregar a configuração desta empresa.", 500);

      const safeSettings = clampAntiBanSettings((cfg ?? {}) as Partial<AntiBanSettings>);
      // Etapa 67 — empresa cliente de comprador White Label com Evolution API própria:
      // o cliente final não visualiza URL, API Key nem configurações técnicas do parceiro.
      const { data: partnerLink } = await admin
        .from("cf_partner_workspaces")
        .select("partner_id")
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      let partnerManaged = false;
      let partnerInstanceStatus = "";
      let partnerPhone = "";
      let partnerLastSeen: string | null = null;
      let partnerLastError: string | null = null;
      if (partnerLink?.partner_id) {
        const [{ data: pcfg }, { data: pinst }] = await Promise.all([
          admin
            .from("cf_partner_evolution_config")
            .select("mode, active, base_url, api_key_ciphertext")
            .eq("partner_id", partnerLink.partner_id)
            .maybeSingle(),
          admin
            .from("cf_evolution_instances")
            .select("status, phone_number, instance_name, last_seen_at, last_error")
            .eq("workspace_id", auth.workspaceId)
            .maybeSingle(),
        ]);
        partnerLastSeen = pinst?.last_seen_at ? String(pinst.last_seen_at) : null;
        partnerLastError = pinst?.last_error ? String(pinst.last_error) : null;
        const partnerActive = !pcfg || pcfg.active !== false;
        const partnerMode = pcfg?.mode === "own" ? "own" : "platform";
        let credsReady = false;
        if (partnerActive) {
          if (partnerMode === "own") {
            credsReady = Boolean(pcfg?.base_url && pcfg?.api_key_ciphertext);
          } else {
            // Modo plataforma (padrão): infraestrutura central configurada pelo administrador principal.
            const { centralEvolutionAvailable } = await import("./advanced/partner-evolution.server");
            credsReady = await centralEvolutionAvailable(admin);
          }
        }
        partnerManaged = Boolean(partnerActive && credsReady);
        partnerInstanceStatus = String(pinst?.status ?? "not_connected");
        partnerPhone = String(pinst?.phone_number ?? "");
      }
      return jsonResponse(req, {
        data: {
          ...safeEvolutionConfig(cfg),
          partner_managed: partnerManaged,
          partner_instance_status: partnerInstanceStatus,
          partner_phone: partnerPhone,
          ...(partnerManaged
            ? { last_checked_at: partnerLastSeen, last_error: partnerLastError }
            : {}),
          ...(partnerManaged
            ? { base_url: "", selected_instance: "", has_api_key: false, has_auth_token: false, api_key_masked: "" }
            : {}),
          workspace_id: auth.workspaceId,
          global_config_available: await (async () => {
            const { centralEvolutionAvailable } = await import("./advanced/partner-evolution.server");
            return centralEvolutionAvailable(admin);
          })(),
          base_url: partnerManaged ? "" : (cfg?.base_url ?? ""),
          has_api_key: partnerManaged ? false : Boolean(cfg?.api_key_ciphertext),
          api_key_masked: partnerManaged ? "" : cfg?.api_key_ciphertext ? "Configurada" : "",
          selected_instance: partnerManaged ? "" : (cfg?.selected_instance ?? ""),
          auto_on_charge_created: cfg?.auto_on_charge_created !== false,
          auto_on_due_reminder: cfg?.auto_on_due_reminder !== false,
          auto_on_overdue: cfg?.auto_on_overdue !== false,
          auto_on_payment_confirmed: cfg?.auto_on_payment_confirmed !== false,
          auto_on_appointment_reminder: cfg?.auto_on_appointment_reminder !== false,
          tpl_charge_pix: normalizeTemplateNewlines(cfg?.tpl_charge_pix ?? ""),
          tpl_due_reminder: normalizeTemplateNewlines(cfg?.tpl_due_reminder ?? ""),
          tpl_overdue_notice: normalizeTemplateNewlines(cfg?.tpl_overdue_notice ?? ""),
          tpl_payment_confirmed: normalizeTemplateNewlines(cfg?.tpl_payment_confirmed ?? ""),
          tpl_appointment_reminder: normalizeTemplateNewlines(cfg?.tpl_appointment_reminder ?? ""),
          ...safeSettings,
          webhook_url: ws?.slug
            ? `${new URL(req.url).origin}/api/public/cf-webhook-evo?tenant=${encodeURIComponent(ws.slug)}`
            : "",
          usage: {
            sent_last_hour: usage.sentLastHour,
            sent_today: usage.sentToday,
          },
        },
        error: null,
      });
    }

    // =========================================================================
    // PUT ?action=config — salva URL (anti-SSRF), API Key criptografada, templates e Anti-Ban
    // =========================================================================
    if (req.method === "PUT" && (action === "config" || action === "")) {
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const { data: existing, error: readError } = await admin
        .from("cf_evolution_config")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (readError)
        throw new ResponseError("Não foi possível carregar a configuração antes de salvar.", 500);
      const extras: Record<string, unknown> = {
        ...clampAntiBanSettings({ ...existing, ...body } as Partial<AntiBanSettings>),
      };
      for (const key of [
        "auto_on_charge_created",
        "auto_on_due_reminder",
        "auto_on_overdue",
        "auto_on_payment_confirmed",
        "auto_on_appointment_reminder",
      ])
        if (typeof body[key] === "boolean") extras[key] = body[key];
      for (const key of [
        "tpl_charge_pix",
        "tpl_due_reminder",
        "tpl_overdue_notice",
        "tpl_payment_confirmed",
        "tpl_appointment_reminder",
      ])
        if (typeof body[key] === "string") extras[key] = body[key].slice(0, 1500);
      // webhook_url returned by this endpoint is a derived callback, not an editable URL.
      const { webhook_url: _callback, ...configurationInput } = body;
      const saved = await saveEvolutionConfiguration(
        admin,
        auth.workspaceId,
        auth.userId,
        existing,
        configurationInput,
        extras,
      );
      const usage = await getEvolutionQuotaUsage(admin, auth.workspaceId);
      return jsonResponse(req, {
        data: {
          saved: true,
          ...safeEvolutionConfig(saved),
          api_key_masked: saved.api_key_ciphertext ? "Configurada" : "",
          ...extras,
          usage: { sent_last_hour: usage.sentLastHour, sent_today: usage.sentToday },
        },
        error: null,
      });
    }

    if (req.method === "POST" && ["verify", "status", "qr", "disconnect"].includes(action)) {
      // Etapa 67 — empresa cliente de comprador White Label com Evolution API própria:
      // gera QR Code real na infraestrutura do parceiro, em instância exclusiva da empresa.
      if (action === "qr" || action === "status" || action === "disconnect" || action === "verify") {
        const { workspacePartnerEvolutionAction } = await import("./advanced/partner-evolution.server");
        const partnerOutcome = await workspacePartnerEvolutionAction(
          admin,
          auth.workspaceId,
          auth.userId,
          action === "verify" ? "status" : action,
        );
        if (partnerOutcome) {
          return jsonResponse(req, {
            data: { state: partnerOutcome.state, qr_code: partnerOutcome.qr_code },
            error: null,
          });
        }
      }
      const row = await admin
        .from("cf_evolution_config")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (row.error)
        throw new ResponseError("Não foi possível carregar a configuração da empresa.", 500);
      const data = await controlEvolutionConfiguration(
        admin,
        auth.workspaceId,
        auth.userId,
        row.data,
        action,
      );
      return jsonResponse(req, { data, error: null });
    }

    // =========================================================================
    // POST ?action=list_instances — SOMENTE LEITURA (GET /instance/fetchInstances)
    // =========================================================================
    if (req.method === "POST" && action === "list_instances") {
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const saved =
        body.base_url && body.api_key
          ? null
          : await loadEvolutionCredentials(admin, auth.workspaceId, false);
      const baseUrl = String(body.base_url ?? saved?.baseUrl ?? "").trim();
      const apiKey = String(body.api_key ?? saved?.apiKey ?? "").trim();

      if (!baseUrl || !apiKey) {
        return jsonResponse(
          req,
          { data: null, error: "Informe Base URL e API Key da Evolution API." },
          400,
        );
      }

      const instances = await listEvolutionInstances(baseUrl, apiKey);
      return jsonResponse(req, { data: { instances }, error: null });
    }

    // =========================================================================
    // POST ?action=send — Disparo individual, passo cadenciado em massa ou lote
    // =========================================================================
    if (req.method === "POST" && action === "send") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const rawMessage = String(body.message ?? "").trim();
      if (!rawMessage) {
        return jsonResponse(req, { data: null, error: "Digite a mensagem antes de enviar." }, 400);
      }

      const retries = Math.min(3, Math.max(1, Math.round(Number(body.retries ?? 2))));

      // Limite de mensagens do plano (backend)
      const batchSize = Array.isArray(body.recipients) ? Math.min(30, body.recipients.length) : 1;
      await assertWithinLimit(admin, auth.workspaceId, "messages", batchSize);

      // Modo lote direto (API-to-API) com teto seguro
      if (Array.isArray(body.recipients) && body.recipients.length > 0) {
        const recipients = body.recipients.slice(0, 30) as Array<{
          phone: string;
          name?: string;
          client_id?: string;
        }>;
        const results = [];
        let sent = 0;
        let failed = 0;
        let skipped = 0;

        for (const rec of recipients) {
          const personalized = renderTemplate(rawMessage, {
            nome: String(rec.name ?? "Cliente"),
          });
          const res = await dispatchEvolutionMessage({
            admin,
            workspaceId: auth.workspaceId,
            phoneRaw: rec.phone,
            message: personalized,
            eventType: "bulk",
            clientId: rec.client_id ?? null,
            isBulk: true,
            maxRetries: retries,
          });
          if (res.status === "sent") sent += 1;
          else if (res.status === "skipped_antiban") skipped += 1;
          else failed += 1;
          results.push(res);
        }

        return jsonResponse(req, {
          data: { sent, failed, skipped_antiban: skipped, results },
          error: null,
        });
      }

      // Modo individual ou passo cadenciado em massa
      const phone = String(body.phone ?? "").trim();
      const eventType = body.event_type === "bulk" ? "bulk" : "manual";
      const personalized = renderTemplate(rawMessage, {
        nome: String(body.recipient_name ?? "Cliente"),
      });

      // Auditoria Etapa 5: mensagem manual vinculada a uma cobrança também leva o link individual do portal.
      let finalMessage = personalized;
      let portalClientId = body.client_id ? String(body.client_id) : "";
      if (body.charge_id && !portalClientId) {
        const { data: ch } = await admin
          .from("cf_charges")
          .select("client_id")
          .eq("id", String(body.charge_id))
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        portalClientId = String(ch?.client_id ?? "");
      }
      if (body.charge_id) {
        if (!portalClientId) {
          return jsonResponse(
            req,
            { data: null, error: "Cobrança não encontrada para gerar o link do portal do cliente." },
            400,
          );
        }
        const portal = await ensurePortalLink(
          admin,
          auth.workspaceId,
          portalClientId,
          new URL(req.url).origin,
        ).catch(() => null);
        const portalUrl = portal?.url ?? "";
        if (!portalUrl) {
          return jsonResponse(
            req,
            {
              data: null,
              error: "Não foi possível gerar o link individual do portal do cliente. Tente novamente.",
            },
            400,
          );
        }
        if (!finalMessage.includes(portalUrl)) {
          finalMessage = `${finalMessage}\n\nAcompanhe sua cobrança no portal: ${portalUrl}`;
        }
      }

      const res = await dispatchEvolutionMessage({
        admin,
        workspaceId: auth.workspaceId,
        phoneRaw: phone,
        message: finalMessage,
        eventType,
        clientId: body.client_id ? String(body.client_id) : null,
        chargeId: body.charge_id ? String(body.charge_id) : null,
        isBulk: eventType === "bulk",
        delayAppliedMs: Math.max(0, Math.round(Number(body.delay_applied_ms ?? 0))),
        maxRetries: retries,
      });

      if (res.status === "skipped_antiban") {
        return jsonResponse(
          req,
          { data: res, error: res.antibanReason || "Bloqueado pelo Anti-Ban." },
          429,
        );
      }
      if (!res.ok) {
        return jsonResponse(
          req,
          { data: res, error: res.error || "Não foi possível enviar a mensagem." },
          400,
        );
      }
      return jsonResponse(req, { data: res, error: null });
    }

    // =========================================================================
    // POST ?action=run_reminders — dispara lembretes automáticos de vencimento/atraso
    // =========================================================================
    if (req.method === "POST" && action === "run_reminders") {
      const [{ data: ws }, evoCreds] = await Promise.all([
        admin.from("cf_workspaces").select("name").eq("id", auth.workspaceId).maybeSingle(),
        loadEvolutionCredentials(admin, auth.workspaceId),
      ]);
      if (!evoCreds || !evoCreds.selectedInstance) {
        return jsonResponse(
          req,
          { data: null, error: "Configure a Evolution API antes de rodar lembretes." },
          400,
        );
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const { data: openCharges } = await admin
        .from("cf_charges")
        .select("*, cf_clients(id, name, phone_sanitized)")
        .eq("workspace_id", auth.workspaceId)
        .in("status", ["pending", "overdue"])
        .lte("due_date", todayIso)
        .limit(20);

      let dispatched = 0;
      let skipped = 0;

      for (const ch of openCharges ?? []) {
        const client = (ch.cf_clients ?? {}) as Record<string, unknown>;
        const phone = String(client.phone_sanitized ?? "");
        if (!phone) continue;

        // Auditoria Etapa 5: lembrete de cobrança só sai com o link individual do portal do cliente.
        const portal = await ensurePortalLink(
          admin,
          auth.workspaceId,
          String(ch.client_id ?? ""),
          new URL(req.url).origin,
        ).catch(() => null);
        const portalUrl = portal?.url ?? "";
        if (!portalUrl) {
          skipped += 1;
          continue;
        }

        const isOverdue = String(ch.due_date) < todayIso;
        const tpl = isOverdue
          ? String(evoCreds.rawRow?.tpl_overdue_notice ?? "")
          : String(evoCreds.rawRow?.tpl_due_reminder ?? "");

        const pixCode = String(ch.pix_qr_code ?? "").trim();
        const msgBase = renderTemplate(tpl || "Lembrete de cobrança #{{codigo}} ({{valor}}).", {
          nome: String(client.name ?? "Cliente"),
          codigo: String(ch.charge_code ?? ""),
          descricao: String(ch.title ?? ""),
          valor: formatCurrencyBRL(Number(ch.amount_cents ?? 0)),
          vencimento: formatDateBR(String(ch.due_date ?? "")),
          pix_copia_cola: pixCode ? "" : "Solicite a 2ª via PIX",
          link_pagamento: String(ch.pix_ticket_url ?? ""),
          link_portal: portalUrl,
          empresa: String(ws?.name ?? ""),
        }).trim();
        const msg = msgBase.includes(portalUrl)
          ? msgBase
          : `${msgBase}\n\nAcompanhe sua cobrança no portal: ${portalUrl}`;

        const res = await dispatchEvolutionMessage({
          admin,
          workspaceId: auth.workspaceId,
          phoneRaw: phone,
          message: msg,
          eventType: isOverdue ? "overdue_notice" : "due_reminder",
          clientId: String(ch.client_id ?? ""),
          chargeId: String(ch.id ?? ""),
          qrCodeBase64: String(ch.pix_qr_code_base64 ?? ""),
          followUpText: pixCode || null,
          maxRetries: 2,
        });

        if (res.ok) dispatched += 1;
        else skipped += 1;
      }

      return jsonResponse(req, {
        data: { processed: (openCharges ?? []).length, dispatched, skipped },
        error: null,
      });
    }

    return jsonResponse(req, { data: null, error: "Ação Evolution API inválida." }, 400);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    return jsonResponse(
      req,
      { data: null, error: "Não foi possível concluir a operação Evolution API." },
      500,
    );
  }
}
