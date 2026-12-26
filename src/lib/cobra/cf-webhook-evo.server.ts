import type { SupabaseClient } from "@supabase/supabase-js";
import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { dispatchEvolutionMessage } from "./evolution.server";
import { createAdminClient, requireAuthContext, ResponseError } from "./supabase.server";
import { formatCurrencyBRL, formatDateBR, sanitizePhoneNumber } from "./validators.server";

export function safeSimulatorHistory(raw: unknown): ChatTurn[] {
  return Array.isArray(raw) ? raw.filter((turn): turn is ChatTurn => !!turn && typeof turn === "object" && (turn.role === "user" || turn.role === "assistant") && typeof turn.content === "string" && turn.content.length <= 4000).slice(-10) : [];
}

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

function buildDynamicBillingPrompt(params: {
  workspace: Record<string, unknown>;
  agent: Record<string, unknown>;
  pendingCharges: Array<Record<string, unknown>>;
  knowledge: Array<{ title: string; category: string; content: string }>;
}): string {
  const chargesLines = params.pendingCharges.slice(0, 10).map((c) => {
    const client = (c.cf_clients ?? {}) as Record<string, unknown>;
    return `- Cobrança #${c.charge_code} | Cliente: ${client.name ?? "N/A"} | ${c.title} | Valor: ${formatCurrencyBRL(Number(c.amount_cents ?? 0))} | Vencimento: ${formatDateBR(String(c.due_date ?? ""))} | Status: ${c.status}${c.pix_qr_code ? ` | PIX Copia e Cola: ${c.pix_qr_code}` : ""}`;
  });

  const kbLines = params.knowledge.map(
    (k) => `[${k.category.toUpperCase()}] ${k.title}: ${k.content}`,
  );

  return [
    `Você é ${params.agent.agent_name || "Clara · Assistente Financeira"} da empresa "${params.workspace.name}".`,
    `Tom de voz: ${params.agent.tone || "Cordial, clara e resolutiva"}.`,
    String(params.agent.system_prompt || ""),
    "",
    "=== COBRANÇAS E PIX EM ABERTO (DADOS REAIS DO PAINEL) ===",
    chargesLines.length > 0
      ? chargesLines.join("\n")
      : "Nenhuma cobrança em aberto encontrada para este contato.",
    "",
    kbLines.length > 0 ? "=== BASE DE CONHECIMENTO ===\n" + kbLines.join("\n") : "",
    "",
    "=== INSTRUÇÕES DE ATENDIMENTO E AÇÃO ESTRUTURADA ===",
    "Responda em português do Brasil de forma natural e objetiva para WhatsApp.",
    "Se o cliente pedir 2ª via PIX de uma cobrança listada acima, envie o valor, vencimento e o código PIX Copia e Cola exato.",
    "Se o contato demonstrar interesse comercial em contratar serviços ou agendar um retorno/reunião, colete nome e interesse e anexe ao final da sua resposta EXATAMENTE um bloco JSON delimitado por <LEAD_JSON> e </LEAD_JSON>:",
    '<LEAD_JSON>{"name":"Nome","company":"Empresa","estimated_value_cents":150000,"notes":"Resumo do interesse","schedule_iso":""}</LEAD_JSON>',
    "NUNCA invente valores ou chaves PIX que não estejam listados acima.",
  ].join("\n");
}

