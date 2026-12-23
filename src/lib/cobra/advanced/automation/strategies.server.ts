import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import type { AdvCtx } from "../context";
import { ensureDefaultStrategies, loadStrategies } from "./data.server";
import { normalizeStrategy } from "./strategies";
import { SEGMENT_KEYS, type SegmentKey } from "./segments";

export async function handleStrategies(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "charges", "view");
    await ensureDefaultStrategies(admin, ws, auth.userId);
    const strategies = await loadStrategies(admin, ws);
    return jsonResponse(req, { data: { strategies }, error: null });
  }

  if (req.method === "POST" || req.method === "PATCH") {
    assertCan(ctx.access, "charges", "edit");
    const targetId = String(id ?? body.id ?? "").trim();
    const segmentKey = String(body.segment_key ?? "").trim() as SegmentKey;
    if (!targetId && !SEGMENT_KEYS.includes(segmentKey)) {
      throw new ResponseError("Segmento inválido.", 400);
    }
    const normalized = normalizeStrategy(body);
    const payload = {
      workspace_id: ws,
      segment_key: normalized.segment_key,
      name: normalized.name,
      description: normalized.description,
      channels: normalized.channels,
      allowed_days: normalized.allowed_days,
      allowed_start: normalized.allowed_start,
      allowed_end: normalized.allowed_end,
      min_interval_hours: normalized.min_interval_hours,
      max_contacts_per_charge: normalized.max_contacts_per_charge,
      max_contacts_per_week: normalized.max_contacts_per_week,
      template_sequence: normalized.template_sequence,
      requires_human_review: normalized.requires_human_review,
      is_active: normalized.is_active,
      updated_at: new Date().toISOString(),
    };
    if (targetId) {
      const { data, error } = await admin
        .from("cf_collection_strategies")
        .update(payload)
        .eq("id", targetId)
        .eq("workspace_id", ws)
        .select("*")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Estratégia não encontrada.", 404);
      return jsonResponse(req, { data: { strategy: data }, error: null });
    }
    const { data, error } = await admin
      .from("cf_collection_strategies")
      .upsert({ ...payload, created_by: auth.userId }, { onConflict: "workspace_id,segment_key" })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível salvar a estratégia.", 500);
    return jsonResponse(req, { data: { strategy: data }, error: null });
  }

  if (req.method === "DELETE") {
    assertCan(ctx.access, "charges", "edit");
    const targetId = String(id ?? url.searchParams.get("id") ?? "").trim();
    if (!targetId) throw new ResponseError("Estratégia inválida.", 400);
    const { error } = await admin
      .from("cf_collection_strategies")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", targetId)
      .eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível desativar a estratégia.", 500);
    return jsonResponse(req, { data: { disabled: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de estratégia não encontrada." }, 404);
}
