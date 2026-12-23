import { createFileRoute } from "@tanstack/react-router";
async function handle({ request }: { request: Request }) {
  const { handleRequest } = await import("@/lib/cobra/public-plan-checkout.server");
  return handleRequest(request);
}
export const Route = createFileRoute("/api/public/cf-plan-checkout")({
  server: { handlers: { GET: handle, POST: handle, OPTIONS: handle } },
});
