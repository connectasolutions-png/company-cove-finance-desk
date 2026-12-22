import { createFileRoute } from "@tanstack/react-router";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import gsap from "gsap";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CreditCard,
  Plus,
  QrCode,
  Send,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { PixChargeModal } from "../components/PixChargeModal";
import { AnimatedCounter, EditorialAreaChart, Sparkline } from "../components/EditorialMotion";
import type { Appointment, Charge, FinancialTransaction, Lead } from "../types";
import { computeDashboardMetrics, computeMonthlyCashflow, isChargeOverdue } from "../utils/finance";
import {
  isReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
  q,
} from "../utils/motionConfig";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "../utils/validators";

const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { notify } = useApp();
  const [loading, setLoading] = useState(true);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clientsCount, setClientsCount] = useState(0);
  const [messagesCount, setMessagesCount] = useState(0);
  const [selectedPixCharge, setSelectedPixCharge] = useState<Charge | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await api.getDashboard();
        if (!active) return;
        setCharges(data.charges);
        setTransactions(data.transactions);
        setLeads(data.leads);
        setAppointments(data.appointments);
        setClientsCount(data.clients.length);
        setMessagesCount(data.messages.length);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Erro ao carregar painel.", "bad");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [notify]);

  useLayoutEffect(() => {
    if (loading || isReducedMotion() || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-kpi-card]", {
        y: 18,
        opacity: 0,
        duration: q(MOTION_DURATION.cardEnter),
        stagger: MOTION_STAGGER.card,
        ease: MOTION_EASE.archOut,
        clearProps: "transform,opacity",
      });
      gsap.from("[data-table-row]", {
        y: 10,
        opacity: 0,
        duration: q(MOTION_DURATION.rowEnter),
        stagger: MOTION_STAGGER.row,
        delay: 0.14,
        ease: MOTION_EASE.archOut,
        clearProps: "transform,opacity",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [loading]);

  const metrics = computeDashboardMetrics({ charges, transactions, leads });
  const cashflow = computeMonthlyCashflow(transactions, 6);
  const incomeSeries = cashflow.map((c) => c.incomeCents);
  const expenseSeries = cashflow.map((c) => c.expenseCents);
  const netSeries = cashflow.map((c) => Math.max(0, c.netCents));
  const pendingSeries = cashflow.map((c, idx) =>
    Math.max(0, Math.round(metrics.pendingCents * (0.65 + idx * 0.07))),
  );

  const statusMeta = (ch: Charge) => {
    if (ch.status === "paid")
      return { label: "Pago", color: "var(--good)", bg: "var(--good-soft)" };
    if (isChargeOverdue(ch))
      return { label: "Vencido", color: "var(--bad)", bg: "var(--bad-soft)" };
    if (ch.status === "cancelled")
      return { label: "Cancelado", color: "var(--ink-3)", bg: "var(--card-3)" };
    return { label: "Pendente", color: "var(--warn)", bg: "var(--warn-soft)" };
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 cf-card-noir p-6 h-56 animate-pulse" />
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="cf-card p-5 h-[104px] animate-pulse" />
            ))}
          </div>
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
      {/* =====================================================================
          HERO BENTO ASSIMÉTRICO — 1 Card Protagonista Noir + 4 Tiles Tintados
         ===================================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Protagonist Noir Hero Card (.cf-card-noir) */}
        <article
          data-kpi-card
          className="lg:col-span-5 cf-card-noir p-6 flex flex-col justify-between gap-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="cf-eyebrow" style={{ color: "rgba(244,244,240,0.58)" }}>
                Saldo Líquido · Caixa Consolidado
              </p>
              <div className="mt-2.5">
                <AnimatedCounter
                  value={metrics.netBalanceCents}
                  format={formatCurrencyBRL}
                  className="font-display text-[32px] sm:text-[38px] font-bold tracking-[-0.03em] leading-none"
                  style={{ color: "#ffffff" }}
                />
              </div>
            </div>
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
              style={{ backgroundColor: "var(--lime)", color: "var(--lime-ink)" }}
            >
              <Sparkles className="w-3 h-3" />
              {metrics.pixConversionRate}% PIX
            </span>
          </div>

          <div
            className="grid grid-cols-2 gap-3 pt-4 border-t"
            style={{ borderColor: "var(--noir-line)" }}
          >
            <div>
              <p className="text-[11px]" style={{ color: "rgba(244,244,240,0.56)" }}>
                Carteira Ativa
              </p>
              <p className="font-mono-num text-sm font-semibold mt-0.5 text-white">
                {clientsCount} cliente(s) · {messagesCount} envio(s)
              </p>
            </div>
            <div className="flex items-end justify-end">
              <button
                type="button"
                onClick={() => navigate("/cobrancas")}
                className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Emitir PIX
              </button>
            </div>
          </div>
        </article>

        {/* 4 Tinted Pastel / Jewel KPI Tiles (2x2 Grid) */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <article
            data-kpi-card
            className="cf-kpi-tile cf-kpi-tile--2 p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="cf-eyebrow">Recebido em Cobranças</span>
              <span
                className="w-7 h-7 rounded-full inline-flex items-center justify-center"
                style={{ backgroundColor: "var(--tile-pill)", color: "var(--good)" }}
              >
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <AnimatedCounter
                  value={metrics.receivedCents}
                  format={formatCurrencyBRL}
                  className="font-display text-2xl font-bold tracking-tight"
                  style={{ color: "var(--ink)" }}
                />
                <p className="text-[11.5px] mt-1" style={{ color: "var(--ink-2)" }}>
                  Conversão de{" "}
                  <strong className="font-mono-num">{metrics.pixConversionRate}%</strong>
                </p>
              </div>
              <Sparkline points={incomeSeries} color="var(--good)" />
            </div>
          </article>

          <article
            data-kpi-card
            className="cf-kpi-tile cf-kpi-tile--4 p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="cf-eyebrow">A Receber · Em Aberto</span>
              <span
                className="w-7 h-7 rounded-full inline-flex items-center justify-center"
                style={{ backgroundColor: "var(--tile-pill)", color: "var(--info)" }}
              >
                <CreditCard className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <AnimatedCounter
                  value={metrics.pendingCents}
                  format={formatCurrencyBRL}
                  className="font-display text-2xl font-bold tracking-tight"
                  style={{ color: "var(--ink)" }}
                />
                <p className="text-[11.5px] mt-1" style={{ color: "var(--ink-2)" }}>
                  {clientsCount} clientes ativos
                </p>
              </div>
              <Sparkline points={pendingSeries} color="var(--info)" />
            </div>
          </article>

          <article
            data-kpi-card
            className="cf-kpi-tile cf-kpi-tile--1 p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="cf-eyebrow">Cobranças Vencidas</span>
              <span
                className="w-7 h-7 rounded-full inline-flex items-center justify-center"
                style={{ backgroundColor: "var(--tile-pill)", color: "var(--bad)" }}
              >
                <ArrowDownRight className="w-4 h-4" />
              </span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <AnimatedCounter
                  value={metrics.overdueCents}
                  format={formatCurrencyBRL}
                  className="font-display text-2xl font-bold tracking-tight"
                  style={{ color: metrics.overdueCents > 0 ? "var(--bad)" : "var(--ink)" }}
                />
                <p className="text-[11.5px] mt-1" style={{ color: "var(--ink-2)" }}>
                  {metrics.overdueCount} fatura(s) em atraso
                </p>
              </div>
              <Sparkline points={expenseSeries} color="var(--bad)" />
            </div>
          </article>

          <article
            data-kpi-card
            className="cf-kpi-tile cf-kpi-tile--3 p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="cf-eyebrow">Pipeline CRM</span>
              <span
                className="w-7 h-7 rounded-full inline-flex items-center justify-center"
                style={{ backgroundColor: "var(--tile-pill)", color: "var(--warn)" }}
              >
                <TrendingUp className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <AnimatedCounter
                  value={metrics.pipelineValueCents}
                  format={formatCurrencyBRL}
                  className="font-display text-2xl font-bold tracking-tight"
                  style={{ color: "var(--ink)" }}
                />
                <p className="text-[11.5px] mt-1" style={{ color: "var(--ink-2)" }}>
                  {metrics.activeLeadsCount} oportunidade(s) ativas
                </p>
              </div>
              <Sparkline points={netSeries} color="var(--warn)" />
            </div>
          </article>
        </div>
      </section>

      {/* =====================================================================
          FLUXO DE CAIXA (SVG AREA CHART EDITORIAL) + PRÓXIMOS RETORNOS
         ===================================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div
          data-kpi-card
          className="lg:col-span-8 cf-card p-5 sm:p-6 flex flex-col justify-between"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <p className="cf-eyebrow">Análise Financeira · 6 Meses</p>
              <h2 className="font-display text-base font-bold mt-1">
                Fluxo de Caixa · Entradas e Saídas
              </h2>
            </div>
            <div className="flex items-center gap-4 text-xs" style={{ color: "var(--ink-2)" }}>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: "var(--good)" }}
                />
                Entradas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-0.5 inline-block border-t-2 border-dashed"
                  style={{ borderColor: "var(--accent)" }}
                />
                Saídas
              </span>
              <button
                type="button"
                onClick={() => navigate("/financeiro")}
                className="font-semibold inline-flex items-center gap-1 hover:underline"
                style={{ color: "var(--accent)" }}
              >
                Relatórios <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <EditorialAreaChart data={cashflow} />
        </div>

        {/* Próximos Retornos & Agenda */}
        <div
          data-kpi-card
          className="lg:col-span-4 cf-card p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="cf-eyebrow">Agenda Operacional</p>
              <h2 className="font-display text-base font-bold mt-1">Próximos Retornos</h2>
            </div>
            <button
              type="button"
              onClick={() => navigate("/agenda")}
              className="text-xs font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Ver agenda
            </button>
          </div>

          <div className="space-y-2.5 flex-1">
            {appointments.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhum compromisso agendado.
              </div>
            ) : (
              appointments.slice(0, 4).map((ap) => (
                <div key={ap.id} className="cf-card-subtle p-3 transition-colors">
                  <div
                    className="flex items-center justify-between gap-2 text-[11px] font-mono-num"
                    style={{ color: "var(--ink-3)" }}
                  >
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="w-3 h-3" />
                      {formatDateTimeBR(ap.scheduled_at)}
                    </span>
                    <span
                      className="capitalize px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}
                    >
                      {ap.type}
                    </span>
                  </div>
                  <p
                    className="text-sm font-semibold mt-1.5 truncate"
                    style={{ color: "var(--ink)" }}
                  >
                    {ap.title}
                  </p>
                  <p className="text-xs mt-0.5 truncate" style={{ color: "var(--ink-3)" }}>
                    {ap.cf_leads?.name || ap.cf_clients?.name || ap.location || "Sem vínculo"}
                  </p>
                </div>
              ))
            )}
          </div>

          <div
            className="pt-3 border-t flex items-center justify-between text-xs"
            style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
          >
            <span>
              Disparos WhatsApp:{" "}
              <strong className="font-mono-num" style={{ color: "var(--ink)" }}>
                {messagesCount}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => navigate("/automacao")}
              className="font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Central IA
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          COBRANÇAS RECENTES & PIX — Tabela Editorial com Status Pills
         ===================================================================== */}
      <section data-kpi-card className="cf-card overflow-hidden">
        <div
          className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: "var(--line)" }}
        >
          <div>
            <p className="cf-eyebrow">Recebimentos em Tempo Real</p>
            <h2 className="font-display text-base font-bold mt-1">Cobranças Recentes & PIX</h2>
          </div>
          <button
            type="button"
            onClick={() => navigate("/cobrancas")}
            className="cf-btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5"
          >
            Gerenciar todas <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr
                className="border-b cf-eyebrow"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
              >
                <th className="py-3 px-5">Cobrança</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Vencimento</th>
                <th className="py-3 px-4 text-right">Valor</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {charges.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-sm"
                    style={{ color: "var(--ink-3)" }}
                  >
                    Nenhuma cobrança cadastrada ainda.
                  </td>
                </tr>
              ) : (
                charges.slice(0, MOTION_STAGGER.maxTableRows).map((ch) => {
                  const st = statusMeta(ch);
                  const hasPix = Boolean(ch.pix_qr_code || ch.pix_qr_code_base64);
                  const pixExpired =
                    Boolean(ch.pix_expires_at) &&
                    new Date(ch.pix_expires_at!).getTime() <= Date.now();
                  const hasValidPix = hasPix && !pixExpired;

                  return (
                    <tr
                      key={ch.id}
                      data-table-row
                      className="border-b last:border-b-0 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.025]"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <td className="py-3.5 px-5">
                        <p className="text-sm font-semibold">{ch.title}</p>
                        <p className="text-xs font-mono-num" style={{ color: "var(--ink-3)" }}>
                          #{ch.charge_code} · {ch.whatsapp_send_count} envio(s) WhatsApp
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-sm" style={{ color: "var(--ink-2)" }}>
                        {ch.cf_clients?.name ?? "—"}
                      </td>
                      <td
                        className="py-3.5 px-4 text-xs font-mono-num"
                        style={{ color: "var(--ink-2)" }}
                      >
                        {formatDateBR(ch.due_date)}
                      </td>
                      <td className="py-3.5 px-4 text-sm font-mono-num font-semibold text-right">
                        {formatCurrencyBRL(ch.amount_cents)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className="cf-status-pill"
                          style={{ backgroundColor: st.bg, color: st.color }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: st.color }}
                          />
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedPixCharge(ch)}
                            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            {hasValidPix ? "Ver PIX" : "Gerar PIX"}
                          </button>
                          {ch.status !== "paid" && hasValidPix && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await api.sendChargePixWhatsApp(ch.id);
                                  if (res.mediaSent === false && res.mediaError) {
                                    notify(
                                      `Texto PIX enviado, mas a imagem do QR Code falhou: ${String(res.mediaError)}`,
                                      "warn",
                                    );
                                  } else {
                                    notify(
                                      `QR Code e chave PIX #${ch.charge_code} enviados no WhatsApp!`,
                                      "good",
                                    );
                                  }
                                } catch (err) {
                                  notify(
                                    err instanceof Error ? err.message : "Erro ao enviar.",
                                    "bad",
                                  );
                                }
                              }}
                              aria-label={`Enviar cobrança ${ch.charge_code} no WhatsApp`}
                              className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Cobrar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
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
  head: () => ({
    meta: [
      { title: "Connect Finance | Sua gestão financeira automatizada" },
      {
        name: "description",
        content:
          "Do vencimento ao recebimento: organize clientes, cobranças PIX, financeiro, CRM e agenda com Connect Finance.",
      },
      { property: "og:title", content: "Connect Finance | Sua gestão financeira automatizada" },
      {
        property: "og:description",
        content: "Sua gestão financeira automatizada. Do vencimento ao recebimento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardPage,
});
