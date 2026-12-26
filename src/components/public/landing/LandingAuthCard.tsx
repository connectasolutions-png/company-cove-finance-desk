import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { ForgotPassword } from "@/components/ForgotPassword";
import { trackEvent } from "@/lib/analytics";
import { markReferralSignupStarted } from "@/services/promo";

export type AuthMode = "login" | "signup";

interface LandingAuthCardProps {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  infoMessage: string | null;
}

export const LandingAuthCard: React.FC<LandingAuthCardProps> = ({
  mode,
  onModeChange,
  infoMessage,
}) => {
  const { signIn, signUpWorkspace, mfaRequired, verifyMfa } = useApp();
  const [workspaceName, setWorkspaceName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localInfo, setLocalInfo] = useState<string | null>(null);

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(mfaCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível validar o código.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLocalInfo(null);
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
          displayName: displayName.trim() || email.split("@")[0] || "",
          email: email.trim(),
          password,
        });
        if (res.needsEmailConfirm) {
          setLocalInfo("Cadastro realizado! Confirme o link enviado ao seu e-mail e depois faça login abaixo.");
          onModeChange("login");
        }
        trackEvent("signup_completed", { needs_email_confirm: res.needsEmailConfirm });
        // Etapa 50 — registra o início do cadastro na indicação capturada (sem liberar recompensa).
        void markReferralSignupStarted(email.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir o acesso.");
    } finally {
      setSubmitting(false);
    }
  }

  const shownInfo = localInfo ?? infoMessage;

  // Etapa 69 — 2FA (TOTP): segunda etapa do login quando a conta tem fator ativo.
  if (mfaRequired) {
    return (
      <div id="acesso" className="cf-card p-6 sm:p-7 space-y-5 w-full max-w-md mx-auto scroll-mt-28">
        <div>
          <h2 className="font-display text-xl font-bold">Verificação em duas etapas</h2>
          <p className="text-sm mt-1" style={{ color: "var(--ink-3)" }}>
            Abra seu aplicativo autenticador (Google Authenticator, Authy ou 1Password) e informe o
            código de 6 dígitos gerado para o Connect Finance.
          </p>
        </div>
        {error && (
          <div
            className="p-3 rounded-xl border text-xs font-medium"
            style={{ backgroundColor: "var(--bad-soft)", borderColor: "var(--bad)", color: "var(--bad)" }}
          >
            {error}
          </div>
        )}
        <form onSubmit={handleMfaSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="landing-mfa" className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
              Código de verificação
            </label>
            <input
              id="landing-mfa"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="cf-input w-full px-3.5 py-2.5 text-center text-lg tracking-[0.4em] font-mono-num"
              required
            />
          </div>
          <button
            type="submit"
            disabled={submitting || mfaCode.length !== 6}
            className="cf-btn-primary w-full py-3 px-4 text-sm inline-flex items-center justify-center gap-2 mt-1 disabled:opacity-60"
          >
            {submitting ? "Validando..." : "Confirmar código"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    );
  }

  return (
    <div id="acesso" className="cf-card p-6 sm:p-7 space-y-5 w-full max-w-md mx-auto scroll-mt-28">
      <div className="grid grid-cols-2 p-1 rounded-xl" style={{ backgroundColor: "var(--card-2)" }}>
        {(["login", "signup"] as AuthMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              onModeChange(m);
              setError(null);
              setLocalInfo(null);
            }}
            className="py-2 text-sm font-semibold rounded-lg transition-colors"
            style={{
              backgroundColor: mode === m ? "var(--card)" : "transparent",
              color: mode === m ? "var(--ink)" : "var(--ink-3)",
              boxShadow: mode === m ? "var(--shadow-sm)" : "none",
            }}
          >
            {m === "login" ? "Entrar" : "Criar conta"}
          </button>
        ))}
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
          style={{ backgroundColor: "var(--bad-soft)", borderColor: "var(--bad)", color: "var(--bad)" }}
        >
          {error}
        </div>
      )}
      {shownInfo && (
        <div
          className="p-3 rounded-xl border text-xs font-medium"
          style={{ backgroundColor: "var(--good-soft)", borderColor: "var(--good)", color: "var(--good)" }}
        >
          {shownInfo}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === "signup" && (
          <>
            <div>
              <label htmlFor="landing-workspace" className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Nome da empresa
              </label>
              <input
                id="landing-workspace"
                type="text"
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="Ex.: Estúdio Horizonte"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="landing-name" className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                Seu nome
              </label>
              <input
                id="landing-name"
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
          <label htmlFor="landing-email" className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
            E-mail
          </label>
          <input
            id="landing-email"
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
          <label htmlFor="landing-password" className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
            Senha
          </label>
          <input
            id="landing-password"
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
  );
};
