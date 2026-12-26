import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/cf-webhook-integration")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleCorsPreflight } = await import("@/lib/cobra/cors.server");
        return handleCorsPreflight(request) ?? new Response(null, { status: 204 });
      },
      POST: async ({ request }) => {
        const { handleIntegrationWebhook } = await import(
          "@/lib/cobra/advanced/integrations/inbound.server"
        );
        return handleIntegrationWebhook(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleCorsPreflight } = await import("@/lib/cobra/cors.server");
        return handleCorsPreflight(request) ?? new Response(null, { status: 204 });
      },
    },
  },
});
