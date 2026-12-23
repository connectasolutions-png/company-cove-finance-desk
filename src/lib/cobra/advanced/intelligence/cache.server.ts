import type { AdvCtx } from "../context";

/**
 * Etapa 38 — cache de indicadores e análises determinísticas por empresa.
 * Sempre filtrado pelo workspace do token; nunca compartilha dados entre empresas.
 */
export async function readIntelCache<T>(ctx: AdvCtx, key: string): Promise<T | null> {
  const { data } = await ctx.admin
    .from("cf_intel_cache")
    .select("payload, expires_at")
    .eq("workspace_id", ctx.auth.workspaceId)
    .eq("cache_key", key)
    .maybeSingle();
  if (!data) return null;
  const expires = new Date(String(data.expires_at ?? "")).getTime();
  if (!Number.isFinite(expires) || expires <= Date.now()) return null;
  return (data.payload ?? null) as T | null;
}

export async function writeIntelCache(
  ctx: AdvCtx,
  key: string,
  payload: unknown,
  ttlMinutes: number,
): Promise<void> {
  if (ttlMinutes <= 0) return;
  const expires = new Date(Date.now() + ttlMinutes * 60000).toISOString();
  await ctx.admin.from("cf_intel_cache").upsert(
    {
      workspace_id: ctx.auth.workspaceId,
      cache_key: key,
      payload: payload as Record<string, unknown>,
      expires_at: expires,
    },
    { onConflict: "workspace_id,cache_key" },
  );
}

export async function clearIntelCache(ctx: AdvCtx): Promise<void> {
  await ctx.admin.from("cf_intel_cache").delete().eq("workspace_id", ctx.auth.workspaceId);
}
