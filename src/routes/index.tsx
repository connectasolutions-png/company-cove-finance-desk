import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import gsap from "gsap";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  TrendingUp,
  UserPlus,
  Wallet,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useApp } from "../context/AppContext";
import { PixChargeModal } from "../components/PixChargeModal";
import { AnimatedCounter } from "../components/EditorialMotion";
import { DonutChart, MiniBarChart, MiniLineChart, ProgressBar } from "../components/DashboardCharts";
import { DashboardIntelStrip } from "../components/intelligence/DashboardIntelStrip";
import { PixDashboardStrip } from "../components/pix/PixDashboardStrip";
import { OnboardingChecklistCard } from "../components/engagement/OnboardingWizard";
import { PromoNoticeBanner } from "../components/engagement/PromoNoticeBanner";
import type { Charge, Client, FinancialTransaction, Lead, MessageLog } from "../types";
import { isChargeOverdue } from "../utils/finance";
import {
  buildPeriodRange,
  buildPreviousRange,
  buildRecentActivities,
  computeChartSeries,
  computePeriodMetrics,
  computeRulePerformance,
  deltaPercent,
  filterChargesByStatus,
  sumTransactionsInRange,
  type DashboardPeriod,
  type DashboardStatusFilter,
} from "../utils/dashboard";
import {
  isReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
  q,
} from "../utils/motionConfig";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "../utils/validators";
import {
  buildSeoHead,
  faqJsonLd,
  organizationJsonLd,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from "@/lib/seo";
import { FAQ_ITEMS } from "@/components/public/landing/landingData";

const PERIOD_OPTIONS: Array<{ key: DashboardPeriod; label: string }> = [
  { key: "7d", label: "7 dias" },
  { key: "30d", label: "30 dias" },
  { key: "90d", label: "90 dias" },
  { key: "12m", label: "12 meses" },
];

const STATUS_OPTIONS: Array<{ key: DashboardStatusFilter; label: string }> = [
  { key: "all", label: "Todas" },
  { key: "pending", label: "Pendentes" },
  { key: "paid", label: "Pagas" },
  { key: "overdue", label: "Vencidas" },
  { key: "cancelled", label: "Canceladas" },
];

const ACTIVITY_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  payment: CheckCircle2,
  charge_created: FileText,
  overdue: AlertTriangle,
  client_created: UserPlus,
  message_sent: MessageCircle,
  integration_failure: XCircle,
  upcoming_due: CalendarClock,
};

const ACTIVITY_COLOR: Record<string, string> = {
  payment: "var(--good)",
  charge_created: "var(--accent)",
  overdue: "var(--bad)",
  client_created: "var(--accent)",
  message_sent: "var(--good)",
  integration_failure: "var(--bad)",
  upcoming_due: "var(--warn)",
};

