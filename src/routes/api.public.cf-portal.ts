import { createFileRoute } from "@tanstack/react-router";
async function handle({ request }: { request: Request }) {
  const { handleRequest } = await import("@/lib/cobra/cf-portal.server");
  return handleRequest(request);
}
export const Route = createFileRoute("/api/public/cf-portal")({
  server: { handlers: { GET: handle, POST: handle, OPTIONS: handle } },
});
