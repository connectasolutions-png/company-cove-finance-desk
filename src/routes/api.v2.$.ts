import { createFileRoute } from "@tanstack/react-router";
async function handle({ request }: { request: Request }) {
  const { handleV2Request } = await import("@/lib/cobra/advanced/public-api-v2.server");
  return handleV2Request(request);
}
export const Route = createFileRoute("/api/v2/$")({
  server: {
    handlers: {
      GET: handle,
      POST: handle,
      PUT: handle,
      PATCH: handle,
      DELETE: handle,
      OPTIONS: handle,
    },
  },
});
