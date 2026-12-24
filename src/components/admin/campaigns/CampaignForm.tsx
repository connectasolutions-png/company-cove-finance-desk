import { useState } from "react";
import { Save, X } from "lucide-react";
import type { CampaignPlanRule, CampaignRecord } from "@/services/campaigns";
import { formatCurrencyBRL } from "@/utils/validators";

export interface OfficialPlanOption {
  slug: string;
  name: string;
  price_cents: number;
  price_label: string;
  billing_type: string;
}

interface CampaignFormProps {
  initial: CampaignRecord | null;
  planRules: CampaignPlanRule[];
  officialPlans: OfficialPlanOption[];
  saving: boolean;
  onCancel: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function previewPrice(priceCents: number, type: "percent" | "fixed", value: number) {
  if (priceCents <= 0 || value <= 0) return { discount: 0, final: priceCents, pct: 0 };
  let discount = type === "percent" ? Math.floor((priceCents * Math.min(100, value)) / 100) : Math.round(value);
  const minFinal = priceCents > 100 ? 100 : priceCents;
  discount = Math.max(0, Math.min(discount, priceCents - minFinal));
  return {
    discount,
    final: priceCents - discount,
    pct: priceCents > 0 ? Math.round((discount / priceCents) * 10000) / 100 : 0,
  };
}

export function CampaignForm({
  initial,
  planRules,
  officialPlans,
  saving,
  onCancel,
  onSubmit,
}: CampaignFormProps) {
  const [form, setForm] = useState({
    id: initial?.id ?? "",
    name: initial?.name ?? "",
    banner_title: initial?.banner_title ?? "",
    promo_text: initial?.promo_text ?? "",
    description: initial?.description ?? "",
    image_url: initial?.image_url ?? "",
    accent_color: initial?.accent_color ?? "#2563eb",
    button_label: initial?.button_label ?? "Aproveitar oferta",
    button_url: initial?.button_url ?? "#planos",
    starts_at: toLocalInput(initial?.starts_at ?? null),
    ends_at: toLocalInput(initial?.ends_at ?? null),
    status: initial?.status ?? "draft",
    show_home: initial?.show_home ?? true,
    show_plans: initial?.show_plans ?? true,
    show_plan_cards: initial?.show_plan_cards ?? true,
    banner_position: initial?.banner_position ?? "both",
    priority: String(initial?.priority ?? 100),
    max_uses: String(initial?.max_uses ?? 0),
    allow_stacking: initial?.allow_stacking ?? false,
  });

  const [rules, setRules] = useState<Record<string, CampaignPlanRule>>(() => {
    const map: Record<string, CampaignPlanRule> = {};
    for (const p of officialPlans) {
      const existing = planRules.find((r) => r.plan_slug === p.slug);
      map[p.slug] = {
        plan_slug: p.slug,
        participates: existing?.participates ?? false,
        discount_type: existing?.discount_type ?? "percent",
        discount_value: existing?.discount_value ?? 0,
        promo_text: existing?.promo_text ?? "",
      };
    }
    return map;
  });

  const [error, setError] = useState<string | null>(null);

  function setField<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function setRule(slug: string, patch: Partial<CampaignPlanRule>) {
    setRules((prev) => ({ ...prev, [slug]: { ...prev[slug]!, ...patch } }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) {
      setError("Informe o nome da campanha.");
      return;
    }
    if (form.starts_at && form.ends_at && new Date(form.ends_at) <= new Date(form.starts_at)) {
      setError("A data de encerramento deve ser posterior à data de início.");
      return;
    }
    onSubmit({
      ...form,
      id: form.id || undefined,
      starts_at: fromLocalInput(form.starts_at),
      ends_at: fromLocalInput(form.ends_at),
      priority: Number(form.priority) || 100,
      max_uses: Number(form.max_uses) || 0,
      plans: officialPlans.map((p) => rules[p.slug]),
    });
  }

  return (
    <form onSubmit={submit} className="cf-card p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-lg font-bold">
          {initial ? "Editar campanha" : "Nova campanha promocional"}
        </h3>
        <button type="button" onClick={onCancel} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1">
          <X className="w-3.5 h-3.5" /> Fechar
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Nome da campanha</span>
          <input value={form.name} onChange={(e) => setField("name", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" placeholder="Ex.: Semana do Empreendedor" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Título do banner</span>
          <input value={form.banner_title} onChange={(e) => setField("banner_title", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" placeholder="Ex.: 20% OFF no plano Pro" />
        </label>
        <label className="space-y-1 text-xs sm:col-span-2">
          <span className="font-semibold text-muted-foreground">Texto promocional</span>
          <input value={form.promo_text} onChange={(e) => setField("promo_text", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" placeholder="Mensagem curta exibida no banner" />
        </label>
        <label className="space-y-1 text-xs sm:col-span-2">
          <span className="font-semibold text-muted-foreground">Descrição complementar</span>
          <textarea value={form.description} onChange={(e) => setField("description", e.target.value)} rows={2} className="cf-input w-full px-3 py-2 text-sm" placeholder="Condições, validade e detalhes da oferta" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Imagem ou arte (URL opcional)</span>
          <input value={form.image_url} onChange={(e) => setField("image_url", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" placeholder="https://..." />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Cor de destaque</span>
          <div className="flex gap-2 items-center">
            <input type="color" value={form.accent_color} onChange={(e) => setField("accent_color", e.target.value)} className="h-9 w-12 rounded border" style={{ borderColor: "var(--line)" }} />
            <input value={form.accent_color} onChange={(e) => setField("accent_color", e.target.value)} className="cf-input flex-1 px-3 py-2 text-sm" />
          </div>
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Texto do botão</span>
          <input value={form.button_label} onChange={(e) => setField("button_label", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Destino do botão</span>
          <input value={form.button_url} onChange={(e) => setField("button_url", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" placeholder="#planos ou https://..." />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Início</span>
          <input type="datetime-local" value={form.starts_at} onChange={(e) => setField("starts_at", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Encerramento</span>
          <input type="datetime-local" value={form.ends_at} onChange={(e) => setField("ends_at", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Status</span>
          <select value={form.status} onChange={(e) => setField("status", e.target.value as typeof form.status)} className="cf-input w-full px-3 py-2 text-sm">
            <option value="draft">Rascunho</option>
            <option value="scheduled">Programada</option>
            <option value="active">Ativa</option>
            <option value="paused">Pausada</option>
            <option value="ended">Encerrada</option>
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Posição do banner</span>
          <select value={form.banner_position} onChange={(e) => setField("banner_position", e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
            <option value="top">Página inicial</option>
            <option value="plans">Página de planos</option>
            <option value="both">Ambas</option>
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Prioridade (menor = primeiro)</span>
          <input type="number" min={1} value={form.priority} onChange={(e) => setField("priority", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-muted-foreground">Limite de utilizações (0 = ilimitado)</span>
          <input type="number" min={0} value={form.max_uses} onChange={(e) => setField("max_uses", e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
        </label>
      </div>

      <div className="flex flex-wrap gap-4 text-xs">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={form.show_home} onChange={(e) => setField("show_home", e.target.checked)} /> Exibir na página inicial
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={form.show_plans} onChange={(e) => setField("show_plans", e.target.checked)} /> Exibir na página de planos
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={form.show_plan_cards} onChange={(e) => setField("show_plan_cards", e.target.checked)} /> Exibir nos cartões dos planos
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={form.allow_stacking} onChange={(e) => setField("allow_stacking", e.target.checked)} /> Permitir acúmulo com outros benefícios
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Descontos individuais por plano</p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="py-2 pr-2">Plano</th>
                <th className="py-2 pr-2">Participa</th>
                <th className="py-2 pr-2">Tipo</th>
                <th className="py-2 pr-2">Valor</th>
                <th className="py-2 pr-2">Preço promocional</th>
                <th className="py-2 pr-2">Texto personalizado</th>
              </tr>
            </thead>
            <tbody>
              {officialPlans.map((p) => {
                const rule = rules[p.slug]!;
                const isTrial = p.billing_type === "trial" || p.price_cents <= 0;
                const calc = previewPrice(p.price_cents, rule.discount_type, rule.discount_value);
                return (
                  <tr key={p.slug} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-2">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>{p.price_label}</p>
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="checkbox"
                        disabled={isTrial}
                        checked={rule.participates && !isTrial}
                        onChange={(e) => setRule(p.slug, { participates: e.target.checked })}
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <select
                        disabled={isTrial}
                        value={rule.discount_type}
                        onChange={(e) => setRule(p.slug, { discount_type: e.target.value as "percent" | "fixed" })}
                        className="cf-input px-2 py-1 text-xs"
                      >
                        <option value="percent">Percentual (%)</option>
                        <option value="fixed">Valor fixo (centavos)</option>
                      </select>
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        min={0}
                        disabled={isTrial}
                        value={rule.discount_value}
                        onChange={(e) => setRule(p.slug, { discount_value: Number(e.target.value) || 0 })}
                        className="cf-input w-24 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      {isTrial || !rule.participates || rule.discount_value <= 0 ? (
                        <span style={{ color: "var(--ink-3)" }}>Sem desconto</span>
                      ) : (
                        <span>
                          <span className="line-through mr-1" style={{ color: "var(--ink-3)" }}>{formatCurrencyBRL(p.price_cents)}</span>
                          <strong>{formatCurrencyBRL(calc.final)}</strong>
                          <span className="block text-[10px]" style={{ color: "var(--good)" }}>
                            -{formatCurrencyBRL(calc.discount)} ({calc.pct}%)
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        disabled={isTrial}
                        value={rule.promo_text}
                        onChange={(e) => setRule(p.slug, { promo_text: e.target.value })}
                        className="cf-input w-full px-2 py-1 text-xs"
                        placeholder="Ex.: Oferta de lançamento"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          Valores em centavos para desconto fixo (ex.: 1500 = R$ 15,00). O preço oficial nunca é alterado; o desconto é calculado no servidor.
        </p>
      </div>

      {error ? <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>{error}</p> : null}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="cf-btn-secondary px-4 py-2 text-sm">Cancelar</button>
        <button type="submit" disabled={saving} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2">
          <Save className="w-4 h-4" /> {saving ? "Salvando..." : "Salvar campanha"}
        </button>
      </div>
    </form>
  );
}
