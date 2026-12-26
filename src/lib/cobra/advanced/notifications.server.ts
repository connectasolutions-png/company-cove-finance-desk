import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";

/**
 * Etapa 35 — Central de notificações da empresa.
 * As notificações são derivadas de dados reais (cobranças vencidas, pagamentos confirmados,
 * solicitações do portal, falhas de integração/automação, novos clientes, assinatura e alertas
 * administrativos). O estado de leitura fica em cf_notification_reads por usuário e empresa.
 */

export type NotificationCategory =
  | "payments"
  | "overdue"
  | "integration"
  | "automation"
  | "portal"
  | "clients"
  | "subscription"
  | "admin";

export type NotificationSeverity = "info" | "good" | "warn" | "bad";

export interface WorkspaceNotification {
  key: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link: string;
  created_at: string;
  severity: NotificationSeverity;
  entity_type: string;
  entity_id: string;
}

const PORTAL_KIND_LABEL: Record<string, string> = {
  discount: "Desconto",
  installment: "Parcelamento",
  due_date_change: "Alteração de vencimento",
  agreement: "Acordo",
};

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dateBR(value: string): string {
  const parts = value.slice(0, 10).split("-");
  if (parts.length !== 3) return value;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function nested(row: Record<string, unknown>, key: string, field: string): string {
  return String(asRecord(row[key])[field] ?? "");
}

function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (!Number.isFinite(target)) return null;
  return Math.ceil((target - Date.now()) / 86400000);
}

