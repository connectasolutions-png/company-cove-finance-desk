import { createFileRoute } from "@tanstack/react-router";
async function handle({ request }: { request: Request }) {
  const { handleRequest } = await import("@/lib/cobra/cf-subscription.server");
  return handleRequest(request);
}
export const Route = createFileRoute("/api/cf-subscription")({
  server: { handlers: { GET: handle, POST: handle, OPTIONS: handle } },
});
