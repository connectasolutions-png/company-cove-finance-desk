import { createFileRoute } from "@tanstack/react-router";
async function handle({ request }: { request: Request }) {
  const { handlePartner } = await import("@/lib/cobra/advanced/partner.server");
  return handlePartner(request);
}
export const Route = createFileRoute("/api/cf-partner")({
  server: { handlers: { GET: handle, POST: handle, PUT: handle, DELETE: handle, OPTIONS: handle } },
});
