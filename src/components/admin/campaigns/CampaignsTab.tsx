import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Pause, Play, Plus, Square, Trash2, Pencil } from "lucide-react";
import { campaignsApi, type CampaignRecord, type CampaignsOverview } from "@/services/campaigns";
import { formatDateBR } from "@/utils/validators";
import { CampaignForm } from "./CampaignForm";

const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  scheduled: "Programada",
  active: "Ativa",
  paused: "Pausada",
  ended: "Encerrada",
};

const STATUS_TONE: Record<string, string> = {
  draft: "var(--ink-3)",
  scheduled: "var(--info)",
  active: "var(--good)",
  paused: "var(--warn)",
  ended: "var(--ink-3)",
};

function effectiveStatus(c: CampaignRecord): string {
  if (c.status === "draft" || c.status === "paused" || c.status === "ended") return c.status;
  const now = Date.now();
  if (c.ends_at && new Date(c.ends_at).getTime() < now) return "ended";
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return "scheduled";
  return "active";
}

export function CampaignsTab({ data }: { data: CampaignsOverview }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CampaignRecord | null | "new">(null);
  const [message, setMessage] = useState<string | null>(null);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "campaigns"] });

  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) => campaignsApi.saveCampaign(payload),
    onSuccess: async () => {
      setMessage("Campanha salva com sucesso.");
      setEditing(null);
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const setStatus = useMutation({
    mutationFn: (input: { id: string; status: string }) => campaignsApi.setStatus(input.id, input.status),
    onSuccess: async () => {
      setMessage("Status da campanha atualizado.");
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => campaignsApi.removeCampaign(id),
    onSuccess: async () => {
      setMessage("Campanha excluída.");
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const campaigns = data.campaigns;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Megaphone className="w-4 h-4" /> Campanhas promocionais
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Campanhas globais com descontos individuais por plano. Apenas o Administrador Geral pode criar, editar, ativar, pausar ou encerrar.
          </p>
        </div>
        <button type="button" onClick={() => setEditing("new")} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nova campanha
        </button>
      </div>

      {message ? (
        <p role="status" className="text-xs px-3 py-2 rounded-lg" style={{ backgroundColor: "var(--card-2)" }}>{message}</p>
      ) : null}

      {editing !== null ? (
        <CampaignForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? null : editing}
          planRules={editing === "new" ? [] : data.campaign_plans.filter((p) => p.campaign_id === editing.id)}
          officialPlans={data.official_plans}
          saving={save.isPending}
          onCancel={() => setEditing(null)}
          onSubmit={(payload) => save.mutate(payload)}
        />
      ) : null}

      {campaigns.length === 0 ? (
        <div className="cf-card p-8 text-center text-sm text-muted-foreground">
          Nenhuma campanha cadastrada. Crie a primeira campanha promocional para exibir banners e descontos na página institucional e nos planos.
        </div>
      ) : (
        <div className="grid gap-3">
          {campaigns.map((c) => {
            const st = effectiveStatus(c);
            const rules = data.campaign_plans.filter((p) => p.campaign_id === c.id && p.participates);
            return (
              <article key={c.id} className="cf-card p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display font-bold">{c.name}</h3>
                      <span
                        className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: "var(--card-2)", color: STATUS_TONE[st] ?? "var(--ink-2)" }}
                      >
                        {STATUS_LABEL[st] ?? st}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ backgroundColor: `${c.accent_color}22`, color: c.accent_color }}>
                        {c.accent_color}
                      </span>
                    </div>
                    {c.banner_title ? <p className="text-sm mt-1">{c.banner_title}</p> : null}
                    {c.promo_text ? <p className="text-xs text-muted-foreground">{c.promo_text}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {st !== "active" ? (
                      <button type="button" onClick={() => setStatus.mutate({ id: c.id, status: "active" })} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1">
                        <Play className="w-3.5 h-3.5" /> Ativar
                      </button>
                    ) : null}
                    {st === "active" ? (
                      <button type="button" onClick={() => setStatus.mutate({ id: c.id, status: "paused" })} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1">
                        <Pause className="w-3.5 h-3.5" /> Pausar
                      </button>
                    ) : null}
                    {st !== "ended" ? (
                      <button type="button" onClick={() => setStatus.mutate({ id: c.id, status: "ended" })} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1">
                        <Square className="w-3.5 h-3.5" /> Encerrar
                      </button>
                    ) : null}
                    <button type="button" onClick={() => setEditing(c)} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1">
                      <Pencil className="w-3.5 h-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== "undefined" && window.confirm(`Excluir a campanha "${c.name}"?`)) remove.mutate(c.id);
                      }}
                      className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                      style={{ color: "var(--bad)" }}
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  </div>
                </div>
                <div className="grid gap-1 text-xs sm:grid-cols-2 lg:grid-cols-4" style={{ color: "var(--ink-2)" }}>
                  <span>Início: {c.starts_at ? formatDateBR(c.starts_at) : "imediato"}</span>
                  <span>Encerramento: {c.ends_at ? formatDateBR(c.ends_at) : "sem data"}</span>
                  <span>Usos: {c.used_count}{c.max_uses > 0 ? ` / ${c.max_uses}` : " (ilimitado)"}</span>
                  <span>Exibição: {[c.show_home ? "inicial" : "", c.show_plans ? "planos" : "", c.show_plan_cards ? "cartões" : ""].filter(Boolean).join(", ") || "nenhuma"}</span>
                </div>
                {rules.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {rules.map((r) => (
                      <span key={r.plan_slug} className="text-[11px] px-2 py-0.5 rounded-lg border" style={{ borderColor: "var(--line)" }}>
                        {r.plan_slug}: {r.discount_type === "percent" ? `${r.discount_value}% OFF` : `R$ ${(r.discount_value / 100).toFixed(2)} OFF`}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>Nenhum plano participante configurado.</p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
