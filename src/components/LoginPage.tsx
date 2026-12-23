import demoScreen from "@/assets/connect-finance-demo.asset.json";
import { ForgotPassword } from "./ForgotPassword";
import React, { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import {
  ArrowRight,
  CheckCircle2,
  Moon,
  PlayCircle,
  Sun,
  CreditCard,
  Wallet,
  Users,
  CalendarDays,
  Workflow,
  ShieldCheck,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { OFFICIAL_PLANS, formatPlanLimit } from "@/lib/plans";
import { PublicPlanPurchaseModal } from "./PublicPlanPurchaseModal";
import { isReducedMotion, MOTION_DURATION, MOTION_EASE, q } from "../utils/motionConfig";
import { trackEvent } from "@/lib/analytics";
import { usePublicBrand } from "@/hooks/usePublicBrand";

export const LoginPage: React.FC = () => {
  const { signIn, signUpWorkspace, enterDemoMode, theme, toggleTheme } = useApp();
  // Etapa 22 — marca white label resolvida pelo domínio validado (Host) também na página pública.
  const brand = usePublicBrand();
  const brandName = brand?.commercial_name || "Connect Finance";
  const brandInitials =
    brandName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "CF";
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [purchasePlan, setPurchasePlan] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const openAccess = (next: "login" | "signup") => {
    setMode(next);
    setError(null);
    setInfoMessage(null);
    if (next === "signup") trackEvent("signup_started");
    document
      .getElementById("acesso")
      ?.scrollIntoView({ behavior: isReducedMotion() ? "instant" : "smooth", block: "center" });
  };

  // Etapa 18 — após a compra pública, o cadastro reaproveita o e-mail informado no checkout.
  const openSignupFromPurchase = (pending: { plan_name?: string; billing_type?: string } | null) => {
    setPurchasePlan(null);
    setMode("signup");
    setError(null);
    if (pending?.plan_name) {
      setInfoMessage(
        pending.billing_type === "trial"
          ? `Teste gratuito do plano ${pending.plan_name} liberado. Crie sua conta com o mesmo e-mail para ativar.`
          : `Pagamento do plano ${pending.plan_name} confirmado. Crie sua conta com o mesmo e-mail para ativar o plano.`,
      );
    }
    trackEvent("signup_started");
    document
      .getElementById("acesso")
      ?.scrollIntoView({ behavior: isReducedMotion() ? "instant" : "smooth", block: "center" });
  };

  useLayoutEffect(() => {
    if (isReducedMotion() || !containerRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-login-anim]", {
        y: 22,
        opacity: 0,
        duration: q(MOTION_DURATION.cardEnter),
        stagger: 0.08,
        ease: MOTION_EASE.archOut,
        clearProps: "transform,opacity",
      });
    }, containerRef);
    return () => ctx.revert();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!email.trim() || password.length < 6) {
      setError("Informe seu e-mail e uma senha com pelo menos 6 caracteres.");
      return;
    }
    if (mode === "signup" && workspaceName.trim().length < 2) {
      setError("Informe o nome da sua empresa para criar seu espaço de trabalho.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await signIn(email.trim(), password);
      } else {
        const res = await signUpWorkspace({
          workspaceName: workspaceName.trim(),
          displayName: displayName.trim() || email.split("@")[0],
          email: email.trim(),
          password,
        });
        if (res.needsEmailConfirm) {
          setInfoMessage(
            "Cadastro realizado! Confirme o link enviado ao seu e-mail e depois faça login abaixo.",
          );
          setMode("login");
        }
        trackEvent("signup_completed", { needs_email_confirm: res.needsEmailConfirm });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir o acesso.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      ref={containerRef}
      className="cf-public min-h-screen px-5 py-6 md:px-10 md:py-8"
      style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}
    >
      {/* Topo discreto e amigável */}
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          {brand?.logo_url ? (
            <img
              src={brand.logo_url}
              alt={`Logotipo ${brandName}`}
              className="w-9 h-9 rounded-xl object-contain"
            />
          ) : (
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center font-display font-extrabold text-sm"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              {brandInitials}
            </span>
          )}
          <span className="font-display font-bold text-lg tracking-tight">{brandName}</span>
        </div>

        <nav
          aria-label="Navegação institucional"
          className="hidden lg:flex items-center gap-6 text-sm font-semibold"
        >
          <a href="#beneficios">Benefícios</a>
          <a href="#funcionalidades">Funcionalidades</a>
          <a href="#demonstracao">Demonstração</a>
          <a href="#planos">Planos</a>
          <a href="/solucoes">Soluções</a>
          <a href="/blog">Blog</a>
        </nav>
        <div className="flex items-center gap-3">
          <a
            href="/guia.html"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline text-sm font-medium hover:underline"
            style={{ color: "var(--ink-2)" }}
          >
            Guia de Uso
          </a>
          <button
            type="button"
            onClick={() => openAccess("login")}
            className="cf-btn-secondary px-3 py-2 text-sm"
          >
            Acessar
          </button>
          <button
            type="button"
            onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
            aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
            className="w-9 h-9 rounded-lg border flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ borderColor: "var(--line-2)", color: "var(--ink-2)" }}
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Conteúdo central em 2 colunas equilibradas */}
      <main className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center my-14 lg:my-24">
        <div className="lg:col-span-7 space-y-7 min-w-0" data-login-anim>
          <p className="cf-public-kicker">
            <span /> FINANÇAS NO FLUXO CERTO
          </p>
          <h1 className="cf-public-title font-display">
            Sua gestão financeira <span>automatizada.</span>
            <br />
            Do vencimento ao recebimento.
          </h1>
          <p className="text-lg leading-relaxed max-w-xl" style={{ color: "var(--ink-2)" }}>
            Menos tarefas repetitivas. Mais clareza para cuidar do seu negócio. Clientes, cobranças
            PIX e relacionamento em um só lugar.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => openAccess("signup")}
              className="cf-btn-primary px-6 py-3.5 inline-flex items-center gap-2 font-semibold"
            >
              Criar minha empresa <ArrowRight className="size-4" />
            </button>
            <button
              type="button"
              onClick={enterDemoMode}
              className="cf-btn-secondary px-5 py-3.5 inline-flex items-center gap-2"
            >
              <PlayCircle className="size-4" />
              Explorar Demonstração Interativa
            </button>
          </div>
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Demonstração com dados de exemplo. Nenhuma cobrança ou mensagem real é enviada.
          </p>
          <div className="cf-public-flow">
            <span>
              01 <strong>Organize</strong>
            </span>
            <ArrowRight className="size-4" />
            <span>
              02 <strong>Acompanhe</strong>
            </span>
            <ArrowRight className="size-4" />
            <span>
              03 <strong>Receba</strong>
            </span>
          </div>
        </div>

        {/* Coluna Direita — Card de Login / Cadastro de Workspace */}
        <div id="acesso" className="lg:col-span-5 w-full max-w-md lg:ml-auto" data-login-anim>
          <div className="cf-card p-6 sm:p-7 space-y-5">
            {/* Segmented Tab */}
            <div
              className="grid grid-cols-2 p-1 rounded-xl"
              style={{ backgroundColor: "var(--card-2)" }}
            >
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className="py-2 text-sm font-semibold rounded-lg transition-colors"
                style={{
                  backgroundColor: mode === "login" ? "var(--card)" : "transparent",
                  color: mode === "login" ? "var(--ink)" : "var(--ink-3)",
                  boxShadow: mode === "login" ? "var(--shadow-sm)" : "none",
                }}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className="py-2 text-sm font-semibold rounded-lg transition-colors"
                style={{
                  backgroundColor: mode === "signup" ? "var(--card)" : "transparent",
                  color: mode === "signup" ? "var(--ink)" : "var(--ink-3)",
                  boxShadow: mode === "signup" ? "var(--shadow-sm)" : "none",
                }}
              >
                Criar Workspace
              </button>
            </div>

            <div>
              <h2 className="font-display text-xl font-bold">
                {mode === "login" ? "Acesse sua conta" : "Crie o espaço da sua empresa"}
              </h2>
              <p className="text-sm mt-1" style={{ color: "var(--ink-3)" }}>
                {mode === "login"
                  ? "Entre com seu e-mail e senha para gerenciar suas cobranças."
                  : "Organize clientes, cobranças e finanças no espaço da sua empresa."}
              </p>
            </div>

            {error && (
              <div
                className="p-3 rounded-xl border text-xs font-medium"
                style={{
                  backgroundColor: "var(--bad-soft)",
                  borderColor: "var(--bad)",
                  color: "var(--bad)",
                }}
              >
                {error}
              </div>
            )}

            {infoMessage && (
              <div
                className="p-3 rounded-xl border text-xs font-medium"
                style={{
                  backgroundColor: "var(--good-soft)",
                  borderColor: "var(--good)",
                  color: "var(--good)",
                }}
              >
                {infoMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" && (
                <>
                  <div>
                    <label
                      htmlFor="login-workspace"
                      className="block text-xs font-medium mb-1.5"
                      style={{ color: "var(--ink-2)" }}
                    >
                      Nome da empresa
                    </label>
                    <input
                      id="login-workspace"
                      type="text"
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      placeholder="Ex.: Estúdio Horizonte"
                      className="cf-input w-full px-3.5 py-2.5 text-sm"
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="login-name"
                      className="block text-xs font-medium mb-1.5"
                      style={{ color: "var(--ink-2)" }}
                    >
                      Seu nome
                    </label>
                    <input
                      id="login-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex.: Ana Paula Souza"
                      className="cf-input w-full px-3.5 py-2.5 text-sm"
                      required
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--ink-2)" }}
                >
                  E-mail
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@suaempresa.com.br"
                  className="cf-input w-full px-3.5 py-2.5 text-sm"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--ink-2)" }}
                >
                  Senha
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                  className="cf-input w-full px-3.5 py-2.5 text-sm"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="cf-btn-primary w-full py-3 px-4 text-sm inline-flex items-center justify-center gap-2 mt-1"
              >
                {submitting
                  ? mode === "login"
                    ? "Entrando..."
                    : "Criando seu workspace..."
                  : mode === "login"
                    ? "Entrar no painel"
                    : "Criar minha conta"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
            {mode === "login" && <ForgotPassword />}
          </div>
        </div>
      </main>

      <section id="beneficios" className="cf-public-section max-w-6xl mx-auto">
        <p className="cf-public-kicker">MAIS CONTROLE. MENOS COMPLEXIDADE.</p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-8">
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Sua operação organizada.
            <br />
            Seu tempo de volta.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            Conecte o que acontece antes, durante e depois do recebimento, sem perder o histórico do
            seu cliente.
          </p>
        </div>
        <div className="grid md:grid-cols-3 gap-5">
          {[
            [
              "01",
              "Uma visão que faz sentido",
              "Acompanhe cobranças, vencimentos e movimentações financeiras em um painel central.",
            ],
            [
              "02",
              "Relacionamento no contexto",
              "Mantenha clientes, oportunidades e próximos contatos conectados à sua operação.",
            ],
            [
              "03",
              "Rotinas mais inteligentes",
              "Configure lembretes e integrações para reduzir trabalho repetitivo. Ativação depende dos serviços conectados.",
            ],
          ].map(([n, title, text]) => (
            <article key={n} className="cf-card p-6">
              <p className="cf-public-number font-mono-num">{n}</p>
              <h3 className="text-xl font-bold mt-6 mb-3">{title}</h3>
              <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                {text}
              </p>
            </article>
          ))}
        </div>
      </section>
      <section id="funcionalidades" className="cf-public-section max-w-6xl mx-auto">
        <p className="cf-public-kicker">DO PRIMEIRO CONTATO AO RECEBIMENTO</p>
        <h2 className="font-display text-3xl sm:text-4xl font-bold mb-8">
          Tudo conectado ao seu financeiro.
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-9">
          {[
            [
              CreditCard,
              "Cobranças PIX",
              "Organize vencimentos, QR Code e PIX Copia e Cola com integração Mercado Pago.",
            ],
            [
              Wallet,
              "Visão financeira",
              "Consulte entradas, saídas e o fluxo de caixa para acompanhar sua operação.",
            ],
            [
              Users,
              "Clientes e CRM",
              "Centralize seus contatos e acompanhe oportunidades em cada etapa do funil.",
            ],
            [
              CalendarDays,
              "Agenda conectada",
              "Organize compromissos, retornos e próximos passos com seus clientes.",
            ],
            [
              Workflow,
              "Automação e WhatsApp",
              "Configure mensagens e lembretes com sua instância Evolution API 2.x.",
            ],
            [
              ShieldCheck,
              "Ambientes separados",
              "Cada empresa mantém seus próprios dados, acessos e configurações.",
            ],
          ].map(([Icon, title, text]) => {
            const FeatureIcon = Icon as typeof CreditCard;
            return (
              <article key={String(title)} className="flex gap-4">
                <div className="cf-public-icon">
                  <FeatureIcon className="size-5" />
                </div>
                <div>
                  <h3 className="font-bold text-lg mb-2">{String(title)}</h3>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    {String(text)}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <section id="demonstracao" className="cf-public-section max-w-6xl mx-auto">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)] gap-10 items-center">
          <div>
            <p className="cf-public-kicker">VEJA POR DENTRO</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mb-5">
              Clareza para decidir.
              <br />
              Simplicidade para agir.
            </h2>
            <p className="leading-relaxed mb-6" style={{ color: "var(--ink-2)" }}>
              Esta é uma tela real do Connect Finance, capturada no modo demonstração. Explore os
              módulos e conheça a experiência antes de criar sua conta.
            </p>
            <button
              type="button"
              onClick={enterDemoMode}
              className="cf-btn-primary px-5 py-3 inline-flex items-center gap-2"
            >
              Conhecer o painel <ArrowRight className="size-4" />
            </button>
            <p className="text-xs mt-3" style={{ color: "var(--ink-3)" }}>
              Os valores e contatos da captura são ilustrativos.
            </p>
          </div>
          <figure className="cf-public-screen">
            <div className="cf-public-screen-bar">
              <span />
              <span />
              <span />
              <strong>Connect Finance · Demonstração</strong>
            </div>
            <img
              src={demoScreen.url}
              alt="Tela real do painel Connect Finance no modo demonstração, com dados ilustrativos"
              width={1280}
              height={1800}
              loading="lazy"
            />
            <figcaption className="p-3 text-xs text-center" style={{ color: "var(--ink-3)" }}>
              Painel real do sistema · dados de exemplo
            </figcaption>
          </figure>
        </div>
      </section>
      <section id="planos" className="cf-public-section max-w-6xl mx-auto">
        <div className="cf-public-plan p-7 sm:p-12">
          <div>
            <p className="cf-public-kicker">PLANOS E CONDIÇÕES</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mb-5">
              Uma solução para a sua operação.
            </h2>
            <p style={{ color: "var(--ink-2)" }}>
              Conheça os planos e escolha a condição que combina com a sua operação.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 my-8">
            {OFFICIAL_PLANS.map((plan) => (
              <article
                key={plan.slug}
                aria-label={`Plano ${plan.name}`}
                className="cf-card p-5 min-w-0 flex flex-col"
              >
                <h3 className="font-display text-lg font-semibold mb-2">{plan.name}</h3>
                <p className="text-2xl font-bold whitespace-nowrap">{plan.priceLabel}</p>
                <p className="text-sm mt-1" style={{ color: "var(--ink-2)" }}>
                  {plan.periodLabel}
                </p>
                <ul className="mt-3 space-y-1 text-xs flex-1" style={{ color: "var(--ink-2)" }}>
                  <li>
                    {plan.clientLimit === null
                      ? "Clientes ilimitados"
                      : `Até ${formatPlanLimit(plan.clientLimit)} clientes`}
                  </li>
                  <li>
                    {plan.chargeLimit === null
                      ? "Cobranças ilimitadas"
                      : `${formatPlanLimit(plan.chargeLimit)} cobranças`}
                  </li>
                  <li>
                    {plan.messageLimit === null
                      ? "Mensagens ilimitadas"
                      : `${formatPlanLimit(plan.messageLimit)} mensagens`}
                  </li>
                  <li>
                    {plan.memberLimit === null
                      ? "Usuários ilimitados"
                      : `${formatPlanLimit(plan.memberLimit)} usuário(s)`}
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => setPurchasePlan(plan.slug)}
                  className="cf-btn-primary px-4 py-2.5 mt-4 text-sm"
                >
                  {plan.ctaLabel}
                </button>
              </article>
            ))}
          </div>
          <div className="space-y-5">
            <ul className="grid gap-3 md:grid-cols-3">
              {[
                "Gestão de clientes e cobranças",
                "Financeiro, CRM e agenda",
                "Configuração de integrações por empresa",
              ].map((item) => (
                <li key={item} className="flex items-center gap-3">
                  <CheckCircle2 className="size-4 shrink-0" style={{ color: "var(--good)" }} />
                  {item}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => openAccess("signup")}
              className="cf-btn-primary px-5 py-3"
            >
              Criar minha conta
            </button>
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Escolha um plano para abrir a compra. A conta da sua empresa é criada logo após o
              pagamento.
            </p>
          </div>
        </div>
      </section>
      <section id="perguntas" className="cf-public-section max-w-3xl mx-auto">
        <p className="cf-public-kicker">SEM DÚVIDAS NO CAMINHO</p>
        <h2 className="font-display text-3xl sm:text-4xl font-bold mb-8">Perguntas frequentes</h2>
        {[
          [
            "Posso conhecer o sistema antes de criar uma conta?",
            "Sim. A demonstração interativa permite navegar pelas telas reais com dados de exemplo, sem enviar mensagens ou movimentar dinheiro.",
          ],
          [
            "Como funcionam as integrações?",
            "Você configura suas credenciais Mercado Pago e sua instância Evolution API por empresa. A conexão precisa ser verificada e os serviços externos precisam estar disponíveis.",
          ],
          [
            "A configuração global ativa o WhatsApp da minha empresa?",
            "Não. O envio utiliza a configuração da própria empresa. Em Administração → Integrações, selecione a empresa correta antes de salvar.",
          ],
          [
            "Como crio a conta da minha empresa?",
            "Use Criar minha empresa, preencha o cadastro existente e confirme o e-mail recebido. Depois, entre com seu e-mail e senha.",
          ],
          [
            "Onde encontro os preços?",
            "Na seção Planos: Gratuito por 7 dias a R$ 0,00 (até 10 clientes); Básico a R$ 29,90 mensais; Pro a R$ 39,90 mensais; Business a R$ 69,90 mensais; e Vitalício a R$ 99,90 em pagamento único, com recursos ilimitados e sem renovação. Ao clicar em um plano, abre a compra com pagamento PIX pelo Mercado Pago; a conta da sua empresa é criada logo após a confirmação do pagamento.",
          ],
        ].map(([title, text]) => (
          <details key={title} className="cf-public-faq">
            <summary className="font-semibold cursor-pointer py-5">{title}</summary>
            <p className="pb-5 text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
              {text}
            </p>
          </details>
        ))}
      </section>
      <footer className="w-full max-w-6xl mx-auto cf-public-footer flex flex-wrap items-center justify-between gap-6">
        <div>
          <strong className="font-display text-lg">Connect Finance</strong>
          <p className="text-xs mt-2" style={{ color: "var(--ink-3)" }}>
            Gestão financeira, cobranças e relacionamento em um só lugar.
          </p>
        </div>
        <div className="flex flex-wrap gap-5 text-sm">
          <a href="#perguntas">Perguntas frequentes</a>
          <a href="/solucoes">Soluções</a>
          <a href="/blog">Blog</a>
          <a href="/guia.html" target="_blank" rel="noopener noreferrer">
            Guia de uso
          </a>
          <button type="button" onClick={() => openAccess("login")}>
            Acessar minha conta
          </button>
        </div>
      </footer>
      <PublicPlanPurchaseModal
        open={Boolean(purchasePlan)}
        planSlug={purchasePlan}
        onClose={() => setPurchasePlan(null)}
        onProceedToSignup={(pending) => openSignupFromPurchase(pending)}
      />
    </div>
  );
};
