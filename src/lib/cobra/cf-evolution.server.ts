import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { sealIntegration } from "./integration-secrets.server";
import {
  dispatchEvolutionMessage,
  getEvolutionQuotaUsage,
  listEvolutionInstances,
  loadEvolutionCredentials,
} from "./evolution.server";
import {
  assertAdminRole,
  getSupabaseUrl,
  requireAuthContext,
  ResponseError,
} from "./supabase.server";
import {
  clampAntiBanSettings,
  formatCurrencyBRL,
  formatDateBR,
  normalizeTemplateNewlines,
  renderTemplate,
  validateSafeExternalUrl,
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

    if (req.method === "POST" && action === "configure_webhook") {
      const { installEvolutionWebhook } = await import("./evolution-webhook-setup.server");
      const data = await installEvolutionWebhook(admin, auth.workspaceId);
      const logged = await admin.from("cf_platform_audit_logs").insert({actor_user_id:auth.userId,action:"evolution.webhook_configured",details:{workspace_id:auth.workspaceId}});
      if (logged.error) throw new ResponseError("Webhook configurado, mas não foi possível registrar o histórico.",500);
      return jsonResponse(req,{data,error:null});
    }
    // =========================================================================
    // GET ?action=config — retorna config Evolution + Anti-Ban + cotas ao vivo
    // =========================================================================
    if (req.method === "GET" && (action === "config" || action === "")) {
      const [{ data: cfg }, { data: ws }, usage] = await Promise.all([
        admin
          .from("cf_evolution_config")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle(),
        admin
          .from("cf_workspaces")
          .select("slug")
          .eq("id", auth.workspaceId)
          .maybeSingle(),
        getEvolutionQuotaUsage(admin, auth.workspaceId),
      ]);

      const safeSettings = clampAntiBanSettings((cfg ?? {}) as Partial<AntiBanSettings>);
      return jsonResponse(req, {
        data: {
          base_url: cfg?.base_url ?? "",
          has_api_key: Boolean(cfg?.api_key_ciphertext),
          api_key_masked: cfg?.api_key_ciphertext ? "Configurada" : "",
          selected_instance: cfg?.selected_instance ?? "",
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
      const { data: existing } = await admin
        .from("cf_evolution_config")
        .select("base_url, api_key_ciphertext, api_key_last4, revision")
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();

      let baseUrl = existing?.base_url ?? "";
      if (typeof body.base_url === "string" && body.base_url.trim().length > 0) {
        const check = validateSafeExternalUrl(body.base_url);
        if (!check.valid) {
          return jsonResponse(req, { data: null, error: check.error || "URL inválida." }, 400);
        }
        baseUrl = check.normalized;
      }

      const rawKey = typeof body.api_key === "string" ? body.api_key.trim() : "";
      let apiKeyCipher = existing?.api_key_ciphertext ?? "";
      let apiKeyLast4 = existing?.api_key_last4 ?? "";
      if (rawKey.length > 0) {
        apiKeyCipher = await sealIntegration(rawKey);
        apiKeyLast4 = "";
      }

      const safeAntiBan = clampAntiBanSettings(body as Partial<AntiBanSettings>);

      const { error } = await admin.from("cf_evolution_config").upsert(
        {
          workspace_id: auth.workspaceId,
          updated_by: auth.userId,
          revision: Number(existing?.revision ?? 0) + 1,
          connection_status: "not_verified",
          last_checked_at: null,
          last_error: null,
          base_url: baseUrl,
          api_key_ciphertext: apiKeyCipher,
          api_key_last4: apiKeyLast4,
          selected_instance:
            typeof body.selected_instance === "string"
              ? body.selected_instance.trim().slice(0, 80)
              : "",
          auto_on_charge_created: body.auto_on_charge_created !== false,
          auto_on_due_reminder: body.auto_on_due_reminder !== false,
          auto_on_overdue: body.auto_on_overdue !== false,
          auto_on_payment_confirmed: body.auto_on_payment_confirmed !== false,
          auto_on_appointment_reminder: body.auto_on_appointment_reminder !== false,
          ...(typeof body.tpl_charge_pix === "string"
            ? { tpl_charge_pix: body.tpl_charge_pix.slice(0, 1500) }
            : {}),
          ...(typeof body.tpl_due_reminder === "string"
            ? { tpl_due_reminder: body.tpl_due_reminder.slice(0, 1500) }
            : {}),
          ...(typeof body.tpl_overdue_notice === "string"
            ? { tpl_overdue_notice: body.tpl_overdue_notice.slice(0, 1500) }
            : {}),
          ...(typeof body.tpl_payment_confirmed === "string"
            ? { tpl_payment_confirmed: body.tpl_payment_confirmed.slice(0, 1500) }
            : {}),
          ...(typeof body.tpl_appointment_reminder === "string"
            ? { tpl_appointment_reminder: body.tpl_appointment_reminder.slice(0, 1500) }
            : {}),
          ...safeAntiBan,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id" },
      );

      if (error) {
        return jsonResponse(
          req,
          { data: null, error: "Erro ao salvar configurações da Evolution API." },
          500,
        );
      }

      const usage = await getEvolutionQuotaUsage(admin, auth.workspaceId);
      return jsonResponse(req, {
        data: {
          saved: true,
          has_api_key: Boolean(apiKeyCipher),
          api_key_masked: apiKeyCipher ? "Configurada" : "",
          ...safeAntiBan,
          usage: { sent_last_hour: usage.sentLastHour, sent_today: usage.sentToday },
        },
        error: null,
      });
    }

    // =========================================================================
    // POST ?action=list_instances — SOMENTE LEITURA (GET /instance/fetchInstances)
    // =========================================================================
    if (req.method === "POST" && action === "list_instances") {
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const saved = await loadEvolutionCredentials(admin, auth.workspaceId);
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

      const res = await dispatchEvolutionMessage({
        admin,
        workspaceId: auth.workspaceId,
        phoneRaw: phone,
        message: personalized,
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

        const isOverdue = String(ch.due_date) < todayIso;
        const tpl = isOverdue
          ? String(evoCreds.rawRow?.tpl_overdue_notice ?? "")
          : String(evoCreds.rawRow?.tpl_due_reminder ?? "");

        const pixCode = String(ch.pix_qr_code ?? "").trim();
        const msg = renderTemplate(tpl || "Lembrete de cobrança #{{codigo}} ({{valor}}).", {
          nome: String(client.name ?? "Cliente"),
          codigo: String(ch.charge_code ?? ""),
          descricao: String(ch.title ?? ""),
          valor: formatCurrencyBRL(Number(ch.amount_cents ?? 0)),
          vencimento: formatDateBR(String(ch.due_date ?? "")),
          pix_copia_cola: pixCode ? "" : "Solicite a 2ª via PIX",
          empresa: String(ws?.name ?? ""),
        }).trim();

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
