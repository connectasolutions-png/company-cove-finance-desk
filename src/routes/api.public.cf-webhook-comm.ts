import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/cf-webhook-comm")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleCommWebhook } = await import("@/lib/cobra/comm/webhook.server");
        return handleCommWebhook(request);
      },
      POST: async ({ request }) => {
        const { handleCommWebhook } = await import("@/lib/cobra/comm/webhook.server");
        return handleCommWebhook(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleCorsPreflight } = await import("@/lib/cobra/cors.server");
        return handleCorsPreflight(request) ?? new Response(null, { status: 204 });
      },
    },
  },
});
