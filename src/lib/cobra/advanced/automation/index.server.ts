import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import type { AdvCtx } from "../context";
import { ensureDefaultStrategies, loadAutomationSnapshot, loadControl } from "./data.server";
import { handleStrategies } from "./strategies.server";
import { handleCampaigns } from "./campaigns.server";
import { handleRecovery } from "./recovery.server";
import { handleMonitor } from "./monitor.server";

export async function handleAutomation(ctx: AdvCtx): Promise<Response> {
  const { req, url, admin, auth } = ctx;
  const section = url.searchParams.get("section") ?? "overview";

  if (section === "strategies") return handleStrategies(ctx);
  if (section === "campaigns") return handleCampaigns(ctx);
  if (section === "recovery") return handleRecovery(ctx);
  if (section === "monitor") return handleMonitor(ctx);

  if (section === "segments") {
    assertCan(ctx.access, "charges", "view");
    const snapshot = await loadAutomationSnapshot(ctx);
    return jsonResponse(req, {
      data: {
        today: snapshot.today,
        summary: snapshot.summary,
        segments: snapshot.segments,
        strategies: snapshot.strategies,
      },
      error: null,
    });
  }

  if (section === "ai") {
    assertCan(ctx.access, "charges", "view");
    const snapshot = await loadAutomationSnapshot(ctx);
    return jsonResponse(req, {
      data: {
        today: snapshot.today,
        summary: snapshot.recoverySummary,
        recommendations: snapshot.recommendations,
        disclaimer:
          "Recomendações consultivas e explicáveis. Nenhuma mensagem é enviada e nenhum valor é negociado automaticamente.",
      },
      error: null,
    });
  }

  if (section === "overview") {
    assertCan(ctx.access, "charges", "view");
    await ensureDefaultStrategies(admin, auth.workspaceId, auth.userId);
    const [snapshot, control] = await Promise.all([
      loadAutomationSnapshot(ctx),
      loadControl(admin, auth.workspaceId),
    ]);
    return jsonResponse(req, {
      data: {
        today: snapshot.today,
        control,
        segment_summary: snapshot.summary,
        recovery_summary: snapshot.recoverySummary,
        strategies: snapshot.strategies,
        top_recommendations: snapshot.recommendations.slice(0, 10),
      },
      error: null,
    });
  }

  return jsonResponse(req, { data: null, error: "Seção de automação não encontrada." }, 404);
}