async function runOpenAiTurn(params: {
  admin: SupabaseClient;
  workspaceId: string;
  userId: string | null;
  feature: "whatsapp_agent";
  temperature: number;
  systemPrompt: string;
  history: ChatTurn[];
}): Promise<{
  ok: boolean;
  reply: string;
  extractedLead: Record<string, unknown> | null;
  reason: string;
  code: string;
}> {
  // Etapa 41 — o agente de WhatsApp passa pelo serviço central de IA:
  // plano, consentimento, limite mensal global e por funcionalidade, cache, timeout,
  // trava de concorrência, custo estimado e registro de uso.
  const { runCentralAiCall } = await import("./advanced/intelligence/ai-gateway.server");
  const history = params.history.slice(-12);
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const previous = history.filter((m) => m !== lastUser);
  const result = await runCentralAiCall(params.admin, {
    workspaceId: params.workspaceId,
    userId: params.userId,
    feature: params.feature,
    featureKey: "int_ai",
    systemPrompt: params.systemPrompt,
    userContent: lastUser?.content ?? "",
    history: previous,
    temperature: Number.isFinite(params.temperature) ? params.temperature : 0.35,
    maxTokens: 500,
    timeoutMs: 25_000,
    dataSentSummary: {
      channel: "whatsapp",
      history_turns: previous.length,
      personal_data_sent: "contact_name_and_open_charges_only",
    },
  });
  if (!result.ok) {
    return { ok: false, reply: "", extractedLead: null, reason: result.reason, code: result.code };
  }

  const rawReply = result.text.trim();
  let extractedLead: Record<string, unknown> | null = null;
  let cleanReply = rawReply;
  const match = rawReply.match(/<LEAD_JSON>([\s\S]*?)<\/LEAD_JSON>/);
  if (match && match[1]) {
    try {
      extractedLead = JSON.parse(match[1].trim());
    } catch {
      extractedLead = null;
    }
    cleanReply = rawReply.replace(/<LEAD_JSON>[\s\S]*?<\/LEAD_JSON>/, "").trim();
  }

  return {
    ok: true,
    reply: cleanReply || "Olá! Como posso ajudar com sua cobrança ou atendimento?",
    extractedLead,
    reason: result.reason,
    code: result.code,
  };
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return jsonResponse(req, { data: null, error: "Método não suportado." }, 405);
  }

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "";

    // =========================================================================
    // POST ?action=simulate — Simulador ao Vivo no Painel (autenticado via JWT)
    // =========================================================================
    if (action === "simulate") {
      const { auth, admin } = await requireAuthContext(req);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const message = String(body.message ?? "").trim();
      if (!message) {
        return jsonResponse(
          req,
          { data: null, error: "Digite uma mensagem para testar o agente." },
          400,
        );
      }

      const [wsRes, agentRes, chargesRes, kbRes] = await Promise.all([
        admin.from("cf_workspaces").select("*").eq("id", auth.workspaceId).single(),
        admin
          .from("cf_ai_agent_config")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle(),
        admin
          .from("cf_charges")
          .select("*, cf_clients(name, phone_sanitized)")
          .eq("workspace_id", auth.workspaceId)
          .in("status", ["pending", "overdue"])
          .limit(10),
        admin
          .from("cf_knowledge_base")
          .select("title, category, content")
          .eq("workspace_id", auth.workspaceId)
          .eq("is_active", true),
      ]);

      const agent = agentRes.data;
      const history = safeSimulatorHistory(body.history);
      history.push({ role: "user", content: message });

      const systemPrompt = buildDynamicBillingPrompt({
        workspace: (wsRes.data ?? {}) as Record<string, unknown>,
        agent: (agent ?? {}) as Record<string, unknown>,
        pendingCharges: (chargesRes.data ?? []) as Array<Record<string, unknown>>,
        knowledge: (kbRes.data ?? []) as Array<{
          title: string;
          category: string;
          content: string;
        }>,
      });

      // Etapa 41 — simulação também passa pelo serviço central de IA (limite, consentimento, registro).
      const aiResult = await runOpenAiTurn({
        admin,
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        feature: "whatsapp_agent",
        temperature: Number(agent?.temperature ?? 0.35),
        systemPrompt,
        history,
      });
      if (!aiResult.ok) {
        return jsonResponse(req, { data: null, error: aiResult.reason }, 429);
      }

      return jsonResponse(req, {
        data: {
          reply: aiResult.reply,
          extracted_lead: aiResult.extractedLead,
          charges_loaded: (chargesRes.data ?? []).length,
          knowledge_items_loaded: (kbRes.data ?? []).length,
        },
        error: null,
      });
    }

    // =========================================================================
    // WEBHOOK EVOLUTION API — Pipeline 5 Nós (TRIGGER → CONTEXT → AI → ACTION → REPLY)
    // =========================================================================
    const tenantSlug = url.searchParams.get("tenant") ?? "";
    const secret = url.searchParams.get("secret") ?? req.headers.get("x-webhook-secret") ?? "";
    if (!tenantSlug || !secret) {
      return jsonResponse(req, { data: null, error: "Credenciais do webhook ausentes." }, 401);
    }

    const admin = await createAdminClient();
    const { data: workspace } = await admin
      .from("cf_workspaces")
      .select("*")
      .eq("slug", tenantSlug)
      .eq("webhook_secret", secret)
      .maybeSingle();

    if (!workspace) {
      return jsonResponse(req, { data: null, error: "Webhook não autorizado." }, 401);
    }

    const payload = (await req.json().catch(() => ({}))) as Record<string, unknown>;

    // Etapa 67 — eventos de conexão da Evolution API (QR/conexão/desconexão) atualizam o
    // status da instância lógica da empresa, sem armazenar QR Code e sem misturar tenants.
    const rawEventName = String(payload.event ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const payloadInstance = String(payload.instance ?? "").trim();
    if (rawEventName === "connectionupdate" || rawEventName === "qrcodeupdated") {
      if (payloadInstance) {
        const { applyWebhookStatus } = await import("./advanced/partner-evolution.server");
        const dataObj = (payload.data ?? {}) as Record<string, unknown>;
        const state = dataObj["state"] ?? dataObj["status"] ?? (rawEventName === "qrcodeupdated" ? "qr" : "");
        const owner = String(dataObj["wuid"] ?? dataObj["owner"] ?? "").replace(/@.*$/, "").replace(/\D/g, "");
        await applyWebhookStatus(admin, payloadInstance, state, owner || undefined);
      }
      return jsonResponse(req, { data: { processed: "connection_event" }, error: null }, 200);
    }

    // Auditoria Etapa 5: o webhook de entrada (IA) só processa quando o envio automático
    // foi ativado conscientemente pelo administrador da empresa.
    if (workspace.auto_send_enabled !== true) {
      return jsonResponse(req, { data: { ignored: "auto_send_disabled" }, error: null }, 200);
    }

    // Etapa 44 — a instância informada no webhook precisa ser a instância configurada da empresa.
    if (payloadInstance) {
      const [{ data: evoCfg }, { data: logicalInstance }] = await Promise.all([
        admin
          .from("cf_evolution_config")
          .select("selected_instance")
          .eq("workspace_id", workspace.id)
          .maybeSingle(),
        admin
          .from("cf_evolution_instances")
          .select("instance_name")
          .eq("workspace_id", workspace.id)
          .maybeSingle(),
      ]);
      const expectedInstance = String(evoCfg?.selected_instance ?? "").trim();
      const logicalName = String(logicalInstance?.instance_name ?? "").trim();
      const matches = (expectedInstance && payloadInstance === expectedInstance) || (logicalName && payloadInstance === logicalName);
      if ((expectedInstance || logicalName) && !matches) {
        return jsonResponse(req, { data: { ignored: "instance_mismatch" }, error: null }, 200);
      }
    }

    // Etapa 36 — monitoramento de webhooks recebidos (Central de Saúde).
    const { recordInboundWebhook } = await import("./advanced/webhook-inbound.server");
    const evoEventId = String(
      ((payload.data as Record<string, unknown> | undefined)?.key as Record<string, unknown> | undefined)?.id ??
        payload.id ??
        "",
    ).slice(0, 160);
    // Etapa 44 — idempotência: evento já processado não gera nova resposta automática.
    if (evoEventId) {
      const { data: already } = await admin
        .from("cf_webhook_inbound_events")
        .select("status")
        .eq("provider", "evolution")
        .eq("event_id", evoEventId)
        .maybeSingle();
      if (already && (already.status === "processed" || already.status === "duplicate")) {
        return jsonResponse(req, { data: { ignored: "duplicate_event" }, error: null }, 200);
      }
    }
    await recordInboundWebhook(admin, {
      workspaceId: String(workspace.id),
      provider: "evolution",
      eventId: evoEventId,
      eventType: String(payload.event ?? "messages.upsert"),
      status: "received",
      signatureValid: true,
    });
    const rawEvent = String(payload.event ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    if (rawEvent && rawEvent !== "messagesupsert") {
      return jsonResponse(req, { data: { ignored: rawEvent }, error: null }, 200);
    }

    const msgData = (payload.data ?? {}) as Record<string, unknown>;
    const key = (msgData.key ?? {}) as Record<string, unknown>;
    if (key.fromMe === true) {
      return jsonResponse(req, { data: { ignored: "fromMe" }, error: null }, 200);
    }

    const remoteJid = String(key.remoteJid ?? "");
    if (!remoteJid || remoteJid.endsWith("@g.us") || remoteJid === "status@broadcast") {
      return jsonResponse(req, { data: { ignored: "group_or_status" }, error: null }, 200);
    }

    const effectiveJid =
      remoteJid.endsWith("@lid") && key.remoteJidAlt ? String(key.remoteJidAlt) : remoteJid;
    const rawPhone = effectiveJid.replace(/@s\.whatsapp\.net$/i, "").replace(/@c\.us$/i, "");
    const phoneCheck = sanitizePhoneNumber(rawPhone);
    if (!phoneCheck.valid || !phoneCheck.sanitized) {
      return jsonResponse(req, { data: { ignored: "invalid_phone" }, error: null }, 200);
    }

    const msgObj = (msgData.message ?? {}) as Record<string, unknown>;
    const incomingText = String(
      msgObj.conversation ??
        (msgObj.extendedTextMessage as Record<string, unknown> | undefined)?.text ??
        (msgObj.buttonsResponseMessage as Record<string, unknown> | undefined)
          ?.selectedDisplayText ??
        (msgObj.listResponseMessage as Record<string, unknown> | undefined)?.title ??
        (msgObj.templateButtonReplyMessage as Record<string, unknown> | undefined)
          ?.selectedDisplayText ??
        (msgObj.imageMessage as Record<string, unknown> | undefined)?.caption ??
        "",
    ).trim();

    if (!incomingText) {
      return jsonResponse(req, { data: { ignored: "empty_text" }, error: null }, 200);
    }

    const phoneSanitized = phoneCheck.sanitized;
    const pushName = String(msgData.pushName ?? "Contato WhatsApp").slice(0, 80);

    // 01. TRIGGER — Grava log de entrada
    await admin.from("cf_messages").insert({
      workspace_id: workspace.id,
      direction: "inbound",
      event_type: "inbound_webhook",
      message: incomingText,
      phone_sanitized: phoneSanitized,
      instance_name: String(payload.instance ?? ""),
      status: "received",
    });

    // 02. CONTEXT — Carrega workflow, agente, cliente/cobranças, base e sessão em paralelo
    const [wfRes, agentRes, clientRes, kbRes, sessionRes] = await Promise.all([
      admin.from("cf_workflows").select("*").eq("workspace_id", workspace.id).maybeSingle(),
      admin.from("cf_ai_agent_config").select("*").eq("workspace_id", workspace.id).maybeSingle(),
      admin
        .from("cf_clients")
        .select("id, name, whatsapp_opt_out, contact_consent")
        .eq("workspace_id", workspace.id)
        .eq("phone_sanitized", phoneSanitized)
        .maybeSingle(),
      admin
        .from("cf_knowledge_base")
        .select("title, category, content")
        .eq("workspace_id", workspace.id)
        .eq("is_active", true),
      admin
        .from("cf_conversation_sessions")
        .select("*")
        .eq("workspace_id", workspace.id)
        .eq("phone_sanitized", phoneSanitized)
        .maybeSingle(),
    ]);

    const wfNodes = Array.isArray(wfRes.data?.nodes)
      ? (wfRes.data.nodes as Array<{ id?: string; enabled?: boolean }>)
      : [];
    const isNodeEnabled = (nodeId: string) => {
      const n = wfNodes.find((x) => x.id === nodeId);
      return n ? n.enabled !== false : true;
    };

    const agent = agentRes.data;

    // Etapa 44 — opt-out e consentimento (LGPD): "PARAR", "SAIR", "CANCELAR" ou "NÃO QUERO"
    // registram o descadastro do contato e encerram o atendimento automático.
    const optOutMatch = /^\s*(parar|sair|cancelar|descadastrar|nao quero|não quero|stop)\b/i.test(
      incomingText,
    );
    if (optOutMatch) {
      if (clientRes.data?.id) {
        await admin
          .from("cf_clients")
          .update({
            whatsapp_opt_out: true,
            contact_consent: false,
            updated_at: new Date().toISOString(),
          })
          .eq("id", clientRes.data.id)
          .eq("workspace_id", workspace.id);
      }
      await admin.from("cf_audit_logs").insert({
        workspace_id: workspace.id,
        action: "whatsapp.opt_out",
        entity_type: "client",
        entity_id: String(clientRes.data?.id ?? phoneSanitized),
        metadata: { phone_sanitized: phoneSanitized, source: "inbound_webhook" },
      });
      await dispatchEvolutionMessage({
        admin,
        workspaceId: workspace.id,
        phoneRaw: phoneSanitized,
        message:
          "Pronto! Você não receberá mais mensagens automáticas de cobrança por aqui. Se precisar de atendimento, é só chamar.",
        eventType: "manual",
        clientId: clientRes.data?.id ?? null,
        maxRetries: 1,
        allowOptOut: true,
      }).catch(() => null);
      return jsonResponse(req, { data: { processed: true, opt_out: true }, error: null }, 200);
    }

    // Etapa 44 — contato sem consentimento ou com opt-out não recebe resposta automática.
    if (clientRes.data && (clientRes.data.whatsapp_opt_out === true || clientRes.data.contact_consent === false)) {
      return jsonResponse(req, { data: { logged: true, ai_skipped: true, reason: "opt_out" }, error: null }, 200);
    }

    if (
      wfRes.data?.is_active === false ||
      !isNodeEnabled("trigger-webhook") ||
      !isNodeEnabled("ai-agent") ||
      !agent ||
      !agent.enabled ||
      sessionRes.data?.handoff_to_human === true
    ) {
      return jsonResponse(req, { data: { logged: true, ai_skipped: true }, error: null }, 200);
    }

    let pendingCharges: Array<Record<string, unknown>> = [];
    if (isNodeEnabled("catalog-sync") && agent.auto_sync_context !== false && clientRes.data?.id) {
      const { data: ch } = await admin
        .from("cf_charges")
        .select("*, cf_clients(name, phone_sanitized)")
        .eq("workspace_id", workspace.id)
        .eq("client_id", clientRes.data.id)
        .in("status", ["pending", "overdue"])
        .limit(5);
      pendingCharges = (ch ?? []) as Array<Record<string, unknown>>;
    }

    // 03. AI — Executa turno pelo serviço central de IA (Etapa 41)
    const prevHistory: ChatTurn[] = Array.isArray(sessionRes.data?.messages)
      ? (sessionRes.data.messages as ChatTurn[])
      : [];
    const nextHistory: ChatTurn[] = [
      ...prevHistory.slice(-11),
      { role: "user", content: incomingText },
    ];

    const systemPrompt = buildDynamicBillingPrompt({
      workspace: workspace as Record<string, unknown>,
      agent: agent as Record<string, unknown>,
      pendingCharges,
      knowledge: isNodeEnabled("catalog-sync")
        ? ((kbRes.data ?? []) as Array<{ title: string; category: string; content: string }>)
        : [],
    });

    const aiResult = await runOpenAiTurn({
      admin,
      workspaceId: String(workspace.id),
      userId: null,
      feature: "whatsapp_agent",
      temperature: Number(agent.temperature ?? 0.35),
      systemPrompt,
      history: nextHistory,
    });

    // Etapa 41 — fallback: provedor indisponível, IA desativada, sem consentimento ou limite atingido.
    // Não envia resposta automática e não registra a solicitação como concluída.
    if (!aiResult.ok) {
      // Etapa 41 — falha/bloqueio não é registrado como concluído: fica como "failed" com o motivo.
      await recordInboundWebhook(admin, {
        workspaceId: String(workspace.id),
        provider: "evolution",
        eventId: evoEventId,
        eventType: String(payload.event ?? "messages.upsert"),
        status: "failed",
        signatureValid: true,
        error: `IA não respondeu (${aiResult.code}): ${aiResult.reason}`,
      });
      return jsonResponse(
        req,
        { data: { logged: true, ai_skipped: true, reason: aiResult.code }, error: null },
        200,
      );
    }

    // Salva memória da conversa
    await admin.from("cf_conversation_sessions").upsert(
      {
        workspace_id: workspace.id,
        phone_sanitized: phoneSanitized,
        messages: [...nextHistory, { role: "assistant", content: aiResult.reply }].slice(-14),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,phone_sanitized" },
    );

    // 04. ACTION — Registra Lead / Retorno no CRM se detectado
    if (
      aiResult.extractedLead &&
      agent.auto_create_leads !== false &&
      isNodeEnabled("order-create")
    ) {
      const lead = aiResult.extractedLead;
      const { data: createdLead } = await admin
        .from("cf_leads")
        .insert({
          workspace_id: workspace.id,
          name: String(lead.name || pushName).slice(0, 100),
          company: String(lead.company || "").slice(0, 100),
          phone_raw: phoneSanitized,
          phone_sanitized: phoneSanitized,
          stage: "novo",
          estimated_value_cents: Math.max(0, Math.round(Number(lead.estimated_value_cents ?? 0))),
          source: "whatsapp_ia",
          temperature: "quente",
          notes: String(lead.notes || "Capturado automaticamente pelo WhatsApp IA").slice(0, 500),
        })
        .select("id")
        .single();

      if (createdLead && typeof lead.schedule_iso === "string" && lead.schedule_iso.trim()) {
        await admin.from("cf_appointments").insert({
          workspace_id: workspace.id,
          lead_id: createdLead.id,
          title: `Retorno WhatsApp IA · ${String(lead.name || pushName)}`,
          description: String(lead.notes || ""),
          scheduled_at: lead.schedule_iso,
          type: "retorno",
          status: "agendado",
        });
      }
    }

    // 05. REPLY — Disparo Evolution API
    if (isNodeEnabled("evolution-reply")) {
      await dispatchEvolutionMessage({
        admin,
        workspaceId: workspace.id,
        phoneRaw: phoneSanitized,
        message: aiResult.reply,
        eventType: "ai_reply",
        clientId: clientRes.data?.id ?? null,
        maxRetries: 2,
      });
    }

    await recordInboundWebhook(admin, {
      workspaceId: String(workspace.id),
      provider: "evolution",
      eventId: evoEventId,
      eventType: String(payload.event ?? "messages.upsert"),
      status: "processed",
      signatureValid: true,
    });
    return jsonResponse(req, { data: { processed: true }, error: null }, 200);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    // Etapa 47 — auditoria: webhook nunca expõe detalhe técnico/segredo na resposta.
    const { sanitizeErrorText } = await import("./advanced/health-utils");
    return jsonResponse(
      req,
      {
        data: null,
        error: sanitizeErrorText(
          err instanceof Error ? err.message : "Erro no webhook Evolution.",
        ),
      },
      500,
    );
  }
}
