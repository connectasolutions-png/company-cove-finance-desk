import { useState } from "react";
import { supabaseAuthClient } from "@/services/supabaseClient";

export function ForgotPassword() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <div className="mt-4 text-sm">
      <button
        type="button"
        className="hover:underline"
        style={{ color: "var(--accent)" }}
        onClick={() => setOpen(!open)}
      >
        Esqueci minha senha
      </button>
      {open && (
        <form
          className="space-y-3 mt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMessage("");
            try {
              const { error } = await supabaseAuthClient.auth.resetPasswordForEmail(email.trim(), {
                redirectTo: `${window.location.origin}/reset-password`,
              });
              setMessage(
                error
                  ? "Não foi possível enviar o link agora. Tente novamente."
                  : "Se houver uma conta com este e-mail, você receberá o link de recuperação.",
              );
            } catch {
              setMessage("Não foi possível enviar o link agora. Tente novamente.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label htmlFor="recovery-email" className="block">
            E-mail para recuperação
          </label>
          <input
            id="recovery-email"
            type="email"
            autoComplete="email"
            required
            className="cf-input w-full px-3 py-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="cf-btn-secondary px-3 py-2" disabled={busy}>
            {busy ? "Enviando..." : "Enviar link de recuperação"}
          </button>
          {message && <p role="status">{message}</p>}
        </form>
      )}
    </div>
  );
}
