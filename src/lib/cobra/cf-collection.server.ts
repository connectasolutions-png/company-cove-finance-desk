import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { assertAdminRole, requireAuthContext, ResponseError } from "./supabase.server";
import {
  cancelPendingMessages,
  ensureDefaultRules,
  processDueScheduledMessages,
  rescheduleChargeMessages,
} from "./collection.server";
import { ensurePortalLink, revokePortalLinks } from "./portal.server";
import {
  DEFAULT_TEMPLATES,
  ensureDefaultTemplates,
  validateTemplateContent,
} from "./templates.server";
import { sendPaymentConfirmedWhatsAppOnce } from "./mercadopago.server";
import { isChargeReceiptPath } from "./cf-upload.server";

const PERIODICITY_MONTHS: Record<string, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

function addMonthsIso(isoDate: string, months: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function nextDueForDay(fromIso: string, dueDay: number): string {
  const base = new Date(`${fromIso.slice(0, 10)}T12:00:00Z`);
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth();
  const day = Math.min(28, Math.max(1, dueDay || 10));
  let candidate = new Date(Date.UTC(y, m, day, 12));
  if (candidate.toISOString().slice(0, 10) < fromIso.slice(0, 10)) {
    candidate = new Date(Date.UTC(y, m + 1, day, 12));
  }
  return candidate.toISOString().slice(0, 10);
}

async function logChargeHistory(
  admin: Awaited<ReturnType<typeof requireAuthContext>>["admin"],
  workspaceId: string,
  chargeId: string,
  actorUserId: string,
  action: string,
  changes: Record<string, unknown>,
) {
  await admin.from("cf_charge_history").insert({
    workspace_id: workspaceId,
    charge_id: chargeId,
    actor_user_id: actorUserId,
    action,
    changes,
  });
}

async function logContractHistory(
  admin: Awaited<ReturnType<typeof requireAuthContext>>["admin"],
  workspaceId: string,
  contractId: string,
  actorUserId: string,
  action: string,
  changes: Record<string, unknown>,
) {
  await admin.from("cf_contract_history").insert({
    workspace_id: workspaceId,
    contract_id: contractId,
    actor_user_id: actorUserId,
    action,
    changes,
  });
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const { auth, admin } = await requireAuthContext(req);
    const url = new URL(req.url);
    const resource = url.searchParams.get("resource") ?? "";
    const id = url.searchParams.get("id") ?? "";
    const action = url.searchParams.get("action") ?? "";
    const origin = new URL(req.url).origin;

    // Etapa 33 — recursos de cobrança/contratos/portal também respeitam a matriz de planos.
    const RESOURCE_FEATURES: Record<string, string[]> = {
      contracts: ["col_contracts"],
      "charge-actions": ["fin_charges"],
      "portal-link": ["portal_basic"],
      templates: ["col_dunning"],
      rules: ["col_dunning"],
      collection: ["col_dunning"],
      "client-history": ["fin_clients"],
    };
    const requiredFeatures = RESOURCE_FEATURES[resource];
    if (requiredFeatures) {
      const { assertAnyFeature } = await import("./feature-access.server");
      await assertAnyFeature(admin, auth.workspaceId, requiredFeatures, auth.userId);
    }

    // =========================================================================
    // ETAPA 4 — recursos avançados (conciliação, acordos, contas a pagar,
    // fluxo de caixa/DRE, relatórios, equipe, API/webhooks e IA consultiva)
    // =========================================================================
    if (resource === "advanced") {
      const { loadMemberAccess } = await import("./access.server");
      const access = await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role);
      const body =
        req.method === "GET" || req.method === "DELETE"
          ? {}
          : ((await req.json().catch(() => ({}))) as Record<string, unknown>);
      const sub = url.searchParams.get("sub") ?? "";
      const advCtx = {
        req,
        admin,
        auth,
        access,
        url,
        id,
        action,
        body,
        origin,
      };
      if (sub === "me") {
        // Etapa 33 — inclui o mapa de recursos efetivos (plano + liberações + permissões do usuário).
        const { loadWorkspaceFeatureContext, publicFeatureMap } = await import(
          "./feature-access.server"
        );
        const featureCtx = await loadWorkspaceFeatureContext(
          admin,
          auth.workspaceId,
          auth.userId,
        );
        return jsonResponse(req, {
          data: {
            ...access,
            features: publicFeatureMap(featureCtx),
            feature_details: featureCtx.features,
            plan_slug: featureCtx.planSlug,
            plan_name: featureCtx.planName,
            suspended: featureCtx.suspended,
          },
          error: null,
        });
      }
      if (sub === "features") {
        // Consulta dos recursos efetivos da empresa (usada pela interface para exibir avisos de plano).
        const { loadWorkspaceFeatureContext } = await import("./feature-access.server");
        const featureCtx = await loadWorkspaceFeatureContext(admin, auth.workspaceId, auth.userId);
        return jsonResponse(req, {
          data: {
            plan_slug: featureCtx.planSlug,
            plan_name: featureCtx.planName,
            subscription_status: featureCtx.subscriptionStatus,
            suspended: featureCtx.suspended,
            features: featureCtx.features,
          },
          error: null,
        });
      }
      // Etapa 33 — autorização centralizada de recursos (plano + liberações da empresa + permissão do usuário).
      // Nenhum módulo avançado é executado sem que o recurso correspondente esteja habilitado no servidor.
      const SUB_FEATURES: Record<string, string[]> = {
        reconciliation: ["fin_reconciliation"],
        negotiations: ["col_negotiations"],
        "portal-requests": ["portal_support"],
        payables: ["fin_payables"],
        finance: ["fin_cashflow"],
        reports: ["fin_reports_advanced"],
        team: ["adm_users"],
        developer: ["int_public_api", "int_webhooks"],
        ai: ["int_ai"],
        intelligence: ["int_ai"],
        planning: ["fin_cashflow"],
        automation: ["col_dunning", "col_campaigns", "col_recovery"],
        crm: ["fin_clients"],
        contracts: ["col_contracts"],
        service: ["portal_support"],
        ops: ["adm_audit"],
        privacy: ["adm_audit"],
        // Etapa 43 — módulos que antes não tinham verificação explícita na matriz central.
        commercial: ["adm_audit", "fin_dashboard"],
        notifications: ["col_notifications", "adm_users"],
        // Etapa 69 — assinaturas de Web Push do PWA.
        // Etapa 72 — bloqueio efetivo pelo recurso pwa_push do plano/empresa.
        push: ["pwa_push"],
        activity: ["adm_audit"],
        onboarding: ["adm_users"],
        health: ["adm_audit"],
        // Fases 55–57 — conciliação bancária, fiscal, integrações e BI executivo.
        bank: ["fin_reconciliation"],
        fiscal: ["fin_receipts"],
        integrations: ["int_public_api", "int_webhooks"],
        credentials: ["int_public_api", "int_webhooks"],
        "payment-homologation": ["int_mercadopago"],
        // Etapa 61 — OAuth, templates WhatsApp Cloud, certificado fiscal, PIX Automático, split, Open Finance, IA, e-mail e pendências.
        etapa61: ["int_public_api", "int_webhooks"],
        bi: ["fin_dashboard"],
        // Etapa 62 — White Label (3 níveis), inteligência preditiva, cobrança inteligente e centro de comando.
        // O sub "white-label" tem autorização própria por nível (assertManager) dentro do handler.
        predictive: ["int_ai"],
        "smart-collection": ["col_recovery", "col_dunning"],
        "executive-command": ["fin_dashboard"],
        // Etapa 64 — relatórios automáticos (modelos, agendamentos, distribuição e histórico).
        "reports-auto": ["fin_reports_advanced"],
        // Etapa 65 — indicadores de desempenho e metas empresariais.
        "goals-intel": ["fin_cashflow", "fin_dashboard"],
        // Etapa 66 — integração geral da inteligência financeira.
        "intelligence-hub": ["fin_dashboard", "int_ai"],
      };
      const requiredFeatures = SUB_FEATURES[sub];
      if (requiredFeatures) {
        const { assertAnyFeature } = await import("./feature-access.server");
        await assertAnyFeature(admin, auth.workspaceId, requiredFeatures, auth.userId);
      }
      if (sub === "reconciliation") {
        const { handleReconciliation } = await import("./advanced/reconciliation.server");
        return await handleReconciliation(advCtx);
      }
      if (sub === "negotiations") {
        const { handleNegotiations } = await import("./advanced/negotiations.server");
        return await handleNegotiations(advCtx);
      }
      if (sub === "portal-requests") {
        const { handlePortalRequests } = await import("./advanced/portal-requests.server");
        return await handlePortalRequests(advCtx);
      }
      if (sub === "payables") {
        const { handlePayables } = await import("./advanced/payables.server");
        return await handlePayables(advCtx);
      }
      if (sub === "finance" || sub === "reports") {
        const { handleFinanceReports } = await import("./advanced/finance-reports.server");
        return await handleFinanceReports(advCtx);
      }
      if (sub === "team") {
        const { handleTeam } = await import("./advanced/team.server");
        return await handleTeam(advCtx);
      }
      if (sub === "developer") {
        const { handleDeveloper } = await import("./advanced/developer.server");
        return await handleDeveloper(advCtx);
      }
      if (sub === "ai") {
        const { handleAiInsights } = await import("./advanced/ai-insights.server");
        return await handleAiInsights(advCtx);
      }
      if (sub === "intelligence") {
        const { handleIntelligence } = await import("./advanced/intelligence/index.server");
        return await handleIntelligence(advCtx);
      }
      // Etapa 79 — agente de ajuda (disponível para todos os planos; não exige int_ai).
      if (sub === "help-agent") {
        const { handleHelpAgent } = await import("./advanced/help-agent.server");
        return await handleHelpAgent(advCtx);
      }
      if (sub === "planning") {
        const { handlePlanning } = await import("./advanced/planning/index.server");
        return await handlePlanning(advCtx);
      }
      if (sub === "automation") {
        const { handleAutomation } = await import("./advanced/automation/index.server");
        return await handleAutomation(advCtx);
      }
      if (sub === "crm") {
        const { handleCrm } = await import("./advanced/crm/index.server");
        return await handleCrm(advCtx);
      }
      if (sub === "contracts") {
        const { handleContracts } = await import("./advanced/contracts/index.server");
        return await handleContracts(advCtx);
      }
      if (sub === "service") {
        const { handleService } = await import("./advanced/service/index.server");
        return await handleService(advCtx);
      }
      if (sub === "commercial") {
        const { handleCommercial } = await import("./advanced/commercial.server");
        return await handleCommercial(advCtx);
      }
      if (sub === "ops") {
        const { handleOps } = await import("./advanced/ops.server");
        return await handleOps(advCtx);
      }
      if (sub === "privacy") {
        const { handlePrivacy } = await import("./advanced/privacy.server");
        return await handlePrivacy(advCtx);
      }
      // Etapa 35 — Central de notificações, histórico de atividades e assistente de configuração.
      if (sub === "notifications") {
        const { handleNotifications } = await import("./advanced/notifications.server");
        return await handleNotifications(advCtx);
      }
      if (sub === "activity") {
        const { handleActivity } = await import("./advanced/activity.server");
        return await handleActivity(advCtx);
      }
      if (sub === "onboarding") {
        const { handleOnboarding } = await import("./advanced/onboarding.server");
        return await handleOnboarding(advCtx);
      }
      // Etapa 36 — Central de saúde das integrações (visão da empresa).
      if (sub === "health") {
        const { handleHealth } = await import("./advanced/health.server");
        return await handleHealth(advCtx);
      }
      // Fase 53 — Central inteligente de cobrança multicanal.
      if (sub === "comm") {
        const { handleComm } = await import("./comm/admin.server");
        return await handleComm(advCtx);
      }
      // Fase 54 — Multi-PSP, boleto, cartão, PIX automático e split.
      if (sub === "psp") {
        const { handlePsp } = await import("./psp/admin.server");
        return await handlePsp(advCtx);
      }
      // Fase 55 — conciliação bancária (CSV/OFX/CNAB), contas e movimentações.
      if (sub === "bank") {
        const { handleBank } = await import("./advanced/bank/server");
        return await handleBank(advCtx);
      }
      // Fase 55 — emissão fiscal (Focus NFe, PlugNotas, eNotas).
      if (sub === "fiscal") {
        const { handleFiscal } = await import("./advanced/fiscal/server");
        return await handleFiscal(advCtx);
      }
      // Fases 55–56 — Open Finance, ERP e Central de Integrações.
      if (sub === "integrations") {
        const { handleIntegrations } = await import("./advanced/integrations/server");
        return await handleIntegrations(advCtx);
      }
      // Fase 57 — dashboard executivo, fluxo de caixa projetado, indicadores e IA financeira.
      if (sub === "bi") {
        const { handleBi } = await import("./advanced/bi/server");
        return await handleBi(advCtx);
      }
      // Fase 58 — painel consolidado de status e homologação funcional das integrações.
      if (sub === "homologation") {
        const { handleHomologation } = await import("./advanced/integrations/homologation.server");
        return await handleHomologation(advCtx);
      }
      // Etapa 59 — Central de Credenciais e Integrações (configuração, teste real e histórico).
      if (sub === "credentials") {
        const { handleCredentials } = await import("./advanced/integrations/credentials.server");
        return await handleCredentials(advCtx);
      }
      // Etapa 59 — Homologação técnica dos meios de pagamento (matriz recurso × provedor).
      if (sub === "payment-homologation") {
        const { handlePaymentHomologation } = await import("./advanced/payments/homologation.server");
        return await handlePaymentHomologation(advCtx);
      }
      // Etapa 61 — eliminação de pendências técnicas das integrações.
      if (sub === "etapa61") {
        const { handleEtapa61 } = await import("./advanced/etapa61.server");
        return await handleEtapa61(advCtx);
      }
      // Etapa 62 — arquitetura White Label em três níveis.
      if (sub === "white-label") {
        const { handleWhiteLabel } = await import("./advanced/white-label.server");
        return await handleWhiteLabel(advCtx);
      }
      // Etapa 62 — inteligência financeira preditiva.
      if (sub === "predictive") {
        const { handlePredictive } = await import("./advanced/predictive.server");
        return await handlePredictive(advCtx);
      }
      // Etapa 62 — cobrança inteligente e recuperação automatizada.
      if (sub === "smart-collection") {
        const { handleSmartCollection } = await import("./advanced/smart-collection.server");
        return await handleSmartCollection(advCtx);
      }
      // Etapa 62 — centro de comando financeiro executivo.
      if (sub === "executive-command") {
        const { handleExecutiveCommand } = await import("./advanced/executive-command.server");
        return await handleExecutiveCommand(advCtx);
      }
      // Etapa 64 — relatórios automáticos: modelos, agendamentos, geração, distribuição e histórico.
      if (sub === "reports-auto") {
        const { handleReportsAuto } = await import("./advanced/reports.server");
        return await handleReportsAuto(advCtx);
      }
      // Etapa 65 — indicadores de desempenho e metas empresariais (alertas, histórico e tendência).
      if (sub === "goals-intel") {
        const { handleGoalsIntel } = await import("./advanced/goals-intel.server");
        return await handleGoalsIntel(advCtx);
      }
      // Etapa 66 — integração geral da inteligência financeira (visão unificada e atalhos).
      if (sub === "intelligence-hub") {
        const { handleIntelligenceHub } = await import("./advanced/intelligence-hub.server");
        return await handleIntelligenceHub(advCtx);
      }
      // Etapa 69 — Web Push do PWA (assinar, cancelar e testar notificações).
      if (sub === "push") {
        const { handlePush } = await import("./push.server");
        return await handlePush(advCtx);
      }
      return jsonResponse(req, { data: null, error: "Recurso avançado não encontrado." }, 404);
    }

    // =========================================================================
    // CONTRATOS DE SERVIÇOS DOS CLIENTES
    // =========================================================================
    if (resource === "contracts") {
      // Etapa 20 — geração recorrente de cobranças dos contratos ativos (idempotente).
      if (req.method === "POST" && action === "generate-due") {
        const { loadMemberAccess, assertCan } = await import("./access.server");
        assertCan(await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role), "charges", "edit");
        const { generateDueContractCharges } = await import("./advanced/contract-billing.server");
        const genBody = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const contractId = String(genBody.contract_id ?? url.searchParams.get("contract_id") ?? "").trim();
        const result = await generateDueContractCharges({
          admin,
          workspaceId: auth.workspaceId,
          contractId: contractId || undefined,
        });
        return jsonResponse(req, { data: result, error: null });
      }
      if (req.method === "GET" && id) {
        const { data: contract } = await admin
          .from("cf_contracts")
          .select("*, cf_clients(id, name, phone_sanitized, email)")
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (!contract)
          return jsonResponse(req, { data: null, error: "Contrato não encontrado." }, 404);
        const [{ data: history }, { data: charges }] = await Promise.all([
          admin
            .from("cf_contract_history")
            .select("*")
            .eq("contract_id", id)
            .eq("workspace_id", auth.workspaceId)
            .order("created_at", { ascending: false })
            .limit(50),
          admin
            .from("cf_charges")
            .select("id, charge_code, title, amount_cents, due_date, status, paid_at")
            .eq("contract_id", id)
            .eq("workspace_id", auth.workspaceId)
            .order("due_date", { ascending: false })
            .limit(60),
        ]);
        return jsonResponse(req, {
          data: { contract, history: history ?? [], charges: charges ?? [] },
          error: null,
        });
      }

      if (req.method === "GET") {
        const clientId = url.searchParams.get("client_id") ?? "";
        let query = admin
          .from("cf_contracts")
          .select("*, cf_clients(id, name, phone_sanitized, email)")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false });
        if (clientId) query = query.eq("client_id", clientId);
        const { data, error } = await query;
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao listar contratos." }, 500);
        return jsonResponse(req, { data: data ?? [], error: null });
      }

      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "contracts",
          "create",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const clientId = String(body.client_id ?? "").trim();
        const name = String(body.name ?? "")
          .trim()
          .slice(0, 140);
        const amountCents = Math.round(Number(body.amount_cents ?? 0));
        const periodicity = PERIODICITY_MONTHS[String(body.periodicity)]
          ? String(body.periodicity)
          : "monthly";
        const startDate = String(body.start_date ?? "").slice(0, 10);
        const dueDay = Math.min(31, Math.max(1, Math.round(Number(body.due_day ?? 10)) || 10));
        if (!clientId || name.length < 2 || amountCents < 100 || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
          return jsonResponse(
            req,
            {
              data: null,
              error: "Informe cliente, nome, valor mínimo de R$ 1,00 e data de início válida.",
            },
            400,
          );
        }
        const { data: client } = await admin
          .from("cf_clients")
          .select("id")
          .eq("id", clientId)
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (!client)
          return jsonResponse(req, { data: null, error: "Cliente não encontrado." }, 404);

        const nextBilling = body.next_billing_date
          ? String(body.next_billing_date).slice(0, 10)
          : nextDueForDay(startDate, dueDay);

        const { data, error } = await admin
          .from("cf_contracts")
          .insert({
            workspace_id: auth.workspaceId,
            client_id: clientId,
            name,
            description: String(body.description ?? "")
              .trim()
              .slice(0, 600),
            amount_cents: amountCents,
            periodicity,
            start_date: startDate,
            end_date: body.end_date ? String(body.end_date).slice(0, 10) : null,
            due_day: dueDay,
            next_billing_date: nextBilling,
            status: ["active", "paused", "finished", "cancelled"].includes(String(body.status))
              ? String(body.status)
              : "active",
            auto_generate: body.auto_generate !== false,
            created_by: auth.userId,
          })
          .select("*, cf_clients(id, name, phone_sanitized, email)")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao cadastrar contrato." }, 500);
        await logContractHistory(admin, auth.workspaceId, String(data.id), auth.userId, "created", {
          name,
          amount_cents: amountCents,
          periodicity,
        });
        {
          const { recordActivity } = await import("./advanced/activity.server");
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "contract_created",
            entityType: "contract",
            entityId: String(data.id),
            entityLabel: name,
            summary: `Contrato ${name} criado.`,
            metadata: { amount_cents: amountCents, periodicity },
          });
        }
        // Etapa 60 — evento de saída: contrato criado.
        try {
          const payload = {
            id: String(data.id),
            contract_id: String(data.id),
            client_id: clientId,
            name,
            amount_cents: amountCents,
            periodicity,
          };
          const { dispatchWorkspaceWebhook } = await import("./advanced/webhooks.server");
          await dispatchWorkspaceWebhook({
            admin,
            workspaceId: auth.workspaceId,
            event: "contract.created",
            dedupeKey: `contract.created:${String(data.id)}`,
            data: payload,
          });
          const { dispatchIntegrationEvent } = await import("./advanced/integrations/dispatch.server");
          await dispatchIntegrationEvent(admin, auth.workspaceId, "contract.created", payload);
        } catch {
          // falha de webhook nunca bloqueia o cadastro do contrato
        }
        return jsonResponse(req, { data, error: null }, 201);
      }

      if (req.method === "PATCH" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "contracts",
          "edit",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const { data: existing } = await admin
          .from("cf_contracts")
          .select("*")
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (!existing)
          return jsonResponse(req, { data: null, error: "Contrato não encontrado." }, 404);
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        const changes: Record<string, unknown> = {};
        if (typeof body.name === "string" && body.name.trim().length >= 2) {
          patch.name = body.name.trim().slice(0, 140);
          changes.name = { from: existing.name, to: patch.name };
        }
        if (typeof body.description === "string") {
          patch.description = body.description.trim().slice(0, 600);
          changes.description = true;
        }
        if (body.amount_cents !== undefined) {
          const cents = Math.round(Number(body.amount_cents));
          if (cents >= 100) {
            patch.amount_cents = cents;
            changes.amount_cents = { from: existing.amount_cents, to: cents };
          }
        }
        if (PERIODICITY_MONTHS[String(body.periodicity)]) {
          patch.periodicity = String(body.periodicity);
          changes.periodicity = { from: existing.periodicity, to: patch.periodicity };
        }
        if (typeof body.start_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.start_date))
          patch.start_date = body.start_date;
        if (body.end_date === null || body.end_date === "")
          patch.end_date = null;
        else if (typeof body.end_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.end_date))
          patch.end_date = body.end_date;
        if (body.due_day !== undefined) {
          patch.due_day = Math.min(31, Math.max(1, Math.round(Number(body.due_day)) || 10));
          changes.due_day = { from: existing.due_day, to: patch.due_day };
        }
        if (typeof body.next_billing_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.next_billing_date))
          patch.next_billing_date = body.next_billing_date;
        if (["active", "paused", "finished", "cancelled"].includes(String(body.status))) {
          patch.status = String(body.status);
          changes.status = { from: existing.status, to: patch.status };
        }
        if (typeof body.auto_generate === "boolean") patch.auto_generate = body.auto_generate;

        const { data, error } = await admin
          .from("cf_contracts")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select("*, cf_clients(id, name, phone_sanitized, email)")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao atualizar contrato." }, 500);
        await logContractHistory(admin, auth.workspaceId, id, auth.userId, "updated", changes);
        {
          const { recordActivity } = await import("./advanced/activity.server");
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "contract_updated",
            entityType: "contract",
            entityId: id,
            entityLabel: String((data as Record<string, unknown>)["name"] ?? ""),
            summary: "Contrato atualizado.",
            metadata: { fields: Object.keys(changes) },
          });
        }
        return jsonResponse(req, { data, error: null });
      }

      if (req.method === "DELETE" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "contracts",
          "delete",
        );
        const { error } = await admin
          .from("cf_contracts")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao excluir contrato." }, 500);
        {
          const { recordActivity } = await import("./advanced/activity.server");
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "contract_updated",
            entityType: "contract",
            entityId: id,
            summary: "Contrato excluído.",
          });
        }
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    // =========================================================================
    // AÇÕES DE COBRANÇA (edição, parcial, cancelamento, 2ª via, confirmação manual)
    // =========================================================================
    if (resource === "charge-actions") {
      const body = (req.method === "GET" ? {} : await req.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const chargeId = String(body.charge_id ?? url.searchParams.get("charge_id") ?? "").trim();

      // Auditoria Etapa 5: permissões por módulo/ação validadas no backend.
      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        const access = await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role);
        const actionKey = action === "manual-confirm" ? "approve" : "edit";
        assertCan(access, "charges", actionKey);
      }

      if (req.method === "GET" && action === "history") {
        const { data } = await admin
          .from("cf_charge_history")
          .select("*")
          .eq("charge_id", chargeId)
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false })
          .limit(80);
        const { data: payments } = await admin
          .from("cf_charge_payments")
          .select("*")
          .eq("charge_id", chargeId)
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false });
        const { data: scheduled } = await admin
          .from("cf_scheduled_messages")
          .select("*")
          .eq("charge_id", chargeId)
          .eq("workspace_id", auth.workspaceId)
          .order("scheduled_for", { ascending: true });
        return jsonResponse(req, {
          data: { history: data ?? [], payments: payments ?? [], scheduled: scheduled ?? [] },
          error: null,
        });
      }

      const { data: charge } = await admin
        .from("cf_charges")
        .select("*, cf_clients(id, name, phone_sanitized, email)")
        .eq("id", chargeId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!charge)
        return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);

      if (req.method === "POST" && ["manual-confirm", "partial-payment"].includes(action)) {
        body.receipt_url = "";
        const receiptPath = String(body.receipt_path ?? "");
        if (receiptPath && !isChargeReceiptPath(receiptPath, auth.workspaceId, chargeId)) {
          const { data: linkedPayment } = await admin.from("cf_charge_payments").select("id").eq("workspace_id", auth.workspaceId).eq("charge_id", chargeId).eq("receipt_path", receiptPath).limit(1).maybeSingle();
          if (!linkedPayment) throw new ResponseError("O comprovante não pertence a esta cobrança. Anexe o arquivo novamente.", 400);
        }
      }

      if (req.method === "POST" && action === "edit") {
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        const changes: Record<string, unknown> = {};
        if (typeof body.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.due_date)) {
          patch.due_date = body.due_date;
          changes.due_date = { from: charge.due_date, to: body.due_date };
        }
        if (body.amount_cents !== undefined) {
          const cents = Math.round(Number(body.amount_cents));
          if (cents >= 100) {
            patch.amount_cents = cents;
            changes.amount_cents = { from: charge.amount_cents, to: cents };
          }
        }
        if (typeof body.title === "string" && body.title.trim().length >= 2) {
          patch.title = body.title.trim().slice(0, 140);
          changes.title = { from: charge.title, to: patch.title };
        }
        if (typeof body.notes === "string") patch.notes = body.notes.trim().slice(0, 400);
        // Etapa 20 — encargos e desconto por cobrança (percentuais 0-100, valores em centavos).
        const pctField = (key: string): number | null => {
          if (body[key] === undefined) return null;
          const n = Number(body[key]);
          if (!Number.isFinite(n)) return null;
          return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
        };
        for (const key of ["fine_pct", "interest_pct_month", "discount_pct"]) {
          const val = pctField(key);
          if (val === null) continue;
          patch[key] = val;
          changes[key] = { from: (charge as unknown as Record<string, unknown>)[key] ?? 0, to: val };
        }
        if (body.discount_until !== undefined) {
          const raw = String(body.discount_until ?? "").trim();
          if (raw === "") {
            patch.discount_until = null;
            changes.discount_until = { from: charge.discount_until ?? null, to: null };
          } else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
            patch.discount_until = raw;
            changes.discount_until = { from: charge.discount_until ?? null, to: raw };
          }
        }
        if (Object.keys(changes).length === 0)
          return jsonResponse(req, { data: null, error: "Nenhuma alteração informada." }, 400);

        const { data: updated, error } = await admin
          .from("cf_charges")
          .update(patch)
          .eq("id", chargeId)
          .eq("workspace_id", auth.workspaceId)
          .select("*, cf_clients(id, name, phone_sanitized, email)")
          .single();
        if (error || !updated)
          return jsonResponse(req, { data: null, error: "Erro ao editar cobrança." }, 500);
        await logChargeHistory(admin, auth.workspaceId, chargeId, auth.userId, "edited", changes);
        const reschedule = await rescheduleChargeMessages(admin, auth.workspaceId, chargeId);
        return jsonResponse(req, { data: { charge: updated, reschedule }, error: null });
      }

      if (req.method === "POST" && action === "cancel") {
        const reason = String(body.reason ?? "")
          .trim()
          .slice(0, 300);
        const { data: updated, error } = await admin
          .from("cf_charges")
          .update({
            status: "cancelled",
            cancelled_at: new Date().toISOString(),
            cancel_reason: reason,
            updated_at: new Date().toISOString(),
          })
          .eq("id", chargeId)
          .eq("workspace_id", auth.workspaceId)
          .select("*")
          .single();
        if (error || !updated)
          return jsonResponse(req, { data: null, error: "Erro ao cancelar cobrança." }, 500);
        const cancelled = await cancelPendingMessages(admin, auth.workspaceId, chargeId);
        await logChargeHistory(admin, auth.workspaceId, chargeId, auth.userId, "cancelled", {
          reason,
          pending_cancelled: cancelled,
        });
        return jsonResponse(req, { data: { charge: updated, cancelled_messages: cancelled }, error: null });
      }

      if (req.method === "POST" && action === "partial-payment") {
        const amountCents = Math.round(Number(body.amount_cents ?? 0));
        if (amountCents < 1)
          return jsonResponse(req, { data: null, error: "Informe o valor recebido." }, 400);
        const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paid_at ?? ""))
          ? String(body.paid_at)
          : new Date().toISOString().slice(0, 10);
        const method = ["pix", "boleto", "cartao", "dinheiro", "transferencia"].includes(
          String(body.method),
        )
          ? String(body.method)
          : "pix";
        const { data: payment, error: payErr } = await admin
          .from("cf_charge_payments")
          .insert({
            workspace_id: auth.workspaceId,
            charge_id: chargeId,
            client_id: charge.client_id,
            amount_cents: amountCents,
            paid_at: paidAt,
            method,
            source: "manual",
            status: "confirmed",
            receipt_url: String(body.receipt_url ?? "").slice(0, 500),
            receipt_path: String(body.receipt_path ?? "").slice(0, 500),
            notes: String(body.notes ?? "").slice(0, 400),
            confirmed_by: auth.userId,
          })
          .select("*")
          .single();
        if (payErr || !payment)
          return jsonResponse(req, { data: null, error: "Erro ao registrar pagamento parcial." }, 500);

        const newPaid = Number(charge.paid_amount_cents ?? 0) + amountCents;
        const total = Number(charge.amount_cents ?? 0);
        let updatedCharge: Record<string, unknown> = charge;
        if (newPaid >= total) {
          const { data: synced } = await admin.rpc("cf_apply_mp_payment_status", {
            p_charge_id: chargeId,
            p_next_status: "paid",
            p_mp_status: "manual_partial_completed",
            p_mp_status_detail: "Quitada por pagamentos parciais",
            p_mp_payment_id: null,
            p_amount_cents: total,
            p_source: "manual_panel",
          });
          if (synced) updatedCharge = synced as Record<string, unknown>;
          await admin
            .from("cf_charges")
            .update({ paid_amount_cents: newPaid, updated_at: new Date().toISOString() })
            .eq("id", chargeId)
            .eq("workspace_id", auth.workspaceId);
          await cancelPendingMessages(admin, auth.workspaceId, chargeId);
        } else {
          const { data: patched } = await admin
            .from("cf_charges")
            .update({ paid_amount_cents: newPaid, updated_at: new Date().toISOString() })
            .eq("id", chargeId)
            .eq("workspace_id", auth.workspaceId)
            .select("*")
            .single();
          if (patched) updatedCharge = patched as Record<string, unknown>;
        }
        await logChargeHistory(admin, auth.workspaceId, chargeId, auth.userId, "partial_payment", {
          amount_cents: amountCents,
          paid_at: paidAt,
          method,
          total_paid_cents: newPaid,
        });
        return jsonResponse(req, { data: { charge: updatedCharge, payment }, error: null }, 201);
      }

      if (req.method === "POST" && action === "manual-confirm") {
        const amountCents = Math.round(Number(body.amount_cents ?? charge.amount_cents ?? 0));
        const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paid_at ?? ""))
          ? String(body.paid_at)
          : new Date().toISOString().slice(0, 10);
        const method = ["pix", "boleto", "cartao", "dinheiro", "transferencia"].includes(
          String(body.method),
        )
          ? String(body.method)
          : "pix";
        const { data: synced, error } = await admin.rpc("cf_apply_mp_payment_status", {
          p_charge_id: chargeId,
          p_next_status: "paid",
          p_mp_status: "manual_confirmed",
          p_mp_status_detail: "Pagamento confirmado manualmente",
          p_mp_payment_id: null,
          p_amount_cents: amountCents,
          p_source: "manual_panel",
        });
        if (error || !synced)
          return jsonResponse(req, { data: null, error: "Erro ao confirmar pagamento." }, 500);

        await admin.from("cf_charge_payments").insert({
          workspace_id: auth.workspaceId,
          charge_id: chargeId,
          client_id: charge.client_id,
          amount_cents: amountCents,
          paid_at: paidAt,
          method,
          source: "manual",
          status: "confirmed",
          receipt_url: String(body.receipt_url ?? "").slice(0, 500),
          receipt_path: String(body.receipt_path ?? "").slice(0, 500),
          notes: String(body.notes ?? "").slice(0, 400),
          confirmed_by: auth.userId,
        });
        await admin
          .from("cf_charges")
          .update({
            paid_amount_cents: amountCents,
            confirmed_by: auth.userId,
            confirmation_source: "manual",
            confirmation_date: paidAt,
            confirmation_method: method,
            receipt_url: String(body.receipt_url ?? charge.receipt_url ?? "").slice(0, 500),
            receipt_path: String(body.receipt_path ?? charge.receipt_path ?? "").slice(0, 500),
            updated_at: new Date().toISOString(),
          })
          .eq("id", chargeId)
          .eq("workspace_id", auth.workspaceId);
        await cancelPendingMessages(admin, auth.workspaceId, chargeId);
        await logChargeHistory(admin, auth.workspaceId, chargeId, auth.userId, "manual_confirmed", {
          amount_cents: amountCents,
          paid_at: paidAt,
          method,
        });

        // Confirmação ao cliente somente após o registro efetivo
        let whatsappSent = false;
        if (body.send_confirmation !== false) {
          const { data: fresh } = await admin
            .from("cf_charges")
            .select("*, cf_clients(id, name, phone_sanitized)")
            .eq("id", chargeId)
            .eq("workspace_id", auth.workspaceId)
            .maybeSingle();
          if (fresh) {
            whatsappSent = await sendPaymentConfirmedWhatsAppOnce(
              admin,
              auth.workspaceId,
              fresh as Record<string, unknown>,
              origin,
            ).catch(() => false);
          }
        }
        // ETAPA 4 — webhooks assinados da empresa (charge.paid / payment.confirmed)
        try {
          const { afterPaymentConfirmed } = await import("./advanced/payment-hooks.server");
          await afterPaymentConfirmed({
            admin,
            workspaceId: auth.workspaceId,
            userId: auth.userId,
            chargeId,
            amountCents,
            chargeCode: String(charge.charge_code ?? ""),
          });
        } catch {
          // ganchos fiscais/integrações nunca bloqueiam a confirmação
        }
        try {
          const { dispatchWorkspaceWebhook } = await import("./advanced/webhooks.server");
          const payload = {
            charge_id: chargeId,
            charge_code: charge.charge_code,
            amount_cents: amountCents,
            paid_at: paidAt,
            source: "manual",
          };
          await dispatchWorkspaceWebhook({
            admin,
            workspaceId: auth.workspaceId,
            event: "charge.paid",
            dedupeKey: `charge.paid:${chargeId}`,
            data: payload,
          });
          await dispatchWorkspaceWebhook({
            admin,
            workspaceId: auth.workspaceId,
            event: "payment.confirmed",
            dedupeKey: `payment.confirmed:${chargeId}`,
            data: payload,
          });
        } catch {
          // falha de webhook nunca bloqueia a confirmação do pagamento
        }
        return jsonResponse(req, { data: { charge: synced, whatsapp_sent: whatsappSent }, error: null });
      }

      if (req.method === "POST" && action === "second-copy") {
        const portalClientId = String(charge.client_id ?? "").trim();
        if (!portalClientId)
          return jsonResponse(req, { data: null, error: "Cobrança sem cliente vinculado." }, 400);
        const portal = await ensurePortalLink(admin, auth.workspaceId, portalClientId, origin);
        // Etapa 20 — segunda via com encargos (multa/juros) e desconto vigente calculados no servidor.
        const { computeChargeAmounts } = await import("@/utils/chargeCalc");
        const amounts = computeChargeAmounts({
          amount_cents: Number(charge.amount_cents ?? 0),
          paid_amount_cents: Number(charge.paid_amount_cents ?? 0),
          due_date: String(charge.due_date ?? ""),
          status: String(charge.status ?? "pending"),
          fine_pct: Number(charge.fine_pct ?? 0),
          interest_pct_month: Number(charge.interest_pct_month ?? 0),
          discount_pct: Number(charge.discount_pct ?? 0),
          discount_until: charge.discount_until ? String(charge.discount_until) : null,
        });
        await logChargeHistory(admin, auth.workspaceId, chargeId, auth.userId, "second_copy", {
          portal_url: portal.url,
          total_due_cents: amounts.total_due_cents,
          fine_cents: amounts.fine_cents,
          interest_cents: amounts.interest_cents,
          discount_cents: amounts.discount_cents,
        });
        return jsonResponse(req, {
          data: {
            portal_url: portal.url,
            pix_code: charge.pix_qr_code ?? "",
            pix_qr_code_base64: charge.pix_qr_code_base64 ?? "",
            ticket_url: charge.pix_ticket_url ?? "",
            amount_cents: charge.amount_cents,
            due_date: charge.due_date,
            amounts,
          },
          error: null,
        });
      }
    }

    // =========================================================================
    // LINK INDIVIDUAL DO PORTAL
    // =========================================================================
    if (resource === "portal-link") {
      const clientId = String(url.searchParams.get("client_id") ?? "").trim();
      if (!clientId)
        return jsonResponse(req, { data: null, error: "Informe o cliente." }, 400);
      const { data: client } = await admin
        .from("cf_clients")
        .select("id, name")
        .eq("id", clientId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!client)
        return jsonResponse(req, { data: null, error: "Cliente não encontrado." }, 404);

      if (req.method === "GET") {
        const link = await ensurePortalLink(admin, auth.workspaceId, clientId, origin);
        const { data: logs } = await admin
          .from("cf_client_portal_access_logs")
          .select("id, action, created_at")
          .eq("client_id", clientId)
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false })
          .limit(20);
        return jsonResponse(req, { data: { ...link, logs: logs ?? [] }, error: null });
      }
      if (req.method === "POST" && action === "revoke") {
        assertAdminRole(auth);
        const revoked = await revokePortalLinks(admin, auth.workspaceId, clientId, auth.userId);
        return jsonResponse(req, { data: { revoked }, error: null });
      }
      if (req.method === "POST" && action === "renew") {
        assertAdminRole(auth);
        await revokePortalLinks(admin, auth.workspaceId, clientId, auth.userId);
        const link = await ensurePortalLink(admin, auth.workspaceId, clientId, origin);
        return jsonResponse(req, { data: link, error: null });
      }
    }

    // =========================================================================
    // MODELOS DE MENSAGEM
    // =========================================================================
    if (resource === "templates") {
      await ensureDefaultTemplates(admin, auth.workspaceId);
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_message_templates")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: true });
        const order = DEFAULT_TEMPLATES.map((t) => t.key);
        // Auditoria Etapa 5: modelos antigos salvos sem {link_portal} são exibidos já com a variável.
        const items = (data ?? [])
          .map((row) => {
            const content = String(row.content ?? "");
            return /\{link_portal\}/.test(content)
              ? row
              : {
                  ...row,
                  content: `${content}\n\nAcompanhe sua cobrança no portal: {link_portal}`,
                };
          })
          .sort(
            (a, b) => order.indexOf(String(a.template_key)) - order.indexOf(String(b.template_key)),
          );
        return jsonResponse(req, { data: items, error: null });
      }
      if (req.method === "POST" && action === "save") {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const key = String(body.template_key ?? "");
        const def = DEFAULT_TEMPLATES.find((t) => t.key === key);
        if (!def) return jsonResponse(req, { data: null, error: "Modelo inválido." }, 400);
        const content = String(body.content ?? "");
        const isActive = body.is_active !== false;
        const validation = validateTemplateContent(content, def.isCollection);
        if (validation) return jsonResponse(req, { data: null, error: validation }, 400);
        if (isActive && def.isCollection && !/\{link_portal\}/.test(content)) {
          return jsonResponse(
            req,
            {
              data: null,
              error: "Não é possível ativar um modelo de cobrança sem a variável {link_portal}.",
            },
            400,
          );
        }
        const { data, error } = await admin
          .from("cf_message_templates")
          .upsert(
            {
              workspace_id: auth.workspaceId,
              template_key: key,
              name: def.name,
              event_type: def.eventType,
              content,
              is_active: isActive,
              is_default: false,
              updated_by: auth.userId,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "workspace_id,template_key" },
          )
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao salvar modelo." }, 500);
        return jsonResponse(req, { data, error: null });
      }
      if (req.method === "POST" && action === "restore") {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const key = String(body.template_key ?? "");
        const def = DEFAULT_TEMPLATES.find((t) => t.key === key);
        if (!def) return jsonResponse(req, { data: null, error: "Modelo inválido." }, 400);
        const { data, error } = await admin
          .from("cf_message_templates")
          .upsert(
            {
              workspace_id: auth.workspaceId,
              template_key: key,
              name: def.name,
              event_type: def.eventType,
              content: def.content,
              is_active: true,
              is_default: true,
              updated_by: auth.userId,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "workspace_id,template_key" },
          )
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao restaurar modelo." }, 500);
        return jsonResponse(req, { data, error: null });
      }
    }

    // =========================================================================
    // RÉGUA AUTOMÁTICA — REGRAS, AGENDAMENTOS E PROCESSAMENTO
    // =========================================================================
    if (resource === "rules") {
      await ensureDefaultRules(admin, auth.workspaceId);
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_collection_rules")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .order("sort_order", { ascending: true });
        const { data: ws } = await admin
          .from("cf_workspaces")
          .select("auto_send_enabled, collection_timezone")
          .eq("id", auth.workspaceId)
          .maybeSingle();
        return jsonResponse(req, {
          data: {
            rules: data ?? [],
            auto_send_enabled: ws?.auto_send_enabled === true,
            timezone: ws?.collection_timezone ?? "America/Sao_Paulo",
          },
          error: null,
        });
      }
      if (req.method === "POST") {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const name = String(body.name ?? "")
          .trim()
          .slice(0, 100);
        if (name.length < 2)
          return jsonResponse(req, { data: null, error: "Informe o nome da regra." }, 400);
        const { data, error } = await admin
          .from("cf_collection_rules")
          .insert({
            workspace_id: auth.workspaceId,
            name,
            offset_days: Math.max(-60, Math.min(120, Math.round(Number(body.offset_days ?? 0)) || 0)),
            send_time: /^\d{2}:\d{2}$/.test(String(body.send_time ?? ""))
              ? String(body.send_time)
              : "09:00",
            template_key: String(body.template_key ?? "before_due"),
            channel: "whatsapp",
            is_active: body.is_active !== false,
            sort_order: Math.round(Number(body.sort_order ?? 10)) || 10,
          })
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao criar regra." }, 500);
        return jsonResponse(req, { data, error: null }, 201);
      }
      if (req.method === "PATCH" && id) {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (typeof body.name === "string" && body.name.trim().length >= 2)
          patch.name = body.name.trim().slice(0, 100);
        if (body.offset_days !== undefined)
          patch.offset_days = Math.max(-60, Math.min(120, Math.round(Number(body.offset_days)) || 0));
        if (typeof body.send_time === "string" && /^\d{2}:\d{2}$/.test(body.send_time))
          patch.send_time = body.send_time;
        if (typeof body.template_key === "string") patch.template_key = body.template_key;
        if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
        const { data, error } = await admin
          .from("cf_collection_rules")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Regra não encontrada." }, 404);
        return jsonResponse(req, { data, error: null });
      }
      if (req.method === "DELETE" && id) {
        assertAdminRole(auth);
        const { error } = await admin
          .from("cf_collection_rules")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        if (error) return jsonResponse(req, { data: null, error: "Erro ao excluir regra." }, 500);
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    if (resource === "collection") {
      if (req.method === "GET" && action === "scheduled") {
        const chargeId = url.searchParams.get("charge_id") ?? "";
        let query = admin
          .from("cf_scheduled_messages")
          .select("*, cf_charges(charge_code, title, due_date, status, cf_clients(name))")
          .eq("workspace_id", auth.workspaceId)
          .order("scheduled_for", { ascending: false })
          .limit(120);
        if (chargeId) query = query.eq("charge_id", chargeId);
        const { data, error } = await query;
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao listar agendamentos." }, 500);
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      if (req.method === "POST" && action === "toggle-auto-send") {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const enabled = body.enabled === true;
        const { error } = await admin
          .from("cf_workspaces")
          .update({ auto_send_enabled: enabled })
          .eq("id", auth.workspaceId);
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao atualizar envio automático." }, 500);
        return jsonResponse(req, { data: { auto_send_enabled: enabled }, error: null });
      }
      if (req.method === "POST" && action === "reschedule-all") {
        assertAdminRole(auth);
        const { data: charges } = await admin
          .from("cf_charges")
          .select("id")
          .eq("workspace_id", auth.workspaceId)
          .in("status", ["pending", "overdue"])
          .limit(300);
        let total = 0;
        for (const ch of charges ?? []) {
          const res = await rescheduleChargeMessages(admin, auth.workspaceId, String(ch.id));
          total += res.scheduled;
        }
        return jsonResponse(req, { data: { scheduled: total }, error: null });
      }
      if (req.method === "POST" && action === "process") {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const result = await processDueScheduledMessages({
          admin,
          workspaceId: auth.workspaceId,
          origin,
          force: body.force === true,
        });
        return jsonResponse(req, { data: result, error: null });
      }
    }

    // =========================================================================
    // HISTÓRICO DO CLIENTE (contratos, cobranças, pagamentos e mensagens)
    // =========================================================================
    if (resource === "client-history" && req.method === "GET") {
      const clientId = url.searchParams.get("client_id") ?? "";
      if (!clientId)
        return jsonResponse(req, { data: null, error: "Informe o cliente." }, 400);
      const [contracts, charges, payments, messages, negotiations, clientRes] = await Promise.all([
        admin
          .from("cf_contracts")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .eq("client_id", clientId)
          .order("created_at", { ascending: false }),
        admin
          .from("cf_charges")
          .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, paid_at, created_at")
          .eq("workspace_id", auth.workspaceId)
          .eq("client_id", clientId)
          .order("due_date", { ascending: false })
          .limit(100),
        admin
          .from("cf_charge_payments")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .eq("client_id", clientId)
          .order("created_at", { ascending: false })
          .limit(100),
        admin
          .from("cf_messages")
          .select("id, event_type, status, message, created_at, charge_id")
          .eq("workspace_id", auth.workspaceId)
          .eq("client_id", clientId)
          .order("created_at", { ascending: false })
          .limit(60),
        // Etapa 20 — acordos/negociações do cliente no histórico financeiro.
        admin
          .from("cf_negotiations")
          .select("id, charge_id, status, discount_pct, open_amount_cents, negotiated_total_cents, installments, first_due_date, created_at, approved_at")
          .eq("workspace_id", auth.workspaceId)
          .eq("client_id", clientId)
          .order("created_at", { ascending: false })
          .limit(50),
        // Etapa 20 — dados cadastrais e anexo privado (document_url) do cliente.
        admin
          .from("cf_clients")
          .select("id, name, status, notes, document_url, person_type, cpf_masked, cnpj_masked")
          .eq("workspace_id", auth.workspaceId)
          .eq("id", clientId)
          .maybeSingle(),
      ]);
      return jsonResponse(req, {
        data: {
          contracts: contracts.data ?? [],
          charges: charges.data ?? [],
          payments: payments.data ?? [],
          messages: messages.data ?? [],
          negotiations: negotiations.data ?? [],
          client: clientRes.data ?? null,
        },
        error: null,
      });
    }

    // =========================================================================
    // LIMITES DO PLANO (para avisos na interface)
    // =========================================================================
    if (resource === "limits" && req.method === "GET") {
      const { loadWorkspacePlanLimits } = await import("./plan-limits.server");
      const limits = await loadWorkspacePlanLimits(admin, auth.workspaceId);
      const [clients, charges] = await Promise.all([
        admin.from("cf_clients").select("id", { count: "exact", head: true }).eq("workspace_id", auth.workspaceId),
        admin.from("cf_charges").select("id", { count: "exact", head: true }).eq("workspace_id", auth.workspaceId),
      ]);
      return jsonResponse(req, {
        data: {
          limits,
          usage: { clients: clients.count ?? 0, charges: charges.count ?? 0 },
        },
        error: null,
      });
    }

    return jsonResponse(req, { data: null, error: "Recurso não encontrado." }, 404);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    console.error("[cf-collection] erro interno:", err);
    const raw = err instanceof Error ? err.message : "";
    if (/Missing Supabase environment variable|Missing runtime service key/i.test(raw)) {
      return jsonResponse(
        req,
        { data: null, error: "Serviço temporariamente indisponível. Tente novamente em instantes." },
        503,
      );
    }
    // Etapa 47 — auditoria: erro interno nunca devolve detalhe técnico/segredo ao cliente.
    const { sanitizeErrorText } = await import("./advanced/health-utils");
    return jsonResponse(
      req,
      {
        data: null,
        error: sanitizeErrorText(raw, 240) || "Erro interno no servidor.",
      },
      500,
    );
  }
}
