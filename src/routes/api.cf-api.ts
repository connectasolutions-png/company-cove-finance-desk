import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/cf-api")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-api.server");
        return handleRequest(request);
      },
      POST: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-api.server");
        return handleRequest(request);
      },
      PUT: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-api.server");
        return handleRequest(request);
      },
      PATCH: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-api.server");
        return handleRequest(request);
      },
      DELETE: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-api.server");
        return handleRequest(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-api.server");
        return handleRequest(request);
      },
    },
  },
});
