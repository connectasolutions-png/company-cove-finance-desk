import { useCallback, useEffect, useState } from "react";
import { BarChart3, RefreshCw, Save, Settings2, ShieldAlert } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type SmartCollectionIntel, type SmartCollectionReports, type SmartCollectionSettings } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const CLASS_COLOR: Record<string, string> = {
  critical: "var(--bad)",
  high: "var(--warn)",
  attention: "var(--info)",
  mild: "var(--ink-2)",
  current: "var(--good)",
};

export function SmartCollectionPanel() {
  const { notify } = useApp();
  const [intel, setIntel] = useState<SmartCollectionIntel | null>(null);
  const [reports, setReports] = useState<SmartCollectionReports | null>(null);
  const [settings, setSettings] = useState<SmartCollectionSettings | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"intelligence" | "reports" | "settings">("intelligence");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [i, r] = await Promise.all([advancedApi.smartCollection.intelligence(), advancedApi.smartCollection.reports()]);
      setIntel(i);
      setReports(r);
      setSettings(i.settings);
      try {
        const s = await advancedApi.smartCollection.settings();
        setCanManage(true);
        setSettings(s.settings);
      } catch {
        setCanManage(false);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar cobrança inteligente.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveSettings() {
    if (!settings) return;
    setSaving(true);
    try {
      await advancedApi.smartCollection.saveSettings(settings);
      notify("Configurações de cobrança salvas.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar configurações.", "bad");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !intel) return <div className="cf-card p-6 h-64 animate-pulse" />;
  if (!intel) return <EmptyState title="Não foi possível carregar a cobrança inteligente." />;

  return (
    <div className="space-y-4">
      <div className="cf-card p-2 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setTab("intelligence")} className={tab === "intelligence" ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}>
          Priorização
        </button>
        <button type="button" onClick={() => setTab("reports")} className={tab === "reports" ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}>
          Indicadores
        </button>
        {canManage ? (
          <button type="button" onClick={() => setTab("settings")} className={tab === "settings" ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}>
            Configuração da régua
          </button>
        ) : null}
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 ml-auto">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {tab === "intelligence" ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Total em aberto" value={formatCurrencyBRL(intel.summary.total_open_cents)} />
            <StatCard label="Crítico" value={formatCurrencyBRL(intel.summary.by_classification["critical"]?.cents ?? 0)} tone="bad" hint={`${intel.summary.by_classification["critical"]?.count ?? 0} cobranças`} />
            <StatCard label="Alto" value={formatCurrencyBRL(intel.summary.by_classification["high"]?.cents ?? 0)} tone="warn" hint={`${intel.summary.by_classification["high"]?.count ?? 0} cobranças`} />
            <StatCard label="Atenção" value={formatCurrencyBRL(intel.summary.by_classification["attention"]?.cents ?? 0)} tone="info" hint={`${intel.summary.by_classification["attention"]?.count ?? 0} cobranças`} />
          </div>
          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Cobranças priorizadas</h2>
            {intel.items.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma cobrança em aberto.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr style={{ color: "var(--ink-3)" }}>
                      <th className="text-left py-1.5">Cliente</th>
                      <th className="text-left py-1.5">Cobrança</th>
                      <th className="text-right py-1.5">Vencimento</th>
                      <th className="text-right py-1.5">Atraso</th>
                      <th className="text-right py-1.5">Em aberto</th>
                      <th className="text-right py-1.5">Classificação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {intel.items.slice(0, 60).map((it) => (
                      <tr key={it.charge_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1.5">{it.client_name}</td>
                        <td className="py-1.5">{it.title || it.charge_code}</td>
                        <td className="py-1.5 text-right">{it.due_date}</td>
                        <td className="py-1.5 text-right">{it.days_overdue}d</td>
                        <td className="py-1.5 text-right font-mono-num">{formatCurrencyBRL(it.open_cents)}</td>
                        <td className="py-1.5 text-right font-semibold" style={{ color: CLASS_COLOR[it.classification] ?? "var(--ink)" }}>
                          {it.classification_label}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {tab === "reports" && reports ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Total vencido" value={formatCurrencyBRL(reports.total_overdue_cents)} tone="bad" />
            <StatCard label="Total recuperado" value={formatCurrencyBRL(reports.total_recovered_cents)} tone="good" />
            <StatCard label="Taxa de recuperação" value={`${reports.recovery_rate_pct}%`} />
            <StatCard label="Acordos realizados" value={String(reports.agreements_total)} hint={`${reports.agreements_fulfilled} cumpridos`} />
          </div>
          <section className="cf-card p-5 space-y-2">
            <h2 className="font-display text-base font-bold flex items-center gap-2"><BarChart3 className="w-4 h-4" /> Desempenho por canal</h2>
            {Object.keys(reports.by_channel).length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma tentativa registrada ainda.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {Object.entries(reports.by_channel).map(([ch, v]) => (
                  <li key={ch} className="flex justify-between gap-2">
                    <span className="capitalize">{ch}</span>
                    <span>{v.attempts} tentativas · {formatCurrencyBRL(v.recovered_cents)} recuperados</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>{reports.note}</p>
          </section>
        </>
      ) : null}

      {tab === "settings" && settings && canManage ? (
        <section className="cf-card p-5 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2"><Settings2 className="w-4 h-4" /> Configuração da cobrança inteligente</h2>
          <p className="text-xs flex items-center gap-1.5" style={{ color: "var(--ink-2)" }}>
            <ShieldAlert className="w-3.5 h-3.5" /> Área exclusiva do administrador principal e do proprietário White Label.
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Atenção a partir de (dias)</span>
              <input type="number" min={1} max={60} className="cf-input w-full px-2 py-1.5" value={settings.classification.attention_days}
                onChange={(e) => setSettings({ ...settings, classification: { ...settings.classification, attention_days: Number(e.target.value) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Alto risco a partir de (dias)</span>
              <input type="number" min={1} max={120} className="cf-input w-full px-2 py-1.5" value={settings.classification.high_days}
                onChange={(e) => setSettings({ ...settings, classification: { ...settings.classification, high_days: Number(e.target.value) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Crítico a partir de (dias)</span>
              <input type="number" min={1} max={240} className="cf-input w-full px-2 py-1.5" value={settings.classification.critical_days}
                onChange={(e) => setSettings({ ...settings, classification: { ...settings.classification, critical_days: Number(e.target.value) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Avisos após vencimento (dias, separados por vírgula)</span>
              <input className="cf-input w-full px-2 py-1.5" value={settings.dunning.after_due_days.join(",")}
                onChange={(e) => setSettings({ ...settings, dunning: { ...settings.dunning, after_due_days: e.target.value.split(",").map((n) => Number(n.trim())).filter((n) => Number.isFinite(n)) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Avisos antes do vencimento (dias)</span>
              <input className="cf-input w-full px-2 py-1.5" value={settings.dunning.before_due_days.join(",")}
                onChange={(e) => setSettings({ ...settings, dunning: { ...settings.dunning, before_due_days: e.target.value.split(",").map((n) => Number(n.trim())).filter((n) => Number.isFinite(n)) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Máximo de tentativas por cobrança</span>
              <input type="number" min={1} max={20} className="cf-input w-full px-2 py-1.5" value={settings.dunning.max_attempts_per_charge}
                onChange={(e) => setSettings({ ...settings, dunning: { ...settings.dunning, max_attempts_per_charge: Number(e.target.value) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Desconto máximo autorizado (%)</span>
              <input type="number" min={0} max={100} className="cf-input w-full px-2 py-1.5" value={settings.negotiation.max_discount_pct}
                onChange={(e) => setSettings({ ...settings, negotiation: { ...settings.negotiation, max_discount_pct: Number(e.target.value) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Máximo de parcelas</span>
              <input type="number" min={1} max={24} className="cf-input w-full px-2 py-1.5" value={settings.negotiation.max_installments}
                onChange={(e) => setSettings({ ...settings, negotiation: { ...settings.negotiation, max_installments: Number(e.target.value) } })} />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-3)" }}>Parcela mínima (R$)</span>
              <input type="number" min={0} className="cf-input w-full px-2 py-1.5" value={settings.negotiation.min_installment_cents / 100}
                onChange={(e) => setSettings({ ...settings, negotiation: { ...settings.negotiation, min_installment_cents: Math.round(Number(e.target.value) * 100) } })} />
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.channels.whatsapp} onChange={(e) => setSettings({ ...settings, channels: { ...settings.channels, whatsapp: e.target.checked } })} /> WhatsApp
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.channels.email} onChange={(e) => setSettings({ ...settings, channels: { ...settings.channels, email: e.target.checked } })} /> E-mail
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.dunning.respect_opt_out} onChange={(e) => setSettings({ ...settings, dunning: { ...settings.dunning, respect_opt_out: e.target.checked } })} /> Respeitar opt-out
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={settings.negotiation.allow_ai_discount} onChange={(e) => setSettings({ ...settings, negotiation: { ...settings.negotiation, allow_ai_discount: e.target.checked } })} /> Permitir desconto por IA (dentro do limite)
            </label>
          </div>
          <button type="button" disabled={saving} onClick={() => void saveSettings()} className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
            <Save className="w-3.5 h-3.5" /> {saving ? "Salvando…" : "Salvar configurações"}
          </button>
        </section>
      ) : null}
    </div>
  );
}
