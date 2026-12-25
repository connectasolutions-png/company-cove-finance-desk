import { adminRequest } from "./admin";

/**
 * Etapa 49 — Central administrativa de campanhas, descontos e programa de indicação.
 * Todas as ações são validadas no servidor como Administrador Geral.
 */
export interface CampaignPlanRule {
  id?: string;
  campaign_id?: string;
  plan_slug: string;
  participates: boolean;
  discount_type: "percent" | "fixed";
  discount_value: number;
  promo_text: string;
}

export interface CampaignRecord {
  id: string;
  name: string;
  banner_title: string;
  promo_text: string;
  description: string;
  image_url: string;
  accent_color: string;
  button_label: string;
  button_url: string;
  starts_at: string | null;
  ends_at: string | null;
  status: "draft" | "scheduled" | "active" | "paused" | "ended";
  show_home: boolean;
  show_plans: boolean;
  show_plan_cards: boolean;
  banner_position: string;
  priority: number;
  max_uses: number;
  used_count: number;
  allow_stacking: boolean;
  created_at: string;
  updated_at: string;
}

export interface ReferralProgramSettings {
  id: string;
  enabled: boolean;
  client_area_enabled: boolean;
  reward_model: "next_invoice_percent" | "fixed_credit" | "tiered_period" | "progressive";
  reward_percent: number;
  reward_fixed_cents: number;
  reward_duration_days: number;
  reward_validity_days: number;
  reward_max_discount_pct: number;
  reward_plan_slugs: string[];
  progressive_tiers: Array<{ referrals: number; percent: number }>;
  referred_discount_type: "percent" | "fixed";
  referred_discount_value: number;
  referred_plan_slugs: string[];
  referred_valid_until: string | null;
  referred_first_purchase_only: boolean;
  referred_new_companies_only: boolean;
  referred_auto_apply: boolean;
  referred_promo_code: string;
  referred_max_uses: number;
  referred_used_count: number;
  max_referrals_per_campaign: number;
  allow_stacking: boolean;
  priority_order: string[];
  reward_on_trial: boolean;
}

export interface PromoNoticeRecord {
  id: string;
  title: string;
  body: string;
  image_url: string;
  accent_color: string;
  button_label: string;
  button_url: string;
  audience: "public" | "authenticated" | "both";
  pages: string[];
  campaign_id: string | null;
  referral_program: boolean;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

export interface CampaignsOverview {
  settings: ReferralProgramSettings;
  campaigns: CampaignRecord[];
  campaign_plans: CampaignPlanRule[];
  notices: PromoNoticeRecord[];
  referrals: Array<Record<string, unknown>>;
  rewards: Array<Record<string, unknown>>;
  benefit_uses: Array<Record<string, unknown>>;
  official_plans: Array<{
    slug: string;
    name: string;
    price_cents: number;
    price_label: string;
    billing_type: string;
  }>;
  metrics: {
    campaigns_active: number;
    campaigns_scheduled: number;
    campaigns_ended: number;
    campaigns_paused: number;
    campaigns_draft: number;
    referrals_total: number;
    referrals_converted: number;
    referrals_awaiting_payment: number;
    referrals_approved: number;
    referrals_rejected: number;
    referrals_fraud: number;
    discounts_granted_cents: number;
    rewards_accumulated_cents: number;
    total_savings_cents: number;
    conversion_pct: number;
    revenue_from_promos_cents: number;
  };
  reports: {
    by_campaign: Record<string, { uses: number; discount_cents: number; revenue_cents: number }>;
    by_plan: Record<string, { uses: number; discount_cents: number }>;
    by_referrer: Record<string, { total: number; approved: number }>;
    cohort?: {
      visitors: number;
      signups: number;
      approved: number;
      visitor_to_signup_pct: number;
      signup_to_approved_pct: number;
      visitor_to_approved_pct: number;
      avg_hours_visitor_to_signup: number | null;
      avg_hours_signup_to_approved: number | null;
      avg_hours_visitor_to_approved: number | null;
    };
  };
}

export const campaignsApi = {
  overview: () => adminRequest<CampaignsOverview>("campaigns-overview"),
  saveCampaign: (payload: Record<string, unknown>) =>
    adminRequest<{ id: string; saved: boolean }>("campaigns-save", { method: "POST", body: payload }),
  setStatus: (id: string, status: string) =>
    adminRequest<{ saved: boolean }>("campaigns-status", { method: "POST", body: { id, status } }),
  removeCampaign: (id: string) =>
    adminRequest<{ deleted: boolean }>("campaigns-delete", { method: "POST", body: { id } }),
  saveReferralSettings: (payload: Record<string, unknown>) =>
    adminRequest<{ saved: boolean }>("referral-settings-save", { method: "POST", body: payload }),
  reviewReferral: (payload: { id: string; decision: string; note?: string }) =>
    adminRequest<{ saved: boolean }>("referral-review", { method: "POST", body: payload }),
  saveNotice: (payload: Record<string, unknown>) =>
    adminRequest<{ saved: boolean }>("promo-notices-save", { method: "POST", body: payload }),
  removeNotice: (id: string) =>
    adminRequest<{ deleted: boolean }>("promo-notices-delete", { method: "POST", body: { id } }),
  // Etapa 50 — recompensas de indicação e manutenção promocional.
  listRewards: () => adminRequest<{ rewards: RewardAdminRow[] }>("rewards-list"),
  updateReward: (payload: { id: string; status: string; note?: string }) =>
    adminRequest<{ saved: boolean }>("reward-update", { method: "POST", body: payload }),
  runMaintenance: () =>
    adminRequest<{
      rewards_expired: number;
      rewards_released: number;
      campaigns_closed: number;
      rewards_notified?: number;
    }>("rewards-maintenance", { method: "POST", body: {} }),
};

export interface RewardAdminRow {
  id: string;
  workspace_id: string;
  workspace_name: string;
  referral_id: string | null;
  kind: string;
  percent: number;
  amount_cents: number;
  duration_days: number;
  status: string;
  note: string;
  expires_at: string | null;
  applied_at: string | null;
  applied_payment_id: string | null;
  applied_plan_slug: string;
  created_at: string;
  // Etapa 51 — recompensa de período (Modelo C) e contagem de aplicações.
  uses_total?: number;
  uses_remaining?: number;
  period_ends_at?: string | null;
  last_applied_at?: string | null;
  applications_count?: number;
}
