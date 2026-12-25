import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, RefreshCw, RotateCcw, Ban, CheckCircle2 } from "lucide-react";
import { campaignsApi, type RewardAdminRow } from "@/services/campaigns";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  available: "Disponível",
  applied: "Aplicada",
  cancelled: "Cancelada",
  reversed: "Estornada",
};

const KIND_LABEL: Record<string, string> = {
  percent_next_invoice: "Desconto na próxima mensalidade",
  fixed_credit: "Crédito promocional",
  tiered_period: "Desconto por período",
  progressive: "Desconto progressivo",
};

function valueLabel(r: RewardAdminRow): string {
  if (r.amount_cents > 0) return formatCurrencyBRL(r.amount_cents);
  if (r.percent > 0) return `${r.percent}%`;
  return "—";
}

/**
 * Etapa 50 — Gestão das recompensas de indicação: acompanha o ciclo de vida
 * (disponível, aplicada na mensalidade, expirada, estornada) e permite manutenção manual.
 */
export function RewardsTab() {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "campaigns", "rewards"],
    queryFn: () => campaignsApi.listRewards(),
    retry: false,
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["admin", "campaigns"] });
  }

  async function runMaintenance() {
    setRunning(true);
    setMessage(null);
    try {
      const res = await campaignsApi.runMaintenance();
      setMessage(
        `Manutenção concluída: ${res.rewards_expired} recompensa(s) expirada(s), ${res.rewards_released} devolvida(s) de checkout abandonado, ${res.campaigns_closed} campanha(s) encerrada(s) e ${res.rewards_notified ?? 0} aviso(s) de vencimento enviado(s).`,
      );
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Não foi possível executar a manutenção.");
    } finally {
      setRunning(false);
    }
  }

  async function updateReward(id: string, status: string, note: string) {
    setBusyId(id);
    setMessage(null);
    try {
      await campaignsApi.updateReward({ id, status, note });
      setMessage("Recompensa atualizada.");
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Não foi possível atualizar a recompensa.");
    } finally {
      setBusyId(null);
    }
  }

  const rewards = q.data?.rewards ?? [];
  const available = rewards.filter((r) => r.status === "available");
  const applied = rewards.filter((r) => r.status === "applied");
  const reversed = rewards.filter((r) => r.status === "reversed" || r.status === "cancelled");

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-3 gap-3">
        <section className="cf-card p-4">
          <p className="text-xs text-muted-foreground">Recompensas disponíveis</p>
          <p className="text-xl font-bold mt-1 font-mono-num">{available.length}</p>
        </section>
        <section className="cf-card p-4">
          <p className="text-xs text-muted-foreground">Aplicadas em mensalidades</p>
          <p className="text-xl font-bold mt-1 font-mono-num">{applied.length}</p>
        </section>
        <section className="cf-card p-4">
          <p className="text-xs text-muted-foreground">Canceladas ou estornadas</p>
          <p className="text-xl font-bold mt-1 font-mono-num">{reversed.length}</p>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runMaintenance}
          disabled={running}
          className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${running ? "animate-spin" : ""}`} />
          Executar manutenção promocional
        </button>
        <button
          type="button"
          onClick={() => void refresh()}
          className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Atualizar
        </button>
        {message ? (
          <span className="text-xs" style={{ color: "var(--ink-2)" }}>
            {message}
          </span>
        ) : null}
      </div>

      {q.isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando recompensas...</p>
      ) : q.isError ? (
        <p className="text-sm text-muted-foreground">
          {q.error instanceof Error ? q.error.message : "Não foi possível carregar as recompensas."}
        </p>
      ) : rewards.length === 0 ? (
        <div className="cf-card p-5 text-sm text-muted-foreground">
          Nenhuma recompensa de indicação registrada até o momento. As recompensas são liberadas
          automaticamente quando o pagamento do indicado é confirmado pelo Mercado Pago.
        </div>
      ) : (
        <div className="cf-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left border-b" style={{ borderColor: "var(--border)" }}>
                <th className="p-3 font-semibold">Empresa</th>
                <th className="p-3 font-semibold">Recompensa</th>
                <th className="p-3 font-semibold">Valor</th>
                <th className="p-3 font-semibold">Status</th>
                <th className="p-3 font-semibold">Validade</th>
                <th className="p-3 font-semibold">Aplicação</th>
                <th className="p-3 font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody>
              {rewards.map((r) => (
                <tr key={r.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                  <td className="p-3">
                    <p className="font-semibold">{r.workspace_name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateBR(r.created_at)}
                    </p>
                  </td>
                  <td className="p-3">
                    <span className="inline-flex items-center gap-1">
                      <Gift className="w-3.5 h-3.5" /> {KIND_LABEL[r.kind] ?? r.kind}
                    </span>
                    {r.note ? <p className="text-[11px] text-muted-foreground mt-0.5">{r.note}</p> : null}
                    {(r.uses_total ?? 1) > 1 || r.period_ends_at ? (
                      <p className="text-[11px] mt-0.5" style={{ color: "var(--info)" }}>
                        Período: {r.uses_remaining ?? 0} de {r.uses_total ?? 1} aplicação(ões) restante(s)
                        {r.period_ends_at ? ` · até ${formatDateBR(r.period_ends_at)}` : ""}
                        {(r.applications_count ?? 0) > 0 ? ` · ${r.applications_count} já aplicada(s)` : ""}
                      </p>
                    ) : null}
                  </td>
                  <td className="p-3 font-mono-num">{valueLabel(r)}</td>
                  <td className="p-3">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor:
                          r.status === "available"
                            ? "color-mix(in srgb, var(--good) 18%, transparent)"
                            : r.status === "applied"
                              ? "color-mix(in srgb, var(--accent) 18%, transparent)"
                              : "color-mix(in srgb, var(--bad) 15%, transparent)",
                      }}
                    >
                      {r.status === "available" ? <CheckCircle2 className="w-3 h-3" /> : null}
                      {STATUS_LABEL[r.status] ?? r.status}
                    </span>
                  </td>
                  <td className="p-3">{r.expires_at ? formatDateBR(r.expires_at) : "Sem prazo"}</td>
                  <td className="p-3">
                    {r.applied_at
                      ? `${formatDateBR(r.applied_at)}${r.applied_plan_slug ? ` · ${r.applied_plan_slug}` : ""}`
                      : r.applied_payment_id
                        ? "Reservada em pagamento pendente"
                        : "—"}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {r.status === "available" ? (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => void updateReward(r.id, "cancelled", "Cancelada manualmente pelo Administrador Geral.")}
                          className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <Ban className="w-3 h-3" /> Cancelar
                        </button>
                      ) : null}
                      {r.status === "cancelled" || r.status === "reversed" ? (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => void updateReward(r.id, "available", "Reativada manualmente pelo Administrador Geral.")}
                          className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <RotateCcw className="w-3 h-3" /> Reativar
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
