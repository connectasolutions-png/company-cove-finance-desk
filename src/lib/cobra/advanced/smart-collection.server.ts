/**
 * Etapa 62 — Cobrança inteligente e recuperação automatizada de recebíveis.
 * Evolui o módulo de cobranças existente (cf_charges, cf_negotiations, cf_charge_messages).
 * Configuração da régua/negociação é exclusiva do administrador principal e do proprietário
 * White Label; o cliente final só utiliza as funcionalidades liberadas.
 */
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { addDaysIso, todayIso, type AdvCtx } from "./context";
import { assertManager, assertModuleAccess } from "./white-label.server";
import {
  DEFAULT_COLLECTION_SETTINGS,
  classifyOverdue as classify,
  normalizeCollectionSettings as normalizeSettings,
  validateNegotiationLimits,
  type CollectionIntelSettings,
} from "./white-label-rules";

export { DEFAULT_COLLECTION_SETTINGS, normalizeSettings };
export type { CollectionIntelSettings };

export async function loadCollectionSettings(admin: AdvCtx["admin"], workspaceId: string): Promise<CollectionIntelSettings> {
  const { data } = await admin
    .from("cf_collection_intel_settings")
    .select("settings")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return normalizeSettings(data?.settings);
}

export async function handleSmartCollection(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  const today = todayIso();

  if (req.method === "GET" && action === "settings") {
    const access = await assertManager(admin, auth.userId, auth.workspaceId);
    const settings = await loadCollectionSettings(admin, auth.workspaceId);
    return jsonResponse(req, { data: { settings, access_level: access.level }, error: null });
  }

  if (req.method === "POST" && action === "settings") {
    const access = await assertManager(admin, auth.userId, auth.workspaceId);
    const settings = normalizeSettings(body["settings"] ?? body);
    const { error } = await admin.from("cf_collection_intel_settings").upsert(
      {
        workspace_id: auth.workspaceId,
        partner_id: access.partnerId,
        settings,
        updated_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id" },
    );
    if (error) throw new ResponseError("Não foi possível salvar as configurações de cobrança.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: auth.userId,
      action: "collection_intel.settings.update",
      details: { workspace_id: auth.workspaceId, access_level: access.level },
    });
    return jsonResponse(req, { data: { saved: true, settings }, error: null });
  }

  assertCan(ctx.access, "charges", req.method === "GET" ? "view" : "edit");
  await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "smart_collection" });
  const settings = await loadCollectionSettings(admin, auth.workspaceId);

  if (req.method === "GET" && action === "intelligence") {
    const { data: charges } = await admin
      .from("cf_charges")
      .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, client_id, cf_clients(name)")
      .eq("workspace_id", auth.workspaceId)
      .in("status", ["pending", "overdue"])
      .order("due_date", { ascending: true })
      .limit(500);
    const rows = (charges ?? []) as Array<Record<string, unknown>>;
    const items = rows.map((c) => {
      const due = String(c["due_date"] ?? "").slice(0, 10);
      const daysOverdue = Math.max(0, Math.round((new Date(`${today}T12:00:00Z`).getTime() - new Date(`${due}T12:00:00Z`).getTime()) / 86400000));
      const open = Math.max(0, Number(c["amount_cents"] ?? 0) - Number(c["paid_amount_cents"] ?? 0));
      const cls = classify(daysOverdue, settings);
      const client = (c["cf_clients"] as { name?: string } | null)?.name ?? "Cliente";
      return {
        charge_id: String(c["id"]),
        charge_code: String(c["charge_code"] ?? ""),
        title: String(c["title"] ?? ""),
        client_id: c["client_id"] ? String(c["client_id"]) : null,
        client_name: client,
        due_date: due,
        days_overdue: daysOverdue,
        open_cents: open,
        classification: cls.level,
        classification_label: cls.label,
        priority_score: cls.priority * 1000 + Math.min(999, Math.round(open / 100)),
      };
    });
    items.sort((a, b) => b.priority_score - a.priority_score);
    const byClass: Record<string, { count: number; cents: number }> = {};
    for (const it of items) {
      const cur = byClass[it.classification] ?? { count: 0, cents: 0 };
      cur.count += 1;
      cur.cents += it.open_cents;
      byClass[it.classification] = cur;
    }
    const { data: events } = await admin
      .from("cf_collection_intel_events")
      .select("id, charge_id, client_id, negotiation_id, event_type, channel, outcome, amount_cents, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(100);
    return jsonResponse(req, {
      data: {
        today,
        settings,
        items: items.slice(0, 200),
        summary: { total_open_cents: items.reduce((s, i) => s + i.open_cents, 0), by_classification: byClass },
        events: events ?? [],
      },
      error: null,
    });
  }

  if (req.method === "GET" && action === "reports") {
    const { data: charges } = await admin
      .from("cf_charges")
      .select("id, amount_cents, paid_amount_cents, due_date, paid_at, status")
      .eq("workspace_id", auth.workspaceId)
      .limit(5000);
    const rows = (charges ?? []) as Array<Record<string, unknown>>;
    const overdue = rows.filter((c) => (c["status"] === "overdue" || c["status"] === "pending") && String(c["due_date"] ?? "") < today);
    const totalOverdue = overdue.reduce((s, c) => s + Math.max(0, Number(c["amount_cents"] ?? 0) - Number(c["paid_amount_cents"] ?? 0)), 0);
    const recovered = rows.filter((c) => c["status"] === "paid" && c["paid_at"] && String(c["paid_at"]).slice(0, 10) > String(c["due_date"] ?? "").slice(0, 10));
    const recoveredCents = recovered.reduce((s, c) => s + Number(c["amount_cents"] ?? 0), 0);
    const { data: negs } = await admin
      .from("cf_negotiations")
      .select("id, status, negotiated_total_cents, created_at")
      .eq("workspace_id", auth.workspaceId)
      .limit(1000);
    const negRows = (negs ?? []) as Array<Record<string, unknown>>;
    const agreements = negRows.length;
    const fulfilled = negRows.filter((n) => ["completed", "paid", "fulfilled"].includes(String(n["status"] ?? ""))).length;
    const { data: events } = await admin
      .from("cf_collection_intel_events")
      .select("event_type, channel, amount_cents")
      .eq("workspace_id", auth.workspaceId)
      .limit(5000);
    const evRows = (events ?? []) as Array<Record<string, unknown>>;
    const byChannel: Record<string, { attempts: number; recovered_cents: number }> = {};
    for (const e of evRows) {
      const ch = String(e["channel"] || "outro");
      const cur = byChannel[ch] ?? { attempts: 0, recovered_cents: 0 };
      if (e["event_type"] === "attempt") cur.attempts += 1;
      if (e["event_type"] === "payment") cur.recovered_cents += Number(e["amount_cents"] ?? 0);
      byChannel[ch] = cur;
    }
    const recoveryRate = totalOverdue + recoveredCents > 0 ? Math.round((recoveredCents / (totalOverdue + recoveredCents)) * 1000) / 10 : 0;
    return jsonResponse(req, {
      data: {
        total_overdue_cents: totalOverdue,
        total_recovered_cents: recoveredCents,
        recovery_rate_pct: recoveryRate,
        overdue_clients: new Set(overdue.map((c) => String(c["id"]))).size,
        agreements_total: agreements,
        agreements_fulfilled: fulfilled,
        by_channel: byChannel,
        recovery_cost_cents: 0,
        note: "Custo de recuperação considera apenas custos registrados de comunicação; sem registro, permanece zero.",
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "event") {
    const eventType = String(body["event_type"] ?? "attempt");
    const allowed = ["attempt", "delivery", "response", "agreement", "agreement_fulfilled", "agreement_broken", "payment", "cancellation", "discount_applied"];
    if (!allowed.includes(eventType)) throw new ResponseError("Tipo de evento inválido.", 400);
    const { error } = await admin.from("cf_collection_intel_events").insert({
      workspace_id: auth.workspaceId,
      charge_id: body["charge_id"] ? String(body["charge_id"]) : null,
      client_id: body["client_id"] ? String(body["client_id"]) : null,
      negotiation_id: body["negotiation_id"] ? String(body["negotiation_id"]) : null,
      event_type: eventType,
      channel: String(body["channel"] ?? ""),
      outcome: String(body["outcome"] ?? ""),
      amount_cents: Math.max(0, Math.round(Number(body["amount_cents"] ?? 0))),
      metadata: (body["metadata"] as Record<string, unknown>) ?? {},
      actor_user_id: auth.userId,
    });
    if (error) throw new ResponseError("Não foi possível registrar o evento de cobrança.", 500);
    return jsonResponse(req, { data: { saved: true }, error: null }, 201);
  }

  if (req.method === "POST" && action === "validate-negotiation") {
    const discountPct = Number(body["discount_pct"] ?? 0);
    const installments = Math.round(Number(body["installments"] ?? 1));
    const openCents = Math.max(0, Math.round(Number(body["open_cents"] ?? 0)));
    const result = validateNegotiationLimits({ openCents, discountPct, installments, settings });
    return jsonResponse(req, { data: result, error: null });
  }

  if (req.method === "GET" && action === "dunning-plan") {
    const chargeId = String(url.searchParams.get("charge_id") ?? "").trim();
    if (!chargeId) throw new ResponseError("Informe a cobrança.", 400);
    const { data: charge } = await admin
      .from("cf_charges")
      .select("id, due_date, status, amount_cents, paid_amount_cents")
      .eq("id", chargeId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);
    const due = String(charge.due_date).slice(0, 10);
    const plan: Array<{ day_offset: number; date: string; kind: string; channel: string }> = [];
    for (const d of settings.dunning.before_due_days) {
      plan.push({ day_offset: -d, date: addDaysIso(due, -d), kind: "before_due", channel: settings.channels.whatsapp ? "whatsapp" : "email" });
    }
    if (settings.dunning.on_due) plan.push({ day_offset: 0, date: due, kind: "on_due", channel: settings.channels.whatsapp ? "whatsapp" : "email" });
    for (const d of settings.dunning.after_due_days) {
      if (d > settings.dunning.last_attempt_day) continue;
      plan.push({ day_offset: d, date: addDaysIso(due, d), kind: "after_due", channel: settings.channels.whatsapp ? "whatsapp" : "email" });
    }
    plan.push({ day_offset: settings.dunning.negotiation_day, date: addDaysIso(due, settings.dunning.negotiation_day), kind: "negotiation", channel: "manual" });
    plan.sort((a, b) => a.day_offset - b.day_offset);
    return jsonResponse(req, { data: { charge_id: chargeId, due_date: due, plan, settings }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de cobrança inteligente não encontrada." }, 404);
}
