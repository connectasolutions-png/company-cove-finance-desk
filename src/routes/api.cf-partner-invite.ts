import { createFileRoute } from "@tanstack/react-router";
async function handle({ request }: { request: Request }) {
  const { handlePartnerInviteAccept } = await import("@/lib/cobra/advanced/partner-invite.server");
  return handlePartnerInviteAccept(request);
}
export const Route = createFileRoute("/api/cf-partner-invite")({
  server: { handlers: { POST: handle, OPTIONS: handle } },
});
