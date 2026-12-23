import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

async function handle({ request }: { request: Request }) {
  const unauthorized = await authenticateCronRequest(request);
  if (unauthorized) return unauthorized;
  const { createAdminClient } = await import("@/lib/cobra/supabase.server");
  const { processDueScheduledMessages } = await import("@/lib/cobra/collection.server");
  const admin = await createAdminClient();
  const { data: workspaces } = await admin
    .from("cf_workspaces")
    .select("id")
    .eq("auto_send_enabled", true)
    .limit(200);
  const origin = new URL(request.url).origin;
  const results: Array<Record<string, unknown>> = [];
  for (const ws of workspaces ?? []) {
    const res = await processDueScheduledMessages({
      admin,
      workspaceId: String(ws.id),
      origin,
      force: true,
    }).catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
    results.push({ workspace_id: ws.id, ...res });
  }
  return new Response(JSON.stringify({ data: { processed_workspaces: results.length, results }, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/public/cf-cron-collection")({
  server: { handlers: { GET: handle, POST: handle } },
});
