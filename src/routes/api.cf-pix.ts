import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/cf-pix")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-pix.server");
        return handleRequest(request);
      },
      POST: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-pix.server");
        return handleRequest(request);
      },
      PUT: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-pix.server");
        return handleRequest(request);
      },
      PATCH: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-pix.server");
        return handleRequest(request);
      },
      DELETE: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-pix.server");
        return handleRequest(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleRequest } = await import("@/lib/cobra/cf-pix.server");
        return handleRequest(request);
      },
    },
  },
});
