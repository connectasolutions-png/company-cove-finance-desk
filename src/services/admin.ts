import { supabaseAuthClient } from "./supabaseClient";
export async function adminRequest<T>(
  action: string,
  options: { method?: string; body?: unknown; workspaceId?: string; page?: number } = {},
): Promise<T> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const query = new URLSearchParams({ action });
  if (options.workspaceId) query.set("workspace_id", options.workspaceId);
  if (options.page) query.set("page", String(options.page));
  const response = await fetch(`/api/cf-admin?${query}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
      "Content-Type": "application/json",
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const payload = await response.json();
  if (!response.ok || payload.error)
    throw new Error(payload.error ?? "Não foi possível concluir a operação.");
  return payload.data;
}
export interface EvolutionAdminConfig {
  base_url: string;
  selected_instance: string;
  has_api_key: boolean;
  has_auth_token: boolean;
  api_version: string;
  connection_status: string;
  last_checked_at: string | null;
  last_error: string | null;
  webhook_url: string;
  revision: number;
}
export interface AdminRow {
  id: string;
  [key: string]: unknown;
}
export interface AdminList {
  items: AdminRow[];
  total: number;
  page: number;
}
