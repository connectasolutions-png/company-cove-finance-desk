import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Copy, Gift, Link2, RefreshCw, Share2, Sparkles, TrendingUp, Users, XCircle } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commercialApi, type CommercialOverview, type ReferralRewardRow, type ReferralRow } from "@/services/commercial";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { PromoNoticeBanner } from "@/components/engagement/PromoNoticeBanner";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

const LIFECYCLE_LABEL: Record<string, string> = {
  visitor_identified: "Visitante identificado",
  signup_started: "Cadastro iniciado",
  purchase_pending: "Compra pendente",
  awaiting_confirmation: "Aguardando confirmação",
  approved: "Aprovada",
  reward_released: "Recompensa liberada",
  rejected: "Recusada",
  cancelled: "Cancelada",
  refunded: "Estornada",
};

const REWARD_STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  available: "Disponível",
  applied: "Utilizada",
  cancelled: "Cancelada",
  reversed: "Estornada",
};

const REWARD_KIND_LABEL: Record<string, string> = {
  percent_next_invoice: "Desconto na próxima mensalidade",
  fixed_credit: "Crédito promocional",
  tiered_period: "Desconto por período",
  progressive: "Desconto progressivo",
};

function lifecycleOf(r: ReferralRow): string {
  if (r.lifecycle_status) return r.lifecycle_status;
  if (r.status === "converted") return "approved";
  if (r.status === "checkout_started") return "purchase_pending";
  if (r.status === "blocked") return "rejected";
  return "visitor_identified";
}

function rewardValueLabel(r: ReferralRewardRow): string {
  if (r.amount_cents > 0) return formatCurrencyBRL(r.amount_cents);
  if (r.percent > 0) return `${r.percent}%`;
  return "—";
}

/**
 * Etapa 49 — Área "Indique e Ganhe" do cliente.
 * Reutiliza o código/link de indicação existente e exibe o progresso e as recompensas
 * registradas pelo servidor. Nunca mostra recompensa como disponível antes da aprovação.
 */
