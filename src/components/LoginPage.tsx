import { ForgotPassword } from "./ForgotPassword";
import React, { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, CheckCircle2, Moon, PlayCircle, Sun } from "lucide-react";
import { useApp } from "../context/AppContext";
import { isReducedMotion, MOTION_DURATION, MOTION_EASE, q } from "../utils/motionConfig";

export const LoginPage: React.FC = () => {
  const { signIn, signUpWorkspace, enterDemoMode, theme, toggleTheme } = useApp();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [workspaceName, setWorkspaceName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);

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
      className="min-h-screen flex flex-col justify-between px-4 py-6 md:px-10 md:py-8"
      style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}
    >
      {/* Topo discreto e amigável */}
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center font-display font-extrabold text-sm"
            style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
          >
            CF
          </span>
          <span className="font-display font-bold text-lg tracking-tight">Connect Finance 2.0</span>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="/guia.html"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-medium hover:underline"
            style={{ color: "var(--ink-2)" }}
          >
            Guia de Uso
          </a>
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
      <main className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center my-8">
        {/* Coluna Editorial Esquerda — Benefícios em linguagem humana */}
        <div className="lg:col-span-6 space-y-6" data-login-anim>
          <div className="space-y-3">
            <p className="cf-eyebrow" style={{ color: "var(--accent)" }}>
              Gestão de Cobranças & Relacionamento · Editorial Console
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold leading-[1.06] tracking-[-0.025em]">
              Receba em dia com cobranças PIX enviadas direto no WhatsApp.
            </h1>
            <p className="text-base leading-relaxed max-w-xl" style={{ color: "var(--ink-2)" }}>
              Reúna clientes, cobranças com QR Code, fluxo de caixa, oportunidades comerciais e
              agenda de retornos em um único espaço simples de operar.
            </p>
          </div>

          {/* Mini preview Noir editorial */}
          <div className="cf-card-noir p-4 sm:p-5 max-w-lg flex items-center justify-between gap-4">
            <div>
              <p className="cf-eyebrow" style={{ color: "rgba(244,244,240,0.56)" }}>
                Conciliação Automática PIX
              </p>
              <p className="font-display text-2xl font-bold mt-1 text-white">
                QR Code + Copia e Cola
              </p>
              <p className="text-xs mt-1" style={{ color: "rgba(244,244,240,0.68)" }}>
                Mercado Pago + Evolution API em tempo real
              </p>
            </div>
            <span
              className="px-3 py-1 rounded-full text-xs font-bold shrink-0"
              style={{ backgroundColor: "var(--lime)", color: "var(--lime-ink)" }}
            >
              Ao vivo
            </span>
          </div>

          <ul className="space-y-3 pt-1">
            {[
              "Envie QR Code e chave PIX Copia e Cola automaticamente para seus clientes no WhatsApp",
              "Acompanhe entradas, saídas e recebimentos em tempo real sem planilhas manuais",
              "Organize leads no funil comercial e conecte agendamentos aos seus clientes",
            ].map((benefit) => (
              <li
                key={benefit}
                className="flex items-start gap-2.5 text-sm"
                style={{ color: "var(--ink-2)" }}
              >
                <CheckCircle2
                  className="w-4 h-4 mt-0.5 shrink-0"
                  style={{ color: "var(--good)" }}
                />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>

          <div className="pt-2">
            <button
              type="button"
              onClick={enterDemoMode}
              className="cf-btn-secondary px-5 py-3 text-sm inline-flex items-center gap-2.5"
            >
              <PlayCircle className="w-4 h-4" style={{ color: "var(--accent)" }} />
              Explorar Demonstração Interativa
            </button>
            <p className="text-xs mt-2" style={{ color: "var(--ink-3)" }}>
              Conheça todos os módulos agora mesmo com dados de exemplo, sem precisar criar conta.
            </p>
          </div>
        </div>

        {/* Coluna Direita — Card de Login / Cadastro de Workspace */}
        <div className="lg:col-span-6 w-full max-w-md lg:ml-auto" data-login-anim>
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
                  : "Comece gratuitamente organizando clientes, cobranças e finanças."}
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

      <footer
        className="w-full max-w-6xl mx-auto text-xs flex flex-wrap items-center justify-between gap-2 pt-4"
        style={{ color: "var(--ink-3)" }}
      >
        <span>Connect Finance 2.0 · Gestão Financeira e Cobranças Inteligentes</span>
        <span>Privacidade e segurança para o seu negócio</span>
      </footer>
    </div>
  );
};
