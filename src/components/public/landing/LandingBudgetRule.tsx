import React, { useMemo, useState } from "react";
import { ArrowRight, Home, PiggyBank, Sparkles, Wallet } from "lucide-react";

const BUCKETS = [
  {
    key: "needs",
    pct: 50,
    icon: Home,
    title: "50% Necessidades essenciais",
    text: "Aluguel, folha, impostos, fornecedores, energia, internet, contabilidade e obrigações que mantêm a operação funcionando.",
    color: "var(--info)",
  },
  {
    key: "wants",
    pct: 30,
    icon: Wallet,
    title: "30% Desejos e crescimento",
    text: "Lazer, eventos, marketing discricionário, equipamentos, reformas e assinaturas opcionais — o que pode ser ajustado sem parar a empresa.",
    color: "var(--warn)",
  },
  {
    key: "savings",
    pct: 20,
    icon: PiggyBank,
    title: "20% Reserva e investimentos",
    text: "Reserva de emergência, investimentos, capital de giro e pagamento de dívidas que fortalecem o caixa.",
    color: "var(--good)",
  },
] as const;

const TIPS = [
  "Separe a reserva logo que o dinheiro entra, antes de assumir novos gastos.",
  "Reduza a inadimplência com régua de cobrança e PIX com baixa automática.",
  "Renegocie custos fixos e defina teto mensal para desejos.",
  "Simule novos custos em Planejamento → Cenários antes de contratar.",
];

function parseMoney(value: string): number {
  const clean = value.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function brl(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

/**
 * Etapa 80 — Seção pública da regra 50/30/20 com mini-simulador e dicas para economizar.
 */
export const LandingBudgetRule: React.FC<{ onSignup: () => void }> = ({ onSignup }) => {
  const [income, setIncome] = useState("20000");
  const amount = useMemo(() => parseMoney(income), [income]);

  return (
    <section id="regra-50-30-20" className="cf-landing-section" aria-labelledby="budget-rule-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> EDUCAÇÃO FINANCEIRA
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="budget-rule-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Regra 50/30/20: divida a renda e descubra onde economizar.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            A regra popularizada por Elizabeth Warren e Amelia Warren Tyagi no livro "All Your Worth"
            (2005) divide a renda em três faixas. O Connect Finance aplica a regra aos lançamentos
            reais da sua empresa, mostra a aderência de cada faixa e sugere ações práticas para
            economizar.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          {BUCKETS.map((b) => {
            const Icon = b.icon;
            return (
              <article key={b.key} className="cf-card p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="cf-public-icon" style={{ color: b.color }}>
                    <Icon className="size-5" />
                  </div>
                  <span className="font-display text-3xl font-extrabold font-mono-num" style={{ color: b.color }}>
                    {b.pct}%
                  </span>
                </div>
                <h3 className="font-bold text-base">{b.title}</h3>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                  {b.text}
                </p>
                <p className="text-sm font-semibold font-mono-num mt-auto">
                  {amount > 0 ? brl((amount * b.pct) / 100) : "Informe a renda abaixo"}
                </p>
              </article>
            );
          })}
        </div>

        <div className="cf-landing-dark-panel p-7 sm:p-9 mt-6 grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 min-w-0">
            <p className="cf-public-kicker" style={{ color: "var(--lime)" }}>
              <span aria-hidden="true" style={{ background: "var(--lime)" }} /> SIMULADOR RÁPIDO
            </p>
            <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Quanto deveria ir para cada faixa?
            </h3>
            <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--noir-ink)", opacity: 0.8 }}>
              Digite a renda mensal da sua empresa ou da sua casa e veja a divisão sugerida pela
              regra 50/30/20. Dentro do sistema, o cálculo usa os valores reais do mês.
            </p>
            <label className="block mt-5 text-xs font-semibold" style={{ color: "var(--noir-ink)" }}>
              Renda mensal (R$)
              <input
                value={income}
                onChange={(e) => setIncome(e.target.value)}
                inputMode="decimal"
                className="cf-input px-3 py-2 mt-1 w-full"
                aria-label="Renda mensal em reais"
              />
            </label>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={onSignup} className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center gap-2">
                Calcular com meus dados <ArrowRight className="size-4" />
              </button>
              <a
                href="/guia.html#regra-50-30-20"
                target="_blank"
                rel="noopener noreferrer"
                className="cf-landing-dark-btn px-5 py-3 text-sm"
              >
                Ver no Guia de Uso
              </a>
            </div>
          </div>
          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-2.5">
            {TIPS.map((tip) => (
              <div
                key={tip}
                className="cf-landing-dark-card p-3.5 flex items-start gap-2.5 text-xs leading-relaxed"
                style={{ color: "var(--noir-ink)" }}
              >
                <Sparkles className="size-4 mt-0.5 shrink-0" style={{ color: "var(--lime)" }} />
                <span style={{ opacity: 0.9 }}>{tip}</span>
              </div>
            ))}
            <div
              className="cf-landing-dark-card p-3.5 sm:col-span-2 text-xs leading-relaxed"
              style={{ color: "var(--noir-ink)" }}
            >
              <strong>Dentro do sistema:</strong> abra Planejamento → Regra 50/30/20 para ver a
              aderência de cada faixa, reclassificar categorias, acompanhar os últimos 6 meses e
              criar uma meta de reserva com um clique. O agente de ajuda com IA também explica a
              regra e dá dicas personalizadas.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
