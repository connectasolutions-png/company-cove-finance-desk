import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Gift, Plus, Save, Trash2 } from "lucide-react";
import { campaignsApi, type CampaignsOverview, type PromoNoticeRecord } from "@/services/campaigns";
import { REWARD_MODEL_LABEL } from "@/lib/cobra/advanced/campaign-rules";

const PRIORITY_OPTIONS = [
  { key: "campaign", label: "Campanha promocional" },
  { key: "referral_new_customer", label: "Desconto de indicação (novo cliente)" },
  { key: "referral_reward", label: "Recompensa de quem indicou" },
  { key: "manual_coupon", label: "Cupom promocional manual" },
];

const PAGE_OPTIONS = [
  { key: "home", label: "Página inicial" },
  { key: "plans", label: "Página de planos" },
  { key: "dashboard", label: "Dashboard do cliente" },
  { key: "referral", label: "Indique e Ganhe" },
];

function emptyNotice(): PromoNoticeRecord {
  return {
    id: "",
    title: "",
    body: "",
    image_url: "",
    accent_color: "#2563eb",
    button_label: "",
    button_url: "",
    audience: "public",
    pages: ["home"],
    campaign_id: null,
    referral_program: false,
    is_active: true,
    starts_at: null,
    ends_at: null,
  };
}

