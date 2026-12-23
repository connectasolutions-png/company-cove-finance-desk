import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { type AdvCtx } from "../context";

function normalizeText(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export async function handleCategories(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");

  // ── Categorias e subcategorias ────────────────────────────────────────────
  if (url.searchParams.get("section") === "categories" && action !== "rules" && action !== "apply-rules" && action !== "history") {
    if (req.method === "GET") {
      const { data } = await admin
        .from("cf_account_categories")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("kind", { ascending: true })
        .order("name", { ascending: true })
        .limit(400);
      return jsonResponse(req, { data: data ?? [], error: null });
    }
    if (req.method === "POST") {
      const name = String(body.name ?? "").trim().slice(0, 80);
      if (name.length < 2) throw new ResponseError("Informe o nome da categoria.", 400);
      const kind = body.kind === "income" ? "income" : "expense";
      const parentId = body.parent_id ? String(body.parent_id) : null;
      if (parentId) {
        const { data: parent } = await admin
          .from("cf_account_categories")
          .select("id, kind")
          .eq("id", parentId)
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (!parent) throw new ResponseError("Categoria principal não encontrada.", 404);
        if (parent.kind !== kind)
          throw new ResponseError("Subcategoria deve ter o mesmo tipo da categoria principal.", 400);
      }
      const { data, error } = await admin
        .from("cf_account_categories")
        .insert({
          workspace_id: auth.workspaceId,
          kind,
          name,
          parent_id: parentId,
          color: String(body.color ?? "").slice(0, 20),
          is_active: body.is_active !== false,
          created_by: auth.userId,
        })
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Erro ao cadastrar categoria.", 500);
      await admin.from("cf_classification_history").insert({
        workspace_id: auth.workspaceId,
        entity: "category",
        entity_id: data.id,
        actor_user_id: auth.userId,
        action: "created",
        changes: { name, kind, parent_id: parentId },
      });
      return jsonResponse(req, { data, error: null }, 201);
    }
    if (req.method === "PATCH" && id) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.name === "string" && body.name.trim().length >= 2)
        patch.name = body.name.trim().slice(0, 80);
      if (typeof body.color === "string") patch.color = body.color.slice(0, 20);
      if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
      const { data, error } = await admin
        .from("cf_account_categories")
        .update(patch)
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId)
        .select("*")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Categoria não encontrada.", 404);
      await admin.from("cf_classification_history").insert({
        workspace_id: auth.workspaceId,
        entity: "category",
        entity_id: id,
        actor_user_id: auth.userId,
        action: "updated",
        changes: patch,
      });
      return jsonResponse(req, { data, error: null });
    }
    if (req.method === "DELETE" && id) {
      const { error } = await admin
        .from("cf_account_categories")
        .delete()
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId);
      if (error) throw new ResponseError("Erro ao excluir categoria.", 500);
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }
  }

  // ── Regras de classificação ───────────────────────────────────────────────
  if (url.searchParams.get("section") === "categories" && action === "rules") {
    if (req.method === "GET") {
      const { data } = await admin
        .from("cf_classification_rules")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("priority", { ascending: true })
        .limit(300);
      return jsonResponse(req, { data: data ?? [], error: null });
    }
    if (req.method === "POST") {
      const matchText = String(body.match_text ?? "").trim().slice(0, 120);
      if (matchText.length < 2) throw new ResponseError("Informe o texto da regra.", 400);
      const { data, error } = await admin
        .from("cf_classification_rules")
        .insert({
          workspace_id: auth.workspaceId,
          kind: body.kind === "income" ? "income" : "expense",
          match_field: ["description", "category", "notes"].includes(String(body.match_field))
            ? String(body.match_field)
            : "description",
          match_text: matchText,
          category_id: body.category_id ? String(body.category_id) : null,
          cost_center_id: body.cost_center_id ? String(body.cost_center_id) : null,
          priority: Math.max(1, Math.min(999, Number(body.priority ?? 100) || 100)),
          is_active: body.is_active !== false,
          created_by: auth.userId,
        })
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Erro ao criar regra.", 500);
      return jsonResponse(req, { data, error: null }, 201);
    }
    if (req.method === "PATCH" && id) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.match_text === "string" && body.match_text.trim().length >= 2)
        patch.match_text = body.match_text.trim().slice(0, 120);
      if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
      if (body.priority !== undefined)
        patch.priority = Math.max(1, Math.min(999, Number(body.priority) || 100));
      if (body.category_id !== undefined)
        patch.category_id = body.category_id ? String(body.category_id) : null;
      if (body.cost_center_id !== undefined)
        patch.cost_center_id = body.cost_center_id ? String(body.cost_center_id) : null;
      const { data, error } = await admin
        .from("cf_classification_rules")
        .update(patch)
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId)
        .select("*")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Regra não encontrada.", 404);
      return jsonResponse(req, { data, error: null });
    }
    if (req.method === "DELETE" && id) {
      const { error } = await admin
        .from("cf_classification_rules")
        .delete()
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId);
      if (error) throw new ResponseError("Erro ao excluir regra.", 500);
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }
  }

  // ── Aplicar regras em lote controlado (nunca retroativo automático) ───────
  if (req.method === "POST" && action === "apply-rules") {
    const dryRun = body.dry_run !== false;
    const [rulesRes, catsRes, txRes] = await Promise.all([
      admin
        .from("cf_classification_rules")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .eq("is_active", true)
        .order("priority", { ascending: true })
        .limit(200),
      admin
        .from("cf_account_categories")
        .select("id, name")
        .eq("workspace_id", auth.workspaceId)
        .limit(400),
      admin
        .from("cf_transactions")
        .select("id, type, category, description, notes, cost_center_id")
        .eq("workspace_id", auth.workspaceId)
        .neq("status", "cancelled")
        .order("occurred_at", { ascending: false })
        .limit(1000),
    ]);
    const catName = new Map<string, string>();
    for (const c of (catsRes.data ?? []) as Array<Record<string, unknown>>)
      catName.set(String(c.id), String(c.name));
    const rules = (rulesRes.data ?? []) as Array<Record<string, unknown>>;
    const changes: Array<{ transaction_id: string; from: string; to: string; cost_center_id: string | null }> = [];
    for (const tx of (txRes.data ?? []) as Array<Record<string, unknown>>) {
      const kind = String(tx.type) === "income" ? "income" : "expense";
      for (const rule of rules) {
        if (String(rule.kind) !== kind) continue;
        const field = String(rule.match_field ?? "description");
        const hay = normalizeText(tx[field] ?? "");
        if (!hay.includes(normalizeText(rule.match_text))) continue;
        const target = rule.category_id ? catName.get(String(rule.category_id)) : undefined;
        if (target && target !== String(tx.category)) {
          changes.push({
            transaction_id: String(tx.id),
            from: String(tx.category),
            to: target,
            cost_center_id: rule.cost_center_id ? String(rule.cost_center_id) : null,
          });
        }
        break;
      }
    }
    if (!dryRun && changes.length > 0) {
      for (const ch of changes.slice(0, 300)) {
        const patch: Record<string, unknown> = {
          category: ch.to,
          updated_at: new Date().toISOString(),
        };
        if (ch.cost_center_id) patch.cost_center_id = ch.cost_center_id;
        await admin
          .from("cf_transactions")
          .update(patch)
          .eq("id", ch.transaction_id)
          .eq("workspace_id", auth.workspaceId);
      }
      await admin.from("cf_classification_history").insert(
        changes.slice(0, 300).map((ch) => ({
          workspace_id: auth.workspaceId,
          entity: "transaction",
          entity_id: ch.transaction_id,
          actor_user_id: auth.userId,
          action: "rule_applied",
          changes: { from: ch.from, to: ch.to },
        })),
      );
    }
    return jsonResponse(req, {
      data: { dry_run: dryRun, matched: changes.length, changes: changes.slice(0, 100) },
      error: null,
    });
  }

  // ── Histórico de alterações de classificação ──────────────────────────────
  if (req.method === "GET" && action === "history") {
    const { data } = await admin
      .from("cf_classification_history")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(120);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de categorias não encontrada." }, 404);
}
