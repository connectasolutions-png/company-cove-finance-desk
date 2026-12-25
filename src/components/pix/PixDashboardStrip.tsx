import React, { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, QrCode, RefreshCw, ShieldAlert } from "lucide-react";
import { api, type PixDashboardPayload } from "@/services/api";
import { formatCurrencyBRL } from "@/utils/validators";

/**
 * Fase 52 — indicadores de cobranças e PIX integrados ao dashboard existente.
 * Não cria painel independente: respeita o layout, o tema e a navegação atuais.
 */
export const PixDashboardStrip: React.FC = () => {
  const [data, setData] = useState<PixDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api
      .getPixDashboard()
      .then((res) => {
        if (alive) setData(res);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (loading) {
    return <div className="cf-card p-5 h-[104px] animate-pulse" />;
  }
  if (!data) return null;
  const t = data.totals;

  const items: Array<{ label: string; value: string; hint: string; tone: string }> = [
    {
      label: "PIX emitidos",
      value: String(t.pix_issued),
      hint: `${t.paid_count} pago(s) · ${t.pending_count} pendente(s)`,
      tone: "var(--ink)",
    },
    {
      label: "Recebido via PIX",
      value: formatCurrencyBRL(t.paid_cents),
      hint: `Líquido PSP ${formatCurrencyBRL(t.net_psp_cents)}`,
      tone: "var(--good)",
    },
    {
      label: "Recuperados automaticamente",
      value: String(t.recovered_automatically),
      hint: `${t.confirmed_by_reconciliation} confirmados pela conciliação`,
      tone: "var(--info)",
    },
    {
      label: "Inconsistências",
      value: String(t.inconsistent_count),
      hint: `Conciliação ${t.reconciliation_success_rate}% · ${t.open_alerts} alerta(s)`,
      tone: t.inconsistent_count > 0 ? "var(--bad)" : "var(--ink)",
    },
  ];

  return (
    <section className="cf-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="w-8 h-8 rounded-full inline-flex items-center justify-center"
            style={{ backgroundColor: "var(--card-3)", color: "var(--info)" }}
          >
            <QrCode className="w-4 h-4" />
          </span>
          <div>
            <p className="cf-eyebrow">Cobranças e PIX · últimos 30 dias</p>
            <p className="text-xs" style={{ color: "var(--ink-2)" }}>
              Conciliação automática, taxas oficiais do PSP e recuperação de pagamentos sem webhook.
            </p>
          </div>
        </div>
        <Link
          to="/conciliacao"
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
        >
          Abrir conciliação PIX
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map((item) => (
          <div
            key={item.label}
            className="p-3 rounded-xl border"
            style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
          >
            <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
              {item.label}
            </p>
            <p className="font-display text-lg font-bold font-mono-num" style={{ color: item.tone }}>
              {item.value}
            </p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {item.hint}
            </p>
          </div>
        ))}
      </div>
      {t.open_disputes > 0 ? (
        <p className="text-[11px] inline-flex items-center gap-1.5" style={{ color: "var(--warn)" }}>
          <ShieldAlert className="w-3.5 h-3.5" />
          {t.open_disputes} disputa(s) em aberto ({formatCurrencyBRL(t.open_disputes_cents)}). Acompanhe em Conciliação
          financeira.
        </p>
      ) : (
        <p className="text-[11px] inline-flex items-center gap-1.5" style={{ color: "var(--ink-3)" }}>
          <RefreshCw className="w-3 h-3" />
          Conciliação automática ativa: pagamentos sem webhook são recuperados por consulta oficial ao PSP.
        </p>
      )}
    </section>
  );
};
