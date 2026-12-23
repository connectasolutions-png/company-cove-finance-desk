import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabaseAuthClient } from "@/services/supabaseClient";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Redefinir senha | Connect Finance 2.0" },
      { name: "description", content: "Redefina com segurança sua senha do Connect Finance 2.0." },
      { property: "og:title", content: "Redefinir senha | Connect Finance 2.0" },
      { property: "og:description", content: "Recuperação segura de acesso à sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPassword,
});
function ResetPassword() {
  const [valid, setValid] = useState(false);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    // Etapa 40 — o link de recuperação pode chegar por hash (#type=recovery) ou por
    // código PKCE (?code=). O evento PASSWORD_RECOVERY pode disparar antes da inscrição,
    // então também conferimos a sessão ativa após o cliente processar a URL.
    const recovery = new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";
    const {
      data: { subscription },
    } = supabaseAuthClient.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) setValid(true);
    });
    const checkSession = () => {
      void supabaseAuthClient.auth
        .getSession()
        .then(({ data }) => {
          if (data.session) setValid(true);
        })
        .catch(() => undefined);
    };
    if (recovery) checkSession();
    const timer = window.setTimeout(checkSession, 600);
    return () => {
      window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);
  return (
    <main
      className="min-h-screen flex items-center justify-center p-5"
      style={{ background: "var(--bg)", color: "var(--ink)" }}
    >
      <div className="cf-card p-7 w-full max-w-md space-y-5">
        <p className="cf-eyebrow">Connect Finance 2.0</p>
        <h1 className="text-2xl font-display font-bold">Redefinir senha</h1>
        {done ? (
          <p role="status">Senha atualizada. Entre novamente com sua nova senha.</p>
        ) : valid ? (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setMessage("");
              if (password.length < 6 || password !== repeat) {
                setMessage("Use pelo menos 6 caracteres e confirme a mesma senha.");
                return;
              }
              setBusy(true);
              try {
                const { error } = await supabaseAuthClient.auth.updateUser({ password });
                if (error) setMessage("Não foi possível atualizar a senha. Solicite um novo link.");
                else {
                  await supabaseAuthClient.auth.signOut();
                  setDone(true);
                }
              } catch {
                setMessage("Não foi possível atualizar a senha. Tente novamente.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label htmlFor="new-password" className="block">
              Nova senha
            </label>
            <input
              id="new-password"
              className="cf-input w-full p-3"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <label htmlFor="repeat-password" className="block">
              Confirmar nova senha
            </label>
            <input
              id="repeat-password"
              className="cf-input w-full p-3"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
            <button className="cf-btn-primary w-full p-3" disabled={busy}>
              {busy ? "Salvando..." : "Salvar nova senha"}
            </button>
            {message && <p role="alert">{message}</p>}
          </form>
        ) : (
          <p role="status">
            Abra o link de recuperação enviado ao seu e-mail. Se ele expirou, solicite outro na tela
            de acesso.
          </p>
        )}
        <Link to="/" className="inline-block hover:underline" style={{ color: "var(--accent)" }}>
          Voltar ao acesso
        </Link>
      </div>
    </main>
  );
}
