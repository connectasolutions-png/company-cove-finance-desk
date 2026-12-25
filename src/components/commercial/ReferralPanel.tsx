import React, { useCallback, useEffect, useState } from "react";
import { Copy, Gift, Link2, RefreshCw, ShieldAlert, Users } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commercialApi, type CommercialOverview } from "@/services/commercial";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

const STATUS_LABEL: Record<string, string> = {
  registered: "Cadastrado",
  checkout_started: "Checkout iniciado",
  converted: "Convertido",
  expired: "Expirado",
  blocked: "Bloqueado",
};

const BENEFIT_LABEL: Record<string, string> = {
  credit: "Crédito",
  commission: "Comissão",
  discount_days: "Dias de desconto",
  manual: "Manual",
};

const BENEFIT_STATUS: Record<string, string> = {
  pending: "Pendente de aprovação",
  approved: "Aprovado",
  applied: "Aplicado",
  cancelled: "Cancelado",
};

export const ReferralPanel: React.FC = () => {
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

  async function toggleCode(active: boolean) {
    setBusy(true);
    try {
      await commercialApi.ensureReferralCode(active);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível atualizar o código.", "bad");
    } finally {
      setBusy(false);
    }
  }

  function copyLink() {
    if (!data?.referral_code || typeof window === "undefined") return;
    const link = `${window.location.origin}/cadastro?ref=${data.referral_code}`;
    navigator.clipboard?.writeText(link).then(
      () => notify("Link de indicação copiado.", "good"),
      () => notify("Não foi possível copiar o link.", "bad"),
    );
  }

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Carregando programa de indicação...</p>;
  }
  if (!data) return null;

  const link = data.referral_code && typeof window !== "undefined" ? `${window.location.origin}/cadastro?ref=${data.referral_code}` : "";

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-4 gap-3">
        <StatCard label="Indicados" value={String(data.referral_stats.total)} hint="Cadastros com seu código" />
        <StatCard label="Convertidos" value={String(data.referral_stats.converted)} tone="good" hint="Assinaturas pagas" />
        <StatCard label="Conversão" value={`${data.referral_stats.conversion_pct}%`} tone="info" hint="Indicados que viraram clientes" />
        <StatCard label="Bloqueados (fraude)" value={String(data.referral_stats.blocked)} tone={data.referral_stats.blocked > 0 ? "warn" : "default"} hint="Autoindicação ou duplicidade" />
      </div>

      <section className="cf-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4" />
          <h2 className="font-display text-lg font-bold">Seu link exclusivo de indicação</h2>
        </div>
        {!data.referral_code ? (
          <div className="space-y-3">
            <p className="text-sm" style={{ color: "var(--ink-2)" }}>
              Gere o código exclusivo da sua empresa para compartilhar com outros negócios. Cada indicado que
              assinar um plano fica registrado no seu histórico.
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
              <button
                type="button"
                onClick={() => toggleCode(!data.referral_active)}
                disabled={busy}
                className="cf-btn-secondary px-3 py-1.5 text-xs"
              >
                {data.referral_active ? "Pausar código" : "Reativar código"}
              </button>
            </div>
            <p className="text-xs break-all" style={{ color: "var(--ink-3)" }}>{link}</p>
          </>
        )}
        <div className="rounded-lg p-3 text-xs space-y-1" style={{ backgroundColor: "var(--card-2)", color: "var(--ink-2)" }}>
          <p className="font-semibold flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" /> Regras do programa
          </p>
          <p>
            {data.settings.referralProgramEnabled
              ? `Programa ativo: comissão de ${data.settings.referralCommissionPct}% sobre o pagamento convertido, benefício de ${formatCurrencyBRL(data.settings.referralBenefitCents)} e ${data.settings.referralBenefitDays} dias de desconto (sujeitos à aprovação).`
              : "Benefícios e comissões estão desativados até a aprovação das regras comerciais pela Central Administrativa. As indicações continuam sendo registradas normalmente."}
          </p>
          <p>Não é permitida autoindicação (mesma empresa ou mesmo e-mail) nem indicar o mesmo e-mail duas vezes com o mesmo código.</p>
          {data.settings.referralRules ? <p>{data.settings.referralRules}</p> : null}
        </div>
      </section>

      <section className="cf-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Users className="w-4 h-4" /> Indicados
          </h2>
          <button type="button" onClick={load} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
        {data.referrals.length === 0 ? (
          <EmptyState icon={<Users className="w-6 h-6" />} title="Nenhum indicado ainda" hint="Compartilhe seu link para começar a acompanhar conversões." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">E-mail do indicado</th>
                  <th className="py-2 pr-3">Código</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Registro</th>
                  <th className="py-2">Conversão</th>
                </tr>
              </thead>
              <tbody>
                {data.referrals.map((r) => (
                  <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{r.referred_email || "—"}</td>
                    <td className="py-2 pr-3 font-mono">{r.referral_code}</td>
                    <td className="py-2 pr-3">
                      {STATUS_LABEL[r.status] ?? r.status}
                      {r.fraud_flag ? <span style={{ color: "var(--bad)" }}> · {r.fraud_reason || "fraude"}</span> : null}
                    </td>
                    <td className="py-2 pr-3">{formatDateBR(r.created_at)}</td>
                    <td className="py-2">{r.converted_at ? formatDateBR(r.converted_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-lg font-bold">Histórico de benefícios</h2>
        {data.benefits.length === 0 ? (
          <EmptyState icon={<Gift className="w-6 h-6" />} title="Nenhum benefício registrado" hint="Benefícios aparecem quando uma indicação é convertida e o programa está ativo." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Dias</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Data</th>
                </tr>
              </thead>
              <tbody>
                {data.benefits.map((b) => (
                  <tr key={b.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{BENEFIT_LABEL[b.kind] ?? b.kind}</td>
                    <td className="py-2 pr-3">{formatCurrencyBRL(b.amount_cents)}</td>
                    <td className="py-2 pr-3">{b.days || "—"}</td>
                    <td className="py-2 pr-3">{BENEFIT_STATUS[b.status] ?? b.status}</td>
                    <td className="py-2">{formatDateBR(b.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
