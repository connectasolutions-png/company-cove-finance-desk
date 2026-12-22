import { createUserClient, requireAuthenticatedUser, ResponseError } from "./supabase.server";
import type { SupabaseClient } from "@supabase/supabase-js";
export async function assertGlobalRole(client: SupabaseClient, userId: string) {
  const { data, error } = await client.rpc("has_role", { _user_id: userId, _role: "global_admin" });
  if (error || data !== true)
    throw new ResponseError("Acesso exclusivo do administrador global.", 403);
}
export async function requireGlobalAdmin(req: Request) {
  const identity = await requireAuthenticatedUser(req);
  const client = createUserClient(req);
  await assertGlobalRole(client, identity.userId);
  return { ...identity, client };
}