export async function buildNotifications(
  admin: SupabaseClient,
  workspaceId: string,
  isAdmin: boolean,
): Promise<WorkspaceNotification[]> {
  const today = new Date().toISOString().slice(0, 10);
  const since7 = new Date(Date.now() - 7 * 86400000).toISOString();

  const [overdueRes, paymentsRes, clientsRes, portalRes, opsRes, subRes, controlRes, referralsRes, rewardsRes, rewardAppsRes, oauthRes] =
    await Promise.all([
      admin
        .from("cf_charges")
        .select("id, charge_code, title, amount_cents, due_date, status, cf_clients(name)")
        .eq("workspace_id", workspaceId)
        .in("status", ["pending", "overdue"])
        .lt("due_date", today)
        .order("due_date", { ascending: true })
        .limit(20),
      admin
        .from("cf_charge_payments")
        .select(
          "id, charge_id, amount_cents, paid_at, created_at, cf_charges(charge_code, title, cf_clients(name))",
        )
        .eq("workspace_id", workspaceId)
        .eq("status", "confirmed")
        .gte("created_at", since7)
        .order("created_at", { ascending: false })
        .limit(15),
      admin
        .from("cf_clients")
        .select("id, name, created_at")
        .eq("workspace_id", workspaceId)
        .gte("created_at", since7)
        .order("created_at", { ascending: false })
        .limit(10),
      admin
        .from("cf_portal_requests")
        .select("id, kind, status, created_at, client_id, charge_id, cf_clients(name)")
        .eq("workspace_id", workspaceId)
        .in("status", ["received", "in_review", "needs_info"])
        .order("created_at", { ascending: false })
        .limit(15),
      admin
        .from("cf_ops_events")
        .select("id, category, severity, source, message, created_at")
        .eq("workspace_id", workspaceId)
        .in("severity", ["error", "critical"])
        .gte("created_at", since7)
        .order("created_at", { ascending: false })
        .limit(20),
      admin
        .from("cf_workspace_subscriptions")
        .select("status, next_due_at, ends_at, billing_type")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin
        .from("cf_automation_controls")
        .select("paused, reason, paused_at")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      // Etapa 49 — indicações e recompensas do programa de indicação da empresa.
      admin
        .from("cf_referrals")
        .select("id, referred_email, lifecycle_status, status, referred_plan_slug, created_at, approved_at, reward_released_at, review_note")
        .eq("referrer_workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(30),
      admin
        .from("cf_referral_rewards")
        .select("id, kind, percent, amount_cents, status, expires_at, created_at")
        .eq("workspace_id", workspaceId)
        .in("status", ["pending", "available"])
        .order("created_at", { ascending: false })
        .limit(30),
      // Etapa 51 — recompensas aplicadas em mensalidades (histórico recente).
      admin
        .from("cf_referral_reward_applications")
        .select("id, reward_id, plan_slug, discount_cents, final_amount_cents, status, applied_at")
        .eq("workspace_id", workspaceId)
        .order("applied_at", { ascending: false })
        .limit(10),
      // Etapa 61 — conexões OAuth que precisam de nova autorização do administrador.
      admin
        .from("cf_oauth_tokens")
        .select("id, provider, connection_ref, last_refresh_error, updated_at")
        .eq("workspace_id", workspaceId)
        .eq("needs_reauth", true)
        .order("updated_at", { ascending: false })
        .limit(20),
    ]);

  const items: WorkspaceNotification[] = [];

  for (const raw of (overdueRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const due = String(raw["due_date"] ?? "");
    const lateDays = Math.max(
      0,
      Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due}T12:00:00Z`)) / 86400000),
    );
    items.push({
      key: `overdue:${id}:${due}`,
      category: "overdue",
      title: `Cobrança vencida · ${String(raw["charge_code"] ?? "")}`,
      body: `${String(raw["title"] ?? "Cobrança")} — ${nested(raw, "cf_clients", "name") || "Cliente"} · ${brl(Number(raw["amount_cents"] ?? 0))} · venceu em ${dateBR(due)}${lateDays > 0 ? ` (${lateDays} dia${lateDays > 1 ? "s" : ""} em atraso)` : ""}.`,
      link: "/cobrancas",
      created_at: `${due}T12:00:00.000Z`,
      severity: "bad",
      entity_type: "charge",
      entity_id: id,
    });
  }

  for (const raw of (paymentsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const charge = asRecord(raw["cf_charges"]);
    const clientName = nested(charge, "cf_clients", "name");
    items.push({
      key: `payment:${id}`,
      category: "payments",
      title: `Pagamento confirmado · ${String(charge["charge_code"] ?? "")}`,
      body: `${clientName || "Cliente"} pagou ${brl(Number(raw["amount_cents"] ?? 0))} referente a ${String(charge["title"] ?? "cobrança")}.`,
      link: "/financeiro",
      created_at: String(raw["created_at"] ?? new Date().toISOString()),
      severity: "good",
      entity_type: "charge",
      entity_id: String(raw["charge_id"] ?? ""),
    });
  }

  for (const raw of (clientsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    items.push({
      key: `client:${id}`,
      category: "clients",
      title: "Novo cliente cadastrado",
      body: `${String(raw["name"] ?? "Cliente")} foi adicionado à sua base de clientes.`,
      link: "/clientes",
      created_at: String(raw["created_at"] ?? new Date().toISOString()),
      severity: "info",
      entity_type: "client",
      entity_id: id,
    });
  }

  for (const raw of (portalRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const kind = String(raw["kind"] ?? "");
    const status = String(raw["status"] ?? "");
    items.push({
      key: `portal:${id}:${status}`,
      category: "portal",
      title: `Solicitação do portal · ${PORTAL_KIND_LABEL[kind] ?? "Solicitação"}`,
      body: `${nested(raw, "cf_clients", "name") || "Cliente"} enviou uma solicitação de ${(PORTAL_KIND_LABEL[kind] ?? "atendimento").toLowerCase()}${status === "needs_info" ? " e aguarda informações complementares" : " aguardando análise"}.`,
      link: "/solicitacoes-portal",
      created_at: String(raw["created_at"] ?? new Date().toISOString()),
      severity: "warn",
      entity_type: "portal_request",
      entity_id: id,
    });
  }

  for (const raw of (opsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const category = String(raw["category"] ?? "");
    const isIntegration = category === "integration" || category === "webhook";
    const isAutomation = category === "queue" || category === "schedule";
    if (!isIntegration && !isAutomation && !isAdmin) continue;
    items.push({
      key: `ops:${id}`,
      category: isIntegration ? "integration" : isAutomation ? "automation" : "admin",
      title: isIntegration
        ? "Falha de integração"
        : isAutomation
          ? "Falha de automação"
          : "Alerta operacional",
      body: `${String(raw["message"] ?? "Ocorrência registrada")}${raw["source"] ? ` (${String(raw["source"])})` : ""}.`,
      link: isIntegration ? "/integracoes" : isAutomation ? "/recuperacao" : "/auditoria",
      created_at: String(raw["created_at"] ?? new Date().toISOString()),
      severity: String(raw["severity"]) === "critical" ? "bad" : "warn",
      entity_type: "ops_event",
      entity_id: id,
    });
  }

  const control = asRecord(controlRes.data);
  if (controlRes.data && control["paused"] === true) {
    items.push({
      key: `automation-paused:${String(control["paused_at"] ?? "now")}`,
      category: "automation",
      title: "Automação pausada",
      body: `Os envios automáticos estão pausados${control["reason"] ? `: ${String(control["reason"])}` : "."}`,
      link: "/recuperacao",
      created_at: String(control["paused_at"] ?? new Date().toISOString()),
      severity: "warn",
      entity_type: "automation",
      entity_id: workspaceId,
    });
  }

  // Etapa 49 — notificações do programa de indicação (nova indicação, aprovação, recusa, recompensa).
  for (const raw of (referralsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const lc = String(raw["lifecycle_status"] ?? "");
    const email = String(raw["referred_email"] ?? "");
    const plan = String(raw["referred_plan_slug"] ?? "");
    if (lc === "approved" || lc === "reward_released") {
      items.push({
        key: `referral-approved:${id}`,
        category: "subscription",
        title: "Indicação aprovada",
        body: `A empresa indicada${email ? ` (${email})` : ""}${plan ? ` contratou o plano ${plan}` : ""} e o pagamento foi confirmado.`,
        link: "/comercial",
        created_at: String(raw["approved_at"] ?? raw["created_at"] ?? new Date().toISOString()),
        severity: "good",
        entity_type: "referral",
        entity_id: id,
      });
    } else if (lc === "rejected" || lc === "cancelled" || lc === "refunded") {
      items.push({
        key: `referral-${lc}:${id}`,
        category: "subscription",
        title: lc === "refunded" ? "Indicação estornada" : lc === "cancelled" ? "Indicação cancelada" : "Indicação recusada",
        body: `${email || "A indicação"} não gerou recompensa${raw["review_note"] ? `: ${String(raw["review_note"])}` : "."}`,
        link: "/comercial",
        created_at: String(raw["created_at"] ?? new Date().toISOString()),
        severity: "warn",
        entity_type: "referral",
        entity_id: id,
      });
    } else if (lc === "purchase_pending" || lc === "awaiting_confirmation") {
      items.push({
        key: `referral-pending:${id}`,
        category: "subscription",
        title: "Indicação aguardando contratação",
        body: `${email || "Um convidado"} iniciou o checkout${plan ? ` do plano ${plan}` : ""}. A recompensa será liberada após a confirmação do pagamento.`,
        link: "/comercial",
        created_at: String(raw["created_at"] ?? new Date().toISOString()),
        severity: "info",
        entity_type: "referral",
        entity_id: id,
      });
    } else if (lc === "visitor_identified" || lc === "signup_started") {
      items.push({
        key: `referral-new:${id}`,
        category: "subscription",
        title: "Nova indicação registrada",
        body: `${email || "Uma nova empresa"} acessou seu link de indicação.`,
        link: "/comercial",
        created_at: String(raw["created_at"] ?? new Date().toISOString()),
        severity: "info",
        entity_type: "referral",
        entity_id: id,
      });
    }
  }

  for (const raw of (rewardsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const status = String(raw["status"] ?? "");
    const expiresIn = daysUntil(raw["expires_at"] ? String(raw["expires_at"]) : null);
    const valueLabel =
      Number(raw["amount_cents"] ?? 0) > 0
        ? brl(Number(raw["amount_cents"] ?? 0))
        : `${Number(raw["percent"] ?? 0)}%`;
    if (status === "available") {
      items.push({
        key: `reward-available:${id}`,
        category: "subscription",
        title: "Recompensa liberada",
        body: `Você recebeu uma recompensa de ${valueLabel} por indicação aprovada.`,
        link: "/comercial",
        created_at: String(raw["created_at"] ?? new Date().toISOString()),
        severity: "good",
        entity_type: "referral_reward",
        entity_id: id,
      });
    }
    if (status === "available" && expiresIn !== null && expiresIn <= 7) {
      items.push({
        key: `reward-expiring:${id}:${String(raw["expires_at"] ?? "")}`,
        category: "subscription",
        title: expiresIn < 0 ? "Recompensa vencida" : `Recompensa vence em ${expiresIn} dia${expiresIn === 1 ? "" : "s"}`,
        body: `Sua recompensa de ${valueLabel} por indicação está próxima do vencimento.`,
        link: "/comercial",
        created_at: new Date().toISOString(),
        severity: expiresIn < 0 ? "bad" : "warn",
        entity_type: "referral_reward",
        entity_id: id,
      });
    }
  }

  // Etapa 51 — notificação quando uma recompensa é efetivamente aplicada na mensalidade.
  for (const raw of (rewardAppsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const reversed = String(raw["status"] ?? "") === "reversed";
    const plan = String(raw["plan_slug"] ?? "");
    items.push({
      key: `reward-applied:${id}:${String(raw["status"] ?? "")}`,
      category: "subscription",
      title: reversed ? "Aplicação de recompensa estornada" : "Recompensa aplicada na mensalidade",
      body: reversed
        ? `A aplicação da recompensa${plan ? ` no plano ${plan}` : ""} foi estornada e o saldo foi devolvido.`
        : `Sua recompensa de indicação foi aplicada${plan ? ` no plano ${plan}` : ""}: desconto de ${brl(Number(raw["discount_cents"] ?? 0))} e valor pago de ${brl(Number(raw["final_amount_cents"] ?? 0))}.`,
      link: "/comercial",
      created_at: String(raw["applied_at"] ?? new Date().toISOString()),
      severity: reversed ? "warn" : "good",
      entity_type: "referral_reward",
      entity_id: String(raw["reward_id"] ?? id),
    });
  }

  // Etapa 61 — renovação OAuth: avisa o administrador quando é necessária nova autorização.
  for (const raw of (oauthRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(raw["id"] ?? "");
    const provider = String(raw["provider"] ?? "");
    items.push({
      key: `oauth-reauth:${id}:${String(raw["updated_at"] ?? "")}`,
      category: "integration",
      title: `Reconexão necessária: ${provider}`,
      body: `A autorização OAuth expirou ou foi revogada${raw["last_refresh_error"] ? ` (${String(raw["last_refresh_error"])})` : ""}. Reconecte a integração em Integrações para retomar a sincronização.`,
      link: "/integracoes",
      created_at: String(raw["updated_at"] ?? new Date().toISOString()),
      severity: "warn",
      entity_type: "oauth_token",
      entity_id: id,
    });
  }

  const sub = asRecord(subRes.data);
  if (subRes.data) {
    const status = String(sub["status"] ?? "");
    const dueIn = daysUntil(sub["next_due_at"] ? String(sub["next_due_at"]) : null);
    const trialIn = daysUntil(sub["ends_at"] ? String(sub["ends_at"]) : null);
    if (status === "active" && dueIn !== null && dueIn <= 7) {
      items.push({
        key: `subscription-due:${String(sub["next_due_at"] ?? "")}`,
        category: "subscription",
        title: dueIn < 0 ? "Mensalidade vencida" : `Assinatura vence em ${dueIn} dia${dueIn === 1 ? "" : "s"}`,
        body:
          dueIn < 0
            ? "Regularize a mensalidade para manter todos os recursos do plano ativos."
            : "Renove sua assinatura para evitar a suspensão dos recursos do plano.",
        link: "/assinatura",
        created_at: new Date().toISOString(),
        severity: dueIn < 0 ? "bad" : "warn",
        entity_type: "subscription",
        entity_id: workspaceId,
      });
    }
    if (status === "trial" && trialIn !== null && trialIn <= 3) {
      items.push({
        key: `trial-ending:${String(sub["ends_at"] ?? "")}`,
        category: "admin",
        title: trialIn < 0 ? "Período de teste encerrado" : `Teste gratuito termina em ${trialIn} dia${trialIn === 1 ? "" : "s"}`,
        body: "Escolha um plano para continuar usando todos os recursos sem interrupção.",
        link: "/assinatura",
        created_at: new Date().toISOString(),
        severity: trialIn < 0 ? "bad" : "warn",
        entity_type: "subscription",
        entity_id: workspaceId,
      });
    }
    if (status === "paused" || status === "cancelled") {
      items.push({
        key: `subscription-${status}`,
        category: "admin",
        title: status === "paused" ? "Assinatura pausada" : "Assinatura cancelada",
        body: "Alguns recursos podem estar indisponíveis até a reativação do plano.",
        link: "/assinatura",
        created_at: new Date().toISOString(),
        severity: "warn",
        entity_type: "subscription",
        entity_id: workspaceId,
      });
    }
  }

  items.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  return items.slice(0, 80);
}

export async function handleNotifications(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body, action } = ctx;
  const isAdmin = auth.role === "owner" || auth.role === "admin" || ctx.access.isOwner;

  if (req.method === "GET") {
    const items = await buildNotifications(admin, auth.workspaceId, isAdmin);
    const { data: reads } = await admin
      .from("cf_notification_reads")
      .select("notification_key")
      .eq("workspace_id", auth.workspaceId)
      .eq("user_id", auth.userId);
    const readSet = new Set(
      ((reads ?? []) as Array<Record<string, unknown>>).map((r) =>
        String(r["notification_key"] ?? ""),
      ),
    );
    const withRead = items.map((n) => ({ ...n, read: readSet.has(n.key) }));
    const counts: Record<string, number> = {};
    for (const n of withRead) counts[n.category] = (counts[n.category] ?? 0) + 1;
    return jsonResponse(req, {
      data: {
        items: withRead,
        unread: withRead.filter((n) => !n.read).length,
        counts,
        generated_at: new Date().toISOString(),
      },
      error: null,
    });
  }

  if (req.method === "POST") {
    if (action === "mark-all-read") {
      const items = await buildNotifications(admin, auth.workspaceId, isAdmin);
      const keys = items.map((n) => n.key);
      if (keys.length) {
        const { error } = await admin.from("cf_notification_reads").upsert(
          keys.map((k) => ({
            workspace_id: auth.workspaceId,
            user_id: auth.userId,
            notification_key: k,
          })),
          { onConflict: "workspace_id,user_id,notification_key" },
        );
        if (error) throw new ResponseError("Não foi possível marcar as notificações.", 500);
      }
      return jsonResponse(req, { data: { marked: keys.length }, error: null });
    }
    if (action === "mark-read") {
      const keys = Array.isArray(body["keys"])
        ? (body["keys"] as unknown[])
            .map((k) => String(k).slice(0, 200))
            .filter(Boolean)
            .slice(0, 300)
        : [];
      if (!keys.length) throw new ResponseError("Informe as notificações a marcar como lidas.", 400);
      const { error } = await admin.from("cf_notification_reads").upsert(
        keys.map((k) => ({
          workspace_id: auth.workspaceId,
          user_id: auth.userId,
          notification_key: k,
        })),
        { onConflict: "workspace_id,user_id,notification_key" },
      );
      if (error) throw new ResponseError("Não foi possível marcar as notificações.", 500);
      return jsonResponse(req, { data: { marked: keys.length }, error: null });
    }
  }

  throw new ResponseError("Ação de notificações não encontrada.", 404);
}
