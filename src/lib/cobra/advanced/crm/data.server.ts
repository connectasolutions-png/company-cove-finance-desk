import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso, type AdvCtx } from "../context";
import {
  buildRecommendations,
  buildRelationship,
  buildRetention,
  LIFECYCLE_STAGES,
  type ClientRelationship,
  type CrmClientRow,
  type CrmContactRow,
  type CrmContractRow,
  type CrmDataset,
  type CrmChargeRow,
  type CrmSupportRow,
} from "./indicators";

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}
function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export async function loadCrmDataset(ctx: AdvCtx): Promise<CrmDataset> {
  const ws = ctx.auth.workspaceId;
  const [clientsRes, chargesRes, contractsRes, contactsRes, supportRes] = await Promise.all([
    ctx.admin
      .from("cf_clients")
      .select(
        "id, name, company_name, email, phone_sanitized, status, tags, lifecycle_stage, owner_user_id, internal_notes, last_contact_at, churn_reason, churned_at, relationship_started_at, total_billed_cents, total_paid_cents, created_at",
      )
      .eq("workspace_id", ws)
      .order("name", { ascending: true })
      .limit(2000),
    ctx.admin
      .from("cf_charges")
      .select("id, client_id, amount_cents, paid_amount_cents, due_date, status, paid_at, contract_id")
      .eq("workspace_id", ws)
      .limit(4000),
    ctx.admin
      .from("cf_contracts")
      .select(
        "id, client_id, name, amount_cents, periodicity, status, start_date, end_date, next_billing_date, renewal_mode, renewal_notice_days, cancelled_at, cancel_reason, signature_status",
      )
      .eq("workspace_id", ws)
      .limit(1500),
    ctx.admin
      .from("cf_client_contacts")
      .select("id, client_id, kind, title, description, occurred_at, follow_up_at, owner_user_id, created_at")
      .eq("workspace_id", ws)
      .order("occurred_at", { ascending: false })
      .limit(3000),
    ctx.admin
      .from("cf_support_requests")
      .select("id, client_id, protocol, subject, status, priority, created_at, resolved_at")
      .eq("workspace_id", ws)
      .limit(1500),
  ]);

  const clients: CrmClientRow[] = ((clientsRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    name: str(c.name),
    company_name: str(c.company_name),
    email: str(c.email),
    phone_sanitized: str(c.phone_sanitized),
    status: str(c.status || "active"),
    tags: Array.isArray(c.tags) ? (c.tags as unknown[]).map((t) => String(t)) : [],
    lifecycle_stage: str(c.lifecycle_stage || "ativo"),
    owner_user_id: c.owner_user_id ? str(c.owner_user_id) : null,
    internal_notes: str(c.internal_notes),
    last_contact_at: c.last_contact_at ? str(c.last_contact_at) : null,
    churn_reason: str(c.churn_reason),
    churned_at: c.churned_at ? str(c.churned_at) : null,
    relationship_started_at: c.relationship_started_at ? str(c.relationship_started_at).slice(0, 10) : null,
    total_billed_cents: num(c.total_billed_cents),
    total_paid_cents: num(c.total_paid_cents),
    created_at: str(c.created_at),
  }));

  const charges: CrmChargeRow[] = ((chargesRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    client_id: str(c.client_id),
    amount_cents: num(c.amount_cents),
    paid_amount_cents: num(c.paid_amount_cents),
    due_date: str(c.due_date).slice(0, 10),
    status: str(c.status),
    paid_at: c.paid_at ? str(c.paid_at) : null,
    contract_id: c.contract_id ? str(c.contract_id) : null,
  }));

  const contracts: CrmContractRow[] = ((contractsRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    client_id: str(c.client_id),
    name: str(c.name),
    amount_cents: num(c.amount_cents),
    periodicity: str(c.periodicity || "monthly"),
    status: str(c.status),
    start_date: str(c.start_date).slice(0, 10),
    end_date: c.end_date ? str(c.end_date).slice(0, 10) : null,
    next_billing_date: c.next_billing_date ? str(c.next_billing_date).slice(0, 10) : null,
    renewal_mode: str(c.renewal_mode || "manual"),
    renewal_notice_days: num(c.renewal_notice_days) || 30,
    cancelled_at: c.cancelled_at ? str(c.cancelled_at) : null,
    cancel_reason: str(c.cancel_reason),
    signature_status: str(c.signature_status || "not_requested"),
  }));

  const contacts: CrmContactRow[] = ((contactsRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    client_id: str(c.client_id),
    kind: str(c.kind || "contato"),
    title: str(c.title),
    description: str(c.description),
    occurred_at: str(c.occurred_at),
    follow_up_at: c.follow_up_at ? str(c.follow_up_at) : null,
    owner_user_id: c.owner_user_id ? str(c.owner_user_id) : null,
    created_at: str(c.created_at),
  }));

  const support: CrmSupportRow[] = ((supportRes.data ?? []) as Array<Record<string, unknown>>).map((s) => ({
    id: str(s.id),
    client_id: s.client_id ? str(s.client_id) : null,
    protocol: str(s.protocol),
    subject: str(s.subject),
    status: str(s.status),
    priority: str(s.priority || "normal"),
    created_at: str(s.created_at),
    resolved_at: s.resolved_at ? str(s.resolved_at) : null,
  }));

  return { today: todayIso(), clients, charges, contracts, contacts, support };
}