export const ReferralProgramPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<CommercialOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await commercialApi.overview());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar o programa de indicação.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function generateCode() {
    setBusy(true);
    try {
      await commercialApi.ensureReferralCode(true);
      notify("Link de indicação gerado.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível gerar o código.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const link = useMemo(() => {
    if (!data?.referral_code || typeof window === "undefined") return "";
    return `${window.location.origin}/cadastro?ref=${data.referral_code}`;
  }, [data?.referral_code]);

  function copyLink() {
    if (!link) return;
    navigator.clipboard?.writeText(link).then(
      () => notify("Link de indicação copiado.", "good"),
      () => notify("Não foi possível copiar o link.", "bad"),
    );
  }

  function shareLink() {
    if (!link) return;
    const text = "Conheça o Connect Finance e ganhe uma condição especial na contratação!";
    if (typeof navigator !== "undefined" && navigator.share) {
      navigator.share({ title: "Connect Finance", text, url: link }).catch(() => null);
      return;
    }
    const wa = `https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`;
    if (typeof window !== "undefined") window.open(wa, "_blank", "noopener,noreferrer");
  }

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Carregando programa Indique e Ganhe...</p>;
  }
  if (!data) return null;

  const program = data.program;
  const referrals = data.referrals;
  const rewards = data.rewards ?? [];
  const approved = referrals.filter((r) => ["approved", "reward_released"].includes(lifecycleOf(r)));
  const pending = referrals.filter((r) => ["visitor_identified", "signup_started", "purchase_pending", "awaiting_confirmation"].includes(lifecycleOf(r)));
  const rejected = referrals.filter((r) => ["rejected", "cancelled", "refunded"].includes(lifecycleOf(r)));
  const availableRewards = rewards.filter((r) => r.status === "available");
  const appliedRewards = rewards.filter((r) => r.status === "applied");
  const rewardApplications = data.reward_applications ?? [];
  const totalAppliedDiscount = rewardApplications
    .filter((a) => a.status === "applied")
    .reduce((s, a) => s + a.discount_cents, 0);

  const tiers = program?.progressive_tiers ?? [];
  const approvedCount = approved.length;
  const currentTier = [...tiers].filter((t) => approvedCount >= t.referrals).sort((a, b) => b.referrals - a.referrals)[0] ?? null;
  const nextTier = [...tiers].filter((t) => approvedCount < t.referrals).sort((a, b) => a.referrals - b.referrals)[0] ?? null;
  const progressPct = nextTier
    ? Math.min(100, Math.round((approvedCount / Math.max(1, nextTier.referrals)) * 100))
    : tiers.length > 0
      ? 100
      : 0;
  const missing = nextTier ? Math.max(0, nextTier.referrals - approvedCount) : 0;

  const programEnabled = Boolean(program?.enabled);
  const clientAreaEnabled = program ? program.client_area_enabled : true;

  return (
    <div className="space-y-4">
      <PromoNoticeBanner page="referral" />

      {!programEnabled ? (
        <div className="cf-card p-4 text-xs" style={{ color: "var(--ink-2)" }}>
          O programa de indicação está sendo configurado pela administração. Seu link já pode ser compartilhado e as indicações ficam registradas, mas as recompensas só são liberadas após a aprovação das regras e do pagamento confirmado.
        </div>
      ) : null}

      {!clientAreaEnabled ? (
        <div className="cf-card p-4 text-xs" style={{ color: "var(--ink-2)" }}>
          A área de indicações está temporariamente oculta pela administração.
        </div>
      ) : null}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Pessoas indicadas" value={String(referrals.length)} hint="Total de indicações registradas" />
        <StatCard label="Indicações pendentes" value={String(pending.length)} tone="warn" hint="Aguardando contratação ou confirmação" />
        <StatCard label="Indicações aprovadas" value={String(approved.length)} tone="good" hint="Pagamento confirmado pelo Mercado Pago" />
        <StatCard label="Indicações recusadas" value={String(rejected.length)} tone={rejected.length > 0 ? "bad" : "default"} hint="Recusadas, canceladas ou estornadas" />
      </div>

      <section className="cf-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4" />
          <h2 className="font-display text-lg font-bold">Seu link exclusivo de indicação</h2>
        </div>
        {!data.referral_code ? (
          <div className="space-y-3">
            <p className="text-sm" style={{ color: "var(--ink-2)" }}>
              Gere o código exclusivo da sua empresa para convidar outras empresas. Cada indicado que assinar um plano fica registrado no seu histórico.
            </p>
            <button type="button" onClick={generateCode} disabled={busy} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2">
              <Gift className="w-4 h-4" /> Gerar meu código de indicação
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm px-3 py-1.5 rounded-lg" style={{ backgroundColor: "var(--card-2)" }}>
                {data.referral_code}
              </span>
              <button type="button" onClick={copyLink} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                <Copy className="w-3.5 h-3.5" /> Copiar link
              </button>
              <button type="button" onClick={shareLink} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5" /> Compartilhar
              </button>
              <button type="button" onClick={load} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" /> Atualizar
              </button>
            </div>
            <p className="text-xs break-all" style={{ color: "var(--ink-3)" }}>{link}</p>
          </>
        )}
        <div className="rounded-lg p-3 text-xs space-y-1" style={{ backgroundColor: "var(--card-2)", color: "var(--ink-2)" }}>
          <p className="font-semibold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Como funciona
          </p>
          <p>1. Compartilhe seu link com outras empresas.</p>
          <p>2. A empresa indicada escolhe um plano e recebe a condição especial de indicação, quando habilitada.</p>
          <p>3. A recompensa para você é liberada somente após a confirmação oficial do pagamento pelo Mercado Pago.</p>
          <p>Não é permitida autoindicação (mesma empresa, e-mail ou CPF/CNPJ) nem indicar o mesmo e-mail duas vezes.</p>
        </div>
      </section>

      <section className="cf-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4" />
          <h2 className="font-display text-lg font-bold">Progresso para a próxima meta</h2>
        </div>
        {tiers.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            {program?.reward_model === "fixed_credit"
              ? `Cada indicação aprovada gera um crédito promocional de ${formatCurrencyBRL(program.reward_fixed_cents)}.`
              : program?.reward_model === "next_invoice_percent"
                ? `Cada indicação aprovada gera ${program.reward_percent}% de desconto na próxima mensalidade.`
                : program?.reward_model === "tiered_period"
                  ? `Cada indicação aprovada gera ${program.reward_percent}% de desconto por ${program.reward_duration_days} dias.`
                  : "As metas de recompensa ainda não foram configuradas pela administração."}
          </p>
        ) : (
          <>
            <div className="h-3 rounded-full overflow-hidden" style={{ backgroundColor: "var(--card-2)" }}>
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${progressPct}%`, backgroundColor: "var(--accent)" }}
              />
            </div>
            <p className="text-sm font-medium">
              {nextTier
                ? `Você já indicou ${approvedCount} empresa${approvedCount === 1 ? "" : "s"} com pagamento aprovado. Indique mais ${missing} e conquiste ${nextTier.percent}% de desconto!`
                : `Parabéns! Você atingiu a meta máxima de ${currentTier?.percent ?? 0}% de desconto com ${approvedCount} indicação(ões) aprovada(s).`}
            </p>
            <div className="flex flex-wrap gap-2">
              {tiers.map((t) => {
                const reached = approvedCount >= t.referrals;
                return (
                  <span
                    key={`${t.referrals}-${t.percent}`}
                    className="text-xs px-2.5 py-1 rounded-lg border inline-flex items-center gap-1"
                    style={{
                      borderColor: reached ? "var(--good)" : "var(--line)",
                      color: reached ? "var(--good)" : "var(--ink-3)",
                    }}
                  >
                    {reached ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                    {t.referrals} indicação(ões) → {t.percent}%
                  </span>
                );
              })}
            </div>
          </>
        )}
      </section>

      <div className="grid sm:grid-cols-2 gap-3">
        <StatCard
          label="Descontos conquistados"
          value={String(availableRewards.length + appliedRewards.length)}
          tone="good"
          hint={`${formatCurrencyBRL(availableRewards.reduce((s, r) => s + r.amount_cents, 0))} em créditos disponíveis`}
        />
        <StatCard
          label="Recompensas utilizadas"
          value={String(appliedRewards.length)}
          tone="info"
          hint="Aplicadas em mensalidades"
        />
      </div>

      <section className="cf-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4" /> Recompensas aplicadas
          </h2>
          {totalAppliedDiscount > 0 ? (
            <span className="text-xs font-semibold" style={{ color: "var(--good)" }}>
              {formatCurrencyBRL(totalAppliedDiscount)} economizados em mensalidades
            </span>
          ) : null}
        </div>
        {rewardApplications.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-6 h-6" />}
            title="Nenhuma recompensa aplicada ainda"
            hint="Quando uma recompensa for usada na sua mensalidade, o pagamento correspondente aparece aqui com o desconto concedido."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Plano</th>
                  <th className="py-2 pr-3">Valor original</th>
                  <th className="py-2 pr-3">Desconto</th>
                  <th className="py-2 pr-3">Valor pago</th>
                  <th className="py-2">Situação</th>
                </tr>
              </thead>
              <tbody>
                {rewardApplications.map((a) => (
                  <tr key={a.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{formatDateBR(a.applied_at)}</td>
                    <td className="py-2 pr-3">{a.plan_slug || "—"}</td>
                    <td className="py-2 pr-3 font-mono-num">{formatCurrencyBRL(a.original_amount_cents)}</td>
                    <td className="py-2 pr-3 font-mono-num" style={{ color: "var(--good)" }}>
                      −{formatCurrencyBRL(a.discount_cents)}
                    </td>
                    <td className="py-2 pr-3 font-mono-num">{formatCurrencyBRL(a.final_amount_cents)}</td>
                    <td className="py-2" style={{ color: a.status === "reversed" ? "var(--bad)" : "var(--good)" }}>
                      {a.status === "reversed" ? "Estornada" : "Aplicada"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-lg font-bold flex items-center gap-2">
          <Gift className="w-4 h-4" /> Histórico de recompensas
        </h2>
        {rewards.length === 0 ? (
          <EmptyState
            icon={<Gift className="w-6 h-6" />}
            title="Nenhuma recompensa registrada"
            hint="As recompensas aparecem aqui somente depois que uma indicação é aprovada com pagamento confirmado."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Validade</th>
                  <th className="py-2">Registro</th>
                </tr>
              </thead>
              <tbody>
                {rewards.map((r) => (
                  <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{REWARD_KIND_LABEL[r.kind] ?? r.kind}</td>
                    <td className="py-2 pr-3 font-mono-num">{rewardValueLabel(r)}</td>
                    <td className="py-2 pr-3">
                      {REWARD_STATUS_LABEL[r.status] ?? r.status}
                      {(r.uses_total ?? 1) > 1 || r.period_ends_at ? (
                        <span className="block text-[10px]" style={{ color: "var(--ink-3)" }}>
                          {r.uses_remaining ?? 0} de {r.uses_total ?? 1} aplicação(ões) restante(s)
                          {r.period_ends_at ? ` · até ${formatDateBR(r.period_ends_at)}` : ""}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3">{r.expires_at ? formatDateBR(r.expires_at) : "—"}</td>
                    <td className="py-2">{formatDateBR(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-lg font-bold flex items-center gap-2">
          <Users className="w-4 h-4" /> Histórico de pessoas indicadas
        </h2>
        {referrals.length === 0 ? (
          <EmptyState icon={<Users className="w-6 h-6" />} title="Nenhum indicado ainda" hint="Compartilhe seu link para começar a acompanhar as indicações." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">E-mail do indicado</th>
                  <th className="py-2 pr-3">Plano</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Registro</th>
                  <th className="py-2">Aprovação</th>
                </tr>
              </thead>
              <tbody>
                {referrals.map((r) => {
                  const lc = lifecycleOf(r);
                  const tone = ["approved", "reward_released"].includes(lc)
                    ? "var(--good)"
                    : ["rejected", "cancelled", "refunded"].includes(lc)
                      ? "var(--bad)"
                      : "var(--warn)";
                  return (
                    <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3">{r.referred_email || "—"}</td>
                      <td className="py-2 pr-3">{r.referred_plan_slug || "—"}</td>
                      <td className="py-2 pr-3" style={{ color: tone }}>
                        <span className="inline-flex items-center gap-1">
                          {["approved", "reward_released"].includes(lc) ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : ["rejected", "cancelled", "refunded"].includes(lc) ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {LIFECYCLE_LABEL[lc] ?? lc}
                        </span>
                        {r.fraud_flag ? <span className="block text-[10px]" style={{ color: "var(--bad)" }}>{r.fraud_reason || "Bloqueada por fraude"}</span> : null}
                      </td>
                      <td className="py-2 pr-3">{formatDateBR(r.created_at)}</td>
                      <td className="py-2">{r.approved_at ? formatDateBR(r.approved_at) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
