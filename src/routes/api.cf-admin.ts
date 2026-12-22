import { createFileRoute } from "@tanstack/react-router";
async function handle({ request }: { request: Request }) {
  const { handleRequest } = await import("@/lib/cobra/cf-admin.server");
  return handleRequest(request);
}
export const Route = createFileRoute("/api/cf-admin")({
  server: { handlers: { GET: handle, POST: handle, PUT: handle, OPTIONS: handle } },
});