export function ReferralProgramTab({ data }: { data: CampaignsOverview }) {
  const qc = useQueryClient();
  const s = data.settings;
  const [form, setForm] = useState({
    enabled: s.enabled,
    client_area_enabled: s.client_area_enabled,
    reward_model: s.reward_model,
    reward_percent: String(s.reward_percent),
    reward_fixed_cents: String(s.reward_fixed_cents),
    reward_duration_days: String(s.reward_duration_days),
    reward_validity_days: String(s.reward_validity_days),
    reward_max_discount_pct: String(s.reward_max_discount_pct),
    reward_plan_slugs: s.reward_plan_slugs,
    progressive_tiers: s.progressive_tiers.map((t) => ({ referrals: String(t.referrals), percent: String(t.percent) })),
    referred_discount_type: s.referred_discount_type,
    referred_discount_value: String(s.referred_discount_value),
    referred_plan_slugs: s.referred_plan_slugs,
    referred_valid_until: s.referred_valid_until ? s.referred_valid_until.slice(0, 10) : "",
    referred_first_purchase_only: s.referred_first_purchase_only,
    referred_new_companies_only: s.referred_new_companies_only,
    referred_auto_apply: s.referred_auto_apply,
    referred_promo_code: s.referred_promo_code,
    referred_max_uses: String(s.referred_max_uses),
    max_referrals_per_campaign: String(s.max_referrals_per_campaign),
    allow_stacking: s.allow_stacking,
    priority_order: s.priority_order.length ? s.priority_order : PRIORITY_OPTIONS.map((p) => p.key),
    reward_on_trial: s.reward_on_trial,
  });
  const [notice, setNotice] = useState<PromoNoticeRecord>(emptyNotice());
  const [message, setMessage] = useState<string | null>(null);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "campaigns"] });

  const saveSettings = useMutation({
    mutationFn: (payload: Record<string, unknown>) => campaignsApi.saveReferralSettings(payload),
    onSuccess: async () => {
      setMessage("Regras do programa de indicação salvas.");
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const saveNotice = useMutation({
    mutationFn: (payload: Record<string, unknown>) => campaignsApi.saveNotice(payload),
    onSuccess: async () => {
      setMessage("Aviso promocional salvo.");
      setNotice(emptyNotice());
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const removeNotice = useMutation({
    mutationFn: (id: string) => campaignsApi.removeNotice(id),
    onSuccess: async () => {
      setMessage("Aviso excluído.");
      await invalidate();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  function togglePlan(list: string[], slug: string): string[] {
    return list.includes(slug) ? list.filter((x) => x !== slug) : [...list, slug];
  }

  function movePriority(index: number, dir: -1 | 1) {
    const next = [...form.priority_order];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    const tmp = next[index]!;
    next[index] = next[target]!;
    next[target] = tmp;
    setForm((p) => ({ ...p, priority_order: next }));
  }

  function submitSettings(e: React.FormEvent) {
    e.preventDefault();
    saveSettings.mutate({
      ...form,
      reward_percent: Number(form.reward_percent) || 0,
      reward_fixed_cents: Number(form.reward_fixed_cents) || 0,
      reward_duration_days: Number(form.reward_duration_days) || 0,
      reward_validity_days: Number(form.reward_validity_days) || 0,
      reward_max_discount_pct: Number(form.reward_max_discount_pct) || 100,
      referred_discount_value: Number(form.referred_discount_value) || 0,
      referred_max_uses: Number(form.referred_max_uses) || 0,
      max_referrals_per_campaign: Number(form.max_referrals_per_campaign) || 0,
      referred_valid_until: form.referred_valid_until ? new Date(`${form.referred_valid_until}T23:59:59`).toISOString() : null,
      progressive_tiers: form.progressive_tiers.map((t) => ({ referrals: Number(t.referrals) || 0, percent: Number(t.percent) || 0 })),
    });
  }

  return (
    <div className="space-y-4">
      {message ? (
        <p role="status" className="text-xs px-3 py-2 rounded-lg" style={{ backgroundColor: "var(--card-2)" }}>{message}</p>
      ) : null}

      <form onSubmit={submitSettings} className="cf-card p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Gift className="w-4 h-4" /> Programa de indicação e recompensas
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Regras gerais do programa de indicação de clientes. Diferente da parceria comercial de revendedor: aqui o cliente indica outra empresa e recebe desconto na própria mensalidade.
          </p>
        </div>

        <div className="flex flex-wrap gap-4 text-xs">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={form.enabled} onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))} /> Programa ativo
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={form.client_area_enabled} onChange={(e) => setForm((p) => ({ ...p, client_area_enabled: e.target.checked }))} /> Exibir área "Indique e Ganhe" para clientes
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={form.reward_on_trial} onChange={(e) => setForm((p) => ({ ...p, reward_on_trial: e.target.checked }))} /> Conceder recompensa em compras gratuitas/trial
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={form.allow_stacking} onChange={(e) => setForm((p) => ({ ...p, allow_stacking: e.target.checked }))} /> Permitir acúmulo de descontos na mesma compra
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-xs sm:col-span-2 lg:col-span-3">
            <span className="font-semibold text-muted-foreground">Modelo de recompensa para quem indica</span>
            <select value={form.reward_model} onChange={(e) => setForm((p) => ({ ...p, reward_model: e.target.value as typeof p.reward_model }))} className="cf-input w-full px-3 py-2 text-sm">
              {Object.entries(REWARD_MODEL_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Percentual de desconto (%)</span>
            <input type="number" min={0} max={100} step="0.01" value={form.reward_percent} onChange={(e) => setForm((p) => ({ ...p, reward_percent: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Crédito fixo (centavos)</span>
            <input type="number" min={0} value={form.reward_fixed_cents} onChange={(e) => setForm((p) => ({ ...p, reward_fixed_cents: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Duração do desconto (dias)</span>
            <input type="number" min={0} value={form.reward_duration_days} onChange={(e) => setForm((p) => ({ ...p, reward_duration_days: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Validade do crédito (dias)</span>
            <input type="number" min={0} value={form.reward_validity_days} onChange={(e) => setForm((p) => ({ ...p, reward_validity_days: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Limite máximo de desconto (%)</span>
            <input type="number" min={0} max={100} value={form.reward_max_discount_pct} onChange={(e) => setForm((p) => ({ ...p, reward_max_discount_pct: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Máx. indicações por campanha (0 = ilimitado)</span>
            <input type="number" min={0} value={form.max_referrals_per_campaign} onChange={(e) => setForm((p) => ({ ...p, max_referrals_per_campaign: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-semibold text-muted-foreground">Planos em que a recompensa pode ser utilizada</p>
          <div className="flex flex-wrap gap-3 text-xs">
            {data.official_plans.map((p) => (
              <label key={p.slug} className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={form.reward_plan_slugs.includes(p.slug)} onChange={() => setForm((prev) => ({ ...prev, reward_plan_slugs: togglePlan(prev.reward_plan_slugs, p.slug) }))} />
                {p.name}
              </label>
            ))}
          </div>
        </div>

        {form.reward_model === "progressive" ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">Metas progressivas (indicações aprovadas → % de desconto)</p>
            {form.progressive_tiers.map((tier, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2 text-xs">
                <input type="number" min={1} value={tier.referrals} onChange={(e) => setForm((p) => ({ ...p, progressive_tiers: p.progressive_tiers.map((t, i) => (i === idx ? { ...t, referrals: e.target.value } : t)) }))} className="cf-input w-24 px-2 py-1" placeholder="Indicações" />
                <span>→</span>
                <input type="number" min={0} max={100} value={tier.percent} onChange={(e) => setForm((p) => ({ ...p, progressive_tiers: p.progressive_tiers.map((t, i) => (i === idx ? { ...t, percent: e.target.value } : t)) }))} className="cf-input w-24 px-2 py-1" placeholder="%" />
                <span>%</span>
                <button type="button" onClick={() => setForm((p) => ({ ...p, progressive_tiers: p.progressive_tiers.filter((_, i) => i !== idx) }))} className="cf-btn-secondary px-2 py-1 text-xs" style={{ color: "var(--bad)" }}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setForm((p) => ({ ...p, progressive_tiers: [...p.progressive_tiers, { referrals: "", percent: "" }] }))} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Adicionar meta
            </button>
          </div>
        ) : null}

        <div className="pt-2 space-y-3" style={{ borderTop: "1px solid var(--line)" }}>
          <p className="text-sm font-semibold">Desconto para quem é indicado (novo cliente)</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">Tipo de desconto</span>
              <select value={form.referred_discount_type} onChange={(e) => setForm((p) => ({ ...p, referred_discount_type: e.target.value as "percent" | "fixed" }))} className="cf-input w-full px-3 py-2 text-sm">
                <option value="percent">Percentual (%)</option>
                <option value="fixed">Valor fixo (centavos)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">Valor do desconto</span>
              <input type="number" min={0} value={form.referred_discount_value} onChange={(e) => setForm((p) => ({ ...p, referred_discount_value: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">Validade da oferta</span>
              <input type="date" value={form.referred_valid_until} onChange={(e) => setForm((p) => ({ ...p, referred_valid_until: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">Código promocional (se exigir código)</span>
              <input value={form.referred_promo_code} onChange={(e) => setForm((p) => ({ ...p, referred_promo_code: e.target.value.toUpperCase() }))} className="cf-input w-full px-3 py-2 text-sm" />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">Limite de utilizações (0 = ilimitado)</span>
              <input type="number" min={0} value={form.referred_max_uses} onChange={(e) => setForm((p) => ({ ...p, referred_max_uses: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.referred_auto_apply} onChange={(e) => setForm((p) => ({ ...p, referred_auto_apply: e.target.checked }))} /> Aplicar automaticamente pelo link
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.referred_first_purchase_only} onChange={(e) => setForm((p) => ({ ...p, referred_first_purchase_only: e.target.checked }))} /> Apenas na primeira compra
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.referred_new_companies_only} onChange={(e) => setForm((p) => ({ ...p, referred_new_companies_only: e.target.checked }))} /> Apenas para novas empresas
            </label>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-muted-foreground">Planos participantes do desconto de indicação</p>
            <div className="flex flex-wrap gap-3 text-xs">
              {data.official_plans.map((p) => (
                <label key={p.slug} className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={form.referred_plan_slugs.includes(p.slug)} onChange={() => setForm((prev) => ({ ...prev, referred_plan_slugs: togglePlan(prev.referred_plan_slugs, p.slug) }))} />
                  {p.name}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2 space-y-2" style={{ borderTop: "1px solid var(--line)" }}>
          <p className="text-sm font-semibold">Prioridade entre benefícios (quando não há acúmulo)</p>
          <ol className="space-y-1.5">
            {form.priority_order.map((key, idx) => (
              <li key={key} className="flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg" style={{ backgroundColor: "var(--card-2)" }}>
                <span>{idx + 1}. {PRIORITY_OPTIONS.find((p) => p.key === key)?.label ?? key}</span>
                <span className="flex gap-1">
                  <button type="button" onClick={() => movePriority(idx, -1)} className="cf-btn-secondary px-2 py-0.5 text-xs">↑</button>
                  <button type="button" onClick={() => movePriority(idx, 1)} className="cf-btn-secondary px-2 py-0.5 text-xs">↓</button>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saveSettings.isPending} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2">
            <Save className="w-4 h-4" /> {saveSettings.isPending ? "Salvando..." : "Salvar regras do programa"}
          </button>
        </div>
      </form>

      <section className="cf-card p-5 space-y-3">
        <h3 className="font-display text-lg font-bold">Avisos e banners promocionais</h3>
        <p className="text-xs text-muted-foreground">
          Avisos exibidos na página institucional e na área autenticada. Nunca expõem dados pessoais de clientes ou indicadores.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Título</span>
            <input value={notice.title} onChange={(e) => setNotice((p) => ({ ...p, title: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" placeholder="Indique o Connect Finance e ganhe descontos!" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Cor de destaque</span>
            <input type="color" value={notice.accent_color} onChange={(e) => setNotice((p) => ({ ...p, accent_color: e.target.value }))} className="h-9 w-16 rounded border" style={{ borderColor: "var(--line)" }} />
          </label>
          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-semibold text-muted-foreground">Texto</span>
            <textarea value={notice.body} onChange={(e) => setNotice((p) => ({ ...p, body: e.target.value }))} rows={2} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Imagem (URL opcional)</span>
            <input value={notice.image_url} onChange={(e) => setNotice((p) => ({ ...p, image_url: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Público</span>
            <select value={notice.audience} onChange={(e) => setNotice((p) => ({ ...p, audience: e.target.value as PromoNoticeRecord["audience"] }))} className="cf-input w-full px-3 py-2 text-sm">
              <option value="public">Público (página institucional)</option>
              <option value="authenticated">Clientes autenticados</option>
              <option value="both">Ambos</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Texto do botão</span>
            <input value={notice.button_label} onChange={(e) => setNotice((p) => ({ ...p, button_label: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Destino do botão</span>
            <input value={notice.button_url} onChange={(e) => setNotice((p) => ({ ...p, button_url: e.target.value }))} className="cf-input w-full px-3 py-2 text-sm" placeholder="#planos ou /comercial" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Início</span>
            <input type="datetime-local" value={notice.starts_at ? notice.starts_at.slice(0, 16) : ""} onChange={(e) => setNotice((p) => ({ ...p, starts_at: e.target.value ? new Date(e.target.value).toISOString() : null }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Fim</span>
            <input type="datetime-local" value={notice.ends_at ? notice.ends_at.slice(0, 16) : ""} onChange={(e) => setNotice((p) => ({ ...p, ends_at: e.target.value ? new Date(e.target.value).toISOString() : null }))} className="cf-input w-full px-3 py-2 text-sm" />
          </label>
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          {PAGE_OPTIONS.map((p) => (
            <label key={p.key} className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={notice.pages.includes(p.key)} onChange={() => setNotice((prev) => ({ ...prev, pages: prev.pages.includes(p.key) ? prev.pages.filter((x) => x !== p.key) : [...prev.pages, p.key] }))} />
              {p.label}
            </label>
          ))}
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={notice.referral_program} onChange={(e) => setNotice((p) => ({ ...p, referral_program: e.target.checked }))} /> Associado ao programa de indicação
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={notice.is_active} onChange={(e) => setNotice((p) => ({ ...p, is_active: e.target.checked }))} /> Ativo
          </label>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            disabled={saveNotice.isPending || !notice.title.trim()}
            onClick={() => saveNotice.mutate({ ...notice, id: notice.id || undefined })}
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" /> {notice.id ? "Atualizar aviso" : "Criar aviso"}
          </button>
        </div>

        {data.notices.length > 0 ? (
          <div className="space-y-2 pt-2" style={{ borderTop: "1px solid var(--line)" }}>
            {data.notices.map((n) => (
              <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg" style={{ backgroundColor: "var(--card-2)" }}>
                <div className="min-w-0">
                  <p className="font-semibold">{n.title} {n.is_active ? "" : "(oculto)"}</p>
                  <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                    {n.audience === "public" ? "Público" : n.audience === "authenticated" ? "Autenticado" : "Ambos"} · páginas: {n.pages.join(", ")}
                    {n.referral_program ? " · indicação" : ""}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setNotice(n)} className="cf-btn-secondary px-2.5 py-1 text-xs">Editar</button>
                  <button type="button" onClick={() => removeNotice.mutate(n.id)} className="cf-btn-secondary px-2.5 py-1 text-xs" style={{ color: "var(--bad)" }}>Excluir</button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
