import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/cf-webhook-psp")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePspWebhook } = await import("@/lib/cobra/psp/webhook.server");
        return handlePspWebhook(request);
      },
      POST: async ({ request }) => {
        const { handlePspWebhook } = await import("@/lib/cobra/psp/webhook.server");
        return handlePspWebhook(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleCorsPreflight } = await import("@/lib/cobra/cors.server");
        return handleCorsPreflight(request) ?? new Response(null, { status: 204 });
      },
    },
  },
});
