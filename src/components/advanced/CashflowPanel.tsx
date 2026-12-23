import React from "react";
import type { CashflowPayload } from "@/services/advanced";
import { StatCard } from "./PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

export const CashflowPanel: React.FC<{ data: CashflowPayload }> = ({ data }) => {
  const { cashflow, dre } = data;
  const maxValue = Math.max(
    1,
    ...cashflow.evolution.map((m) => Math.max(m.income_cents, m.expense_cents)),
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Saldo atual (realizado)"
          value={formatCurrencyBRL(cashflow.current_balance_cents)}
          tone={cashflow.current_balance_cents >= 0 ? "good" : "bad"}
        />
        <StatCard
          label="Saldo projetado"
          value={formatCurrencyBRL(cashflow.projected_balance_cents)}
          hint="Inclui receitas previstas e despesas pendentes do período"
          tone={cashflow.projected_balance_cents >= 0 ? "info" : "warn"}
        />
        <StatCard
          label="Entradas realizadas"
          value={formatCurrencyBRL(cashflow.realized_income_cents)}
          hint={`Previstas: ${formatCurrencyBRL(cashflow.forecast_income_cents)}`}
          tone="good"
        />
        <StatCard
          label="Saídas realizadas"
          value={formatCurrencyBRL(cashflow.realized_expense_cents)}
          hint={`Previstas: ${formatCurrencyBRL(cashflow.forecast_expense_cents)}`}
          tone="bad"
        />
      </div>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold">Evolução mensal do caixa</h2>
        <div className="overflow-x-auto">
          <div className="flex items-end gap-3 min-w-[520px] h-44">
            {cashflow.evolution.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                <div className="flex items-end gap-1 h-32 w-full justify-center">
                  <div
                    title={`Entradas ${formatCurrencyBRL(m.income_cents)}`}
                    className="w-4 rounded-t"
                    style={{
                      height: `${Math.max(2, (m.income_cents / maxValue) * 100)}%`,
                      backgroundColor: "var(--good)",
                    }}
                  />
                  <div
                    title={`Saídas ${formatCurrencyBRL(m.expense_cents)}`}
                    className="w-4 rounded-t"
                    style={{
                      height: `${Math.max(2, (m.expense_cents / maxValue) * 100)}%`,
                      backgroundColor: "var(--bad)",
                    }}
                  />
                </div>
                <span className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                  {m.label}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                <th className="py-2">Mês</th>
                <th className="py-2 text-right">Entradas</th>
                <th className="py-2 text-right">Saídas</th>
                <th className="py-2 text-right">Resultado</th>
                <th className="py-2 text-right">Previsto (receitas)</th>
                <th className="py-2 text-right">Previsto (despesas)</th>
              </tr>
            </thead>
            <tbody>
              {cashflow.evolution.map((m) => (
                <tr key={m.month} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 font-semibold">{m.label}</td>
                  <td className="py-2 text-right font-mono-num" style={{ color: "var(--good)" }}>
                    {formatCurrencyBRL(m.income_cents)}
                  </td>
                  <td className="py-2 text-right font-mono-num" style={{ color: "var(--bad)" }}>
                    {formatCurrencyBRL(m.expense_cents)}
                  </td>
                  <td className="py-2 text-right font-mono-num font-semibold">
                    {formatCurrencyBRL(m.net_cents)}
                  </td>
                  <td className="py-2 text-right font-mono-num" style={{ color: "var(--ink-2)" }}>
                    {formatCurrencyBRL(m.forecast_income_cents)}
                  </td>
                  <td className="py-2 text-right font-mono-num" style={{ color: "var(--ink-2)" }}>
                    {formatCurrencyBRL(m.forecast_expense_cents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cf-card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">DRE gerencial simplificada</h2>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {dre.management_note ??
                "Demonstrativo gerencial para acompanhamento interno. Não substitui as demonstrações contábeis oficiais elaboradas por contador."}
            </p>
          </div>
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
            style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}
          >
            Margem gerencial: {dre.margin_pct}%
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <tbody>
              <tr className="border-b" style={{ borderColor: "var(--line)" }}>
                <td className="py-2 font-semibold">Receita bruta</td>
                <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(dre.gross_revenue_cents)}</td>
              </tr>
              <tr className="border-b" style={{ borderColor: "var(--line)" }}>
                <td className="py-2">(-) Deduções (impostos e taxas)</td>
                <td className="py-2 text-right font-mono-num" style={{ color: "var(--bad)" }}>
                  {formatCurrencyBRL(dre.deductions_cents)}
                </td>
              </tr>
              <tr className="border-b" style={{ borderColor: "var(--line)" }}>
                <td className="py-2 font-semibold">= Receita líquida</td>
                <td className="py-2 text-right font-mono-num font-semibold">
                  {formatCurrencyBRL(dre.net_revenue_cents)}
                </td>
              </tr>
              <tr className="border-b" style={{ borderColor: "var(--line)" }}>
                <td className="py-2">(-) Despesas operacionais</td>
                <td className="py-2 text-right font-mono-num" style={{ color: "var(--bad)" }}>
                  {formatCurrencyBRL(dre.operating_expenses_cents)}
                </td>
              </tr>
              <tr>
                <td className="py-2 font-bold">= Resultado gerencial</td>
                <td
                  className="py-2 text-right font-mono-num font-bold"
                  style={{ color: dre.result_cents >= 0 ? "var(--good)" : "var(--bad)" }}
                >
                  {formatCurrencyBRL(dre.result_cents)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <p className="font-semibold mb-1">Receitas por categoria</p>
            {dre.income_lines.length === 0 ? (
              <p style={{ color: "var(--ink-3)" }}>Sem receitas no período.</p>
            ) : (
              <ul className="space-y-1">
                {dre.income_lines.map((l) => (
                  <li key={l.category} className="flex justify-between">
                    <span>{l.category}</span>
                    <span className="font-mono-num">{formatCurrencyBRL(l.amount_cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="font-semibold mb-1">Despesas por categoria</p>
            {dre.expense_lines.length === 0 ? (
              <p style={{ color: "var(--ink-3)" }}>Sem despesas no período.</p>
            ) : (
              <ul className="space-y-1">
                {dre.expense_lines.map((l) => (
                  <li key={l.category} className="flex justify-between">
                    <span>{l.category}</span>
                    <span className="font-mono-num">{formatCurrencyBRL(l.amount_cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
