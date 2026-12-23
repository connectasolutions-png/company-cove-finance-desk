import { createFileRoute } from "@tanstack/react-router";
import React, { useEffect, useState } from "react";
import { CheckCircle2, MailWarning } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi } from "@/services/advanced";
import { invalidateMemberAccess } from "@/hooks/useMemberAccess";

function InvitePage() {
  const { notify, refreshWorkspace } = useApp();
  const [token, setToken] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    setToken(new URLSearchParams(window.location.search).get("token") ?? "");
  }, []);
  const [info, setInfo] = useState<{
    workspace_name: string;
    email: string;
    job_role: string;
    status: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!token) {
      setError("Convite inválido: token ausente.");
      setLoading(false);
      return;
    }
    advancedApi.team
      .acceptInfo(token)
      .then((res) => {
        if (alive) setInfo(res);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "Convite não encontrado.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  async function accept() {
    setAccepting(true);
    try {
      await advancedApi.team.accept(token);
      invalidateMemberAccess();
      await refreshWorkspace();
      setAccepted(true);
      notify("Convite aceito. Você agora faz parte da empresa.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao aceitar convite.", "bad");
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto cf-card p-6 space-y-4">
      <p className="cf-eyebrow">Convite de equipe</p>
      <h1 className="font-display text-2xl font-bold">Aceitar convite</h1>

      {loading ? (
        <p className="text-sm" style={{ color: "var(--ink-2)" }}>Carregando convite…</p>
      ) : error ? (
        <div className="flex items-start gap-2 text-sm" style={{ color: "var(--bad)" }}>
          <MailWarning className="w-4 h-4 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : accepted ? (
        <div className="flex items-start gap-2 text-sm" style={{ color: "var(--good)" }}>
          <CheckCircle2 className="w-4 h-4 mt-0.5" />
          <span>Convite aceito com sucesso. Use o menu lateral para acessar os módulos liberados para o seu perfil.</span>
        </div>
      ) : info ? (
        <div className="space-y-3 text-sm">
          <p>
            Você foi convidado(a) para colaborar em <strong>{info.workspace_name}</strong> com o perfil{" "}
            <strong>{info.job_role}</strong>.
          </p>
          <p style={{ color: "var(--ink-2)" }}>
            O convite foi emitido para <strong>{info.email}</strong>. Entre com esse mesmo e-mail para aceitar.
          </p>
          {info.status !== "pending" ? (
            <p style={{ color: "var(--warn)" }}>
              Este convite está {info.status === "expired" ? "expirado" : info.status === "accepted" ? "já aceito" : "indisponível"}.
            </p>
          ) : (
            <button
              type="button"
              disabled={accepting}
              onClick={() => void accept()}
              className="cf-btn-primary px-4 py-2 text-sm disabled:opacity-60"
            >
              {accepting ? "Aceitando…" : "Aceitar convite"}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

export const Route = createFileRoute("/convite")({
  component: InvitePage,
});