const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { notify } = useApp();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [contracts, setContracts] = useState<Array<Record<string, unknown>>>([]);
  const [scheduled, setScheduled] = useState<Array<Record<string, unknown>>>([]);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [period, setPeriod] = useState<DashboardPeriod>("30d");
  const [statusFilter, setStatusFilter] = useState<DashboardStatusFilter>("all");
  const [selectedPixCharge, setSelectedPixCharge] = useState<Charge | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await api.getDashboard();
        setCharges(data.charges);
        setTransactions(data.transactions);
        setLeads(data.leads);
        setClients(data.clients as Client[]);
        setMessages(data.messages);
        setContracts(data.contracts ?? []);
        setScheduled(data.scheduled_messages ?? []);
        setPayments(data.payments ?? []);
      } catch (err) {
        const raw = err instanceof Error ? err.message : "";
        const friendly =
          !raw || /erro interno no servidor/i.test(raw)
            ? "Não foi possível carregar o painel agora. Tente novamente em instantes."
            : raw;
        notify(friendly, "bad");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Etapa 73 — atualiza o painel em tempo real quando cobranças ou pagamentos mudam.
  useRealtimeRefresh(["cf_charges", "cf_charge_payments"], () => void loadData(true));

  useEffect(() => {
    if (loading || isReducedMotion() || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-kpi-card]", {
        y: 16,
        opacity: 0,
        duration: q(MOTION_DURATION.cardEnter),
        stagger: MOTION_STAGGER.card,
        ease: MOTION_EASE.archOut,
        clearProps: "transform,opacity",
      });
      gsap.from("[data-panel]", {
        y: 12,
        opacity: 0,
        duration: q(MOTION_DURATION.rowEnter),
        stagger: 0.05,
        delay: 0.1,
        ease: MOTION_EASE.archOut,
        clearProps: "transform,opacity",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [loading]);

  const range = useMemo(() => buildPeriodRange(period), [period]);
  const prevRange = useMemo(() => buildPreviousRange(range), [range]);

  const scopedCharges = useMemo(() => filterChargesByStatus(charges, statusFilter), [charges, statusFilter]);

  const metrics = useMemo(
    () =>
      computePeriodMetrics({
        charges: scopedCharges,
        clients,
        contracts,
        messages,
        range,
      }),
    [scopedCharges, clients, contracts, messages, range],
  );

  const prevMetrics = useMemo(
    () =>
      computePeriodMetrics({
        charges: scopedCharges,
        clients,
        contracts,
        messages,
        range: prevRange,
      }),
    [scopedCharges, clients, contracts, messages, prevRange],
  );

  const series = useMemo(
    () => computeChartSeries({ charges: scopedCharges, clients, range }),
    [scopedCharges, clients, range],
  );

  const activities = useMemo(
    () => buildRecentActivities({ charges, clients, messages, payments }),
    [charges, clients, messages, payments],
  );

  const rulePerf = useMemo(() => computeRulePerformance(scheduled), [scheduled]);
  const cash = useMemo(() => sumTransactionsInRange(transactions, range), [transactions, range]);
  const activeLeads = leads.filter((l) => l.stage !== "ganho" && l.stage !== "perdido").length;

  const kpis = [
    {
      label: "Total recebido",
      value: metrics.receivedCents,
      prev: prevMetrics.receivedCents,
      format: formatCurrencyBRL,
      icon: ArrowUpRight,
      tone: "var(--good)",
      hint: `${metrics.paidCount} cobrança(s) paga(s)`,
    },
    {
      label: "Em aberto",
      value: metrics.openCents,
      prev: prevMetrics.openCents,
      format: formatCurrencyBRL,
      icon: Clock,
      tone: "var(--warn)",
      hint: `${metrics.pendingPaymentsCount} pagamento(s) pendente(s)`,
    },
    {
      label: "Vencido",
      value: metrics.overdueCents,
      prev: prevMetrics.overdueCents,
      format: formatCurrencyBRL,
      icon: ArrowDownRight,
      tone: "var(--bad)",
      hint: `${metrics.overdueCount} cobrança(s) em atraso`,
    },
    {
      label: "Receita prevista",
      value: metrics.forecastCents,
      prev: prevMetrics.forecastCents,
      format: formatCurrencyBRL,
      icon: TrendingUp,
      tone: "var(--accent)",
      hint: "Recebido + aberto + vencido",
    },
  ];

  const secondaryKpis = [
    { label: "Inadimplência", value: `${metrics.delinquencyRate}%`, hint: "Vencido / (recebido + vencido)" },
    { label: "Taxa de recebimento", value: `${metrics.receiptRatePct}%`, hint: "Recebido / (recebido + vencido)" },
    {
      label: "Clientes inadimplentes",
      value: String(metrics.delinquentClientsCount),
      hint: "Com cobrança vencida no período",
    },
    {
      label: "Próximos 7 dias",
      value: formatCurrencyBRL(metrics.upcomingDueCents),
      hint: `${metrics.upcomingDueCount} vencimento(s) a vencer`,
    },
    { label: "Clientes ativos", value: String(metrics.activeClients), hint: `${clients.length} cadastrados` },
    { label: "Contratos ativos", value: String(metrics.activeContracts), hint: `${contracts.length} no total` },
    { label: "Cobranças do mês", value: String(metrics.monthChargesCount), hint: `${metrics.chargesCount} no período` },
    {
      label: "Mensagens enviadas",
      value: String(metrics.messagesSent),
      hint: `${metrics.messagesFailed} falha(s) no período`,
    },
    { label: "Leads em aberto", value: String(activeLeads), hint: "Pipeline comercial" },
  ];

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="cf-card p-5 h-[118px] animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 cf-card p-6 h-80 animate-pulse" />
          <div className="lg:col-span-4 cf-card p-6 h-80 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="space-y-6">
      {/* Cabeçalho + filtros + atalhos */}
      <section className="cf-card p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="cf-eyebrow">Painel gerencial</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">
              Dashboard financeira
            </h1>
            <p className="text-sm mt-1" style={{ color: "var(--ink-2)" }}>
              Período de {formatDateBR(range.startIso)} a {formatDateBR(range.endIso)} · comparado ao
              período anterior
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate("/clientes")}
              className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Cadastrar cliente
            </button>
            <button
              type="button"
              onClick={() => navigate("/cobrancas")}
              className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Criar cobrança
            </button>
            <button
              type="button"
              onClick={() => navigate("/financeiro")}
              className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Wallet className="w-3.5 h-3.5" />
              Consultar pagamentos
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("cf:open-help-agent"));
                }
              }}
              className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              Ajuda com IA
            </button>
            <button
              type="button"
              onClick={() => void loadData(true)}
              className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
              disabled={refreshing}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Atualizar
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold" style={{ color: "var(--ink-3)" }}>
            Período
          </span>
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setPeriod(opt.key)}
              className={`${period === opt.key ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
            >
              {opt.label}
            </button>
          ))}
          <span className="text-xs font-semibold ml-2" style={{ color: "var(--ink-3)" }}>
            Situação
          </span>
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setStatusFilter(opt.key)}
              className={`${statusFilter === opt.key ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {/* Etapa 49 — avisos promocionais configurados pelo Administrador Geral */}
      <PromoNoticeBanner page="dashboard" />

      {/* Etapa 35 — Checklist de implantação (dados reais) + assistente de configuração */}
      <OnboardingChecklistCard />

      {/* Inteligência financeira (Fase 6) */}
      <DashboardIntelStrip from={range.startIso} to={range.endIso} />

      {/* Fase 52 — indicadores de cobranças e PIX (conciliação automática, taxas e recuperação) */}
      <PixDashboardStrip />

      {/* Indicadores principais */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const delta = deltaPercent(kpi.value, kpi.prev);
          const Icon = kpi.icon;
          return (
            <article key={kpi.label} data-kpi-card className="cf-card p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="cf-eyebrow">{kpi.label}</span>
                <span
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center"
                  style={{ backgroundColor: "var(--card-3)", color: kpi.tone }}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <AnimatedCounter
                value={kpi.value}
                format={kpi.format}
                className="font-display text-2xl font-bold tracking-tight"
                style={{ color: "var(--ink)" }}
              />
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span style={{ color: "var(--ink-2)" }}>{kpi.hint}</span>
                {delta !== null && (
                  <span
                    className="font-mono-num font-semibold px-1.5 py-0.5 rounded"
                    style={{
                      color: delta >= 0 ? "var(--good)" : "var(--bad)",
                      backgroundColor: delta >= 0 ? "var(--good-soft)" : "var(--bad-soft)",
                    }}
                  >
                    {delta >= 0 ? "+" : ""}
                    {delta}%
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Indicadores secundários */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {secondaryKpis.map((item) => (
          <article key={item.label} data-kpi-card className="cf-card p-4">
            <p className="cf-eyebrow">{item.label}</p>
            <p className="font-display text-xl font-bold mt-1.5 font-mono-num">{item.value}</p>
            <p className="text-[11px] mt-1" style={{ color: "var(--ink-3)" }}>
              {item.hint}
            </p>
          </article>
        ))}
      </section>

      {/* Gráficos */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <article data-panel className="lg:col-span-8 cf-card p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-display font-bold text-lg">Recebimentos por período</h2>
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Linha cheia: recebido · Linha tracejada: previsto
              </p>
            </div>
            <span className="text-xs font-mono-num" style={{ color: "var(--ink-2)" }}>
              Caixa: {formatCurrencyBRL(cash.incomeCents)} · Saídas: {formatCurrencyBRL(cash.expenseCents)}
            </span>
          </div>
          <MiniLineChart data={series.received} format={formatCurrencyBRL} height={190} />
        </article>

        <article data-panel className="lg:col-span-4 cf-card p-5">
          <h2 className="font-display font-bold text-lg mb-3">Cobranças por situação</h2>
          <DonutChart
            data={series.statusBreakdown}
            centerValue={String(charges.length)}
            centerLabel="cobranças"
          />
        </article>

        <article data-panel className="lg:col-span-4 cf-card p-5">
          <h2 className="font-display font-bold text-lg mb-1">Evolução da inadimplência</h2>
          <p className="text-xs mb-3" style={{ color: "var(--ink-3)" }}>
            Percentual vencido sobre o total do período
          </p>
          <MiniLineChart
            data={series.delinquency}
            format={(v) => `${v}%`}
            showSecondary={false}
            height={150}
          />
        </article>

        <article data-panel className="lg:col-span-4 cf-card p-5">
          <h2 className="font-display font-bold text-lg mb-3">Receitas mensais</h2>
          <MiniBarChart data={series.monthlyRevenue} format={formatCurrencyBRL} color="var(--good)" />
        </article>

        <article data-panel className="lg:col-span-4 cf-card p-5">
          <h2 className="font-display font-bold text-lg mb-3">Evolução de clientes</h2>
          <MiniBarChart data={series.clientsEvolution} color="var(--accent)" />
        </article>

        <article data-panel className="lg:col-span-5 cf-card p-5">
          <h2 className="font-display font-bold text-lg mb-3">Desempenho da régua de cobrança</h2>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span style={{ color: "var(--ink-2)" }}>Enviadas</span>
                <span className="font-mono-num font-semibold">{rulePerf.sent}</span>
              </div>
              <ProgressBar value={rulePerf.sent} max={Math.max(1, rulePerf.total)} color="var(--good)" />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span style={{ color: "var(--ink-2)" }}>Pendentes</span>
                <span className="font-mono-num font-semibold">{rulePerf.pending}</span>
              </div>
              <ProgressBar value={rulePerf.pending} max={Math.max(1, rulePerf.total)} color="var(--warn)" />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span style={{ color: "var(--ink-2)" }}>Falhas</span>
                <span className="font-mono-num font-semibold">{rulePerf.failed}</span>
              </div>
              <ProgressBar value={rulePerf.failed} max={Math.max(1, rulePerf.total)} color="var(--bad)" />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 text-center">
              <div className="rounded-lg p-2" style={{ backgroundColor: "var(--card-3)" }}>
                <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                  Canceladas
                </p>
                <p className="font-mono-num font-bold">{rulePerf.cancelled}</p>
              </div>
              <div className="rounded-lg p-2" style={{ backgroundColor: "var(--card-3)" }}>
                <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                  Ignoradas
                </p>
                <p className="font-mono-num font-bold">{rulePerf.skipped}</p>
              </div>
              <div className="rounded-lg p-2" style={{ backgroundColor: "var(--card-3)" }}>
                <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                  Total
                </p>
                <p className="font-mono-num font-bold">{rulePerf.total}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate("/mensagens")}
              className="cf-btn-secondary w-full px-3 py-2 text-xs inline-flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Configurar régua e mensagens
            </button>
          </div>
        </article>

        <article data-panel className="lg:col-span-7 cf-card p-5">
          <h2 className="font-display font-bold text-lg mb-3">Atividades recentes</h2>
          <div className="space-y-2 max-h-[330px] overflow-y-auto pr-1">
            {activities.length === 0 && (
              <p className="text-sm" style={{ color: "var(--ink-3)" }}>
                Nenhuma atividade registrada ainda.
              </p>
            )}
            {activities.map((act) => {
              const Icon = ACTIVITY_ICON[act.kind] ?? FileText;
              const color = ACTIVITY_COLOR[act.kind] ?? "var(--accent)";
              return (
                <div
                  key={act.id}
                  className="flex items-start gap-3 rounded-lg p-2.5"
                  style={{ backgroundColor: "var(--card-3)" }}
                >
                  <span
                    className="w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: "var(--card)", color }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">{act.title}</p>
                    <p className="text-xs truncate" style={{ color: "var(--ink-2)" }}>
                      {act.detail}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {act.amountCents !== undefined && (
                      <p className="text-xs font-mono-num font-semibold">
                        {formatCurrencyBRL(act.amountCents)}
                      </p>
                    )}
                    <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                      {formatDateTimeBR(act.dateIso)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {/* Cobranças recentes */}
      <section data-panel className="cf-card p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display font-bold text-lg">Cobranças recentes</h2>
          <button
            type="button"
            onClick={() => navigate("/cobrancas")}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <CreditCard className="w-3.5 h-3.5" />
            Ver todas
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs" style={{ color: "var(--ink-3)" }}>
                <th className="pb-2 pr-3">Cliente</th>
                <th className="pb-2 pr-3">Cobrança</th>
                <th className="pb-2 pr-3">Vencimento</th>
                <th className="pb-2 pr-3 text-right">Valor</th>
                <th className="pb-2 pr-3">Situação</th>
                <th className="pb-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {charges.slice(0, 6).map((ch) => {
                const overdue = isChargeOverdue(ch);
                const label =
                  ch.status === "paid"
                    ? "Pago"
                    : ch.status === "cancelled"
                      ? "Cancelado"
                      : overdue
                        ? "Vencido"
                        : "Pendente";
                const color =
                  ch.status === "paid"
                    ? "var(--good)"
                    : ch.status === "cancelled"
                      ? "var(--ink-3)"
                      : overdue
                        ? "var(--bad)"
                        : "var(--warn)";
                return (
                  <tr key={ch.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3 font-medium truncate max-w-[180px]">
                      {ch.cf_clients?.name ?? "Cliente"}
                    </td>
                    <td className="py-2 pr-3 truncate max-w-[220px]">
                      {ch.title} <span className="font-mono-num text-xs">#{ch.charge_code}</span>
                    </td>
                    <td className="py-2 pr-3 font-mono-num text-xs">{formatDateBR(ch.due_date)}</td>
                    <td className="py-2 pr-3 text-right font-mono-num font-semibold">
                      {formatCurrencyBRL(ch.amount_cents)}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className="text-xs font-semibold px-2 py-0.5 rounded-full"
                        style={{ color, backgroundColor: "var(--card-3)" }}
                      >
                        {label}
                      </span>
                    </td>
                    <td className="py-2 text-right">
                      {ch.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => setSelectedPixCharge(ch)}
                          className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Cobrar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {charges.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm" style={{ color: "var(--ink-3)" }}>
                    Nenhuma cobrança cadastrada ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <PixChargeModal
        charge={selectedPixCharge}
        open={Boolean(selectedPixCharge)}
        onClose={() => setSelectedPixCharge(null)}
        onUpdated={(updated) => {
          setCharges((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
          setSelectedPixCharge(updated);
        }}
      />
    </div>
  );
};

export const Route = createFileRoute("/")({
  ssr: false,
  head: () =>
    buildSeoHead({
      title: "Sistema de cobrança PIX, gestão financeira e automação",
      description:
        "Do vencimento ao recebimento: organize clientes, cobranças PIX, régua automática no WhatsApp, financeiro, contratos, portal do cliente e inteligência financeira com IA no Connect Finance.",
      // SEO — "/" é a página de vendas pública (visitante) e o painel (logado).
      // O canonical aponta para /vendas para não competir com a página de vendas no Google.
      path: "/vendas",
      keywords: [
        "sistema de cobrança",
        "cobrança PIX",
        "gestão financeira",
        "automação de cobrança",
        "controle de inadimplência",
        "portal do cliente",
      ],
      jsonLd: [
        organizationJsonLd(),
        websiteJsonLd(),
        softwareApplicationJsonLd(),
        faqJsonLd(FAQ_ITEMS),
      ],
    }),
  component: DashboardPage,
});