export async function loadJourneyStages(admin: SupabaseClient, workspaceId: string) {
  const { data } = await admin
    .from("cf_journey_stages")
    .select("stage_key, label, color, sort_order, is_active")
    .eq("workspace_id", workspaceId)
    .order("sort_order", { ascending: true });
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const byKey = new Map(rows.map((r) => [String(r.stage_key), r]));
  return LIFECYCLE_STAGES.map((s, idx) => {
    const row = byKey.get(s.key);
    return {
      stage_key: s.key,
      label: row ? String(row.label) : s.label,
      color: row ? String(row.color) : s.color,
      sort_order: row ? num(row.sort_order) : idx,
      is_active: row ? row.is_active !== false : true,
    };
  });
}

export async function ensureJourneyStages(admin: SupabaseClient, workspaceId: string) {
  const { count } = await admin
    .from("cf_journey_stages")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if ((count ?? 0) > 0) return;
  await admin.from("cf_journey_stages").insert(
    LIFECYCLE_STAGES.map((s, idx) => ({
      workspace_id: workspaceId,
      stage_key: s.key,
      label: s.label,
      color: s.color,
      sort_order: idx,
      is_active: true,
    })),
  );
}

export interface CrmOverviewPayload {
  today: string;
  stages: Array<{ stage_key: string; label: string; color: string; sort_order: number; is_active: boolean }>;
  retention: ReturnType<typeof buildRetention>;
  relationships: ClientRelationship[];
  recommendations: ReturnType<typeof buildRecommendations>;
  clients: Array<{
    id: string;
    name: string;
    company_name: string;
    email: string;
    phone_sanitized: string;
    lifecycle_stage: string;
    owner_user_id: string | null;
    tags: string[];
    internal_notes: string;
    churn_reason: string;
    relationship_started_at: string | null;
  }>;
  tags: Array<{ id: string; name: string; color: string }>;
  owners: Array<{ id: string; name: string; email: string }>;
  disclaimer: string;
}

export async function buildCrmOverview(ctx: AdvCtx): Promise<CrmOverviewPayload> {
  const ws = ctx.auth.workspaceId;
  await ensureJourneyStages(ctx.admin, ws);
  const [data, stages, tagsRes, membersRes] = await Promise.all([
    loadCrmDataset(ctx),
    loadJourneyStages(ctx.admin, ws),
    ctx.admin.from("cf_crm_tags").select("id, name, color").eq("workspace_id", ws).order("name"),
    ctx.admin
      .from("cf_workspace_members")
      .select("user_id, display_name, role")
      .eq("workspace_id", ws)
      .limit(200),
  ]);
  const relationships = data.clients.map((c) => buildRelationship(c, data));
  const retention = buildRetention(data, relationships);
  const recommendations = buildRecommendations(data, relationships);
  const owners = ((membersRes.data ?? []) as Array<Record<string, unknown>>).map((m) => ({
    id: str(m.user_id),
    name: str(m.display_name) || "Membro da equipe",
    email: str(m.role),
  }));
  return {
    today: data.today,
    stages,
    retention,
    relationships,
    recommendations,
    clients: data.clients.map((c) => ({
      id: c.id,
      name: c.name,
      company_name: c.company_name,
      email: c.email,
      phone_sanitized: c.phone_sanitized,
      lifecycle_stage: c.lifecycle_stage,
      owner_user_id: c.owner_user_id,
      tags: c.tags,
      internal_notes: c.internal_notes,
      churn_reason: c.churn_reason,
      relationship_started_at: c.relationship_started_at,
    })),
    tags: ((tagsRes.data ?? []) as Array<Record<string, unknown>>).map((t) => ({
      id: str(t.id),
      name: str(t.name),
      color: str(t.color || "#6366f1"),
    })),
    owners,
    disclaimer:
      "Indicadores e recomendações são consultivos e explicáveis. Nenhuma decisão sobre clientes é tomada automaticamente.",
  };
}
