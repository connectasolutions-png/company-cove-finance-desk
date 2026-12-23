import { createFileRoute } from "@tanstack/react-router";
import React, { useEffect, useState } from "react";
import { CheckCircle2, Building2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { partnerApi } from "@/services/partner";

function PartnerInvitePage() {
  const { notify, refreshWorkspace } = useApp();
  const [token, setToken] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const value = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(value);
    if (!value) setError("Convite inválido: token ausente.");
  }, []);

  async function accept() {
    setAccepting(true);
    setError(null);
    try {
      await partnerApi.acceptInvite(token);
      await refreshWorkspace();
      setAccepted(true);
      notify("Sua empresa foi vinculada ao parceiro.", "good");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível aceitar o convite.");
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto cf-card p-6 space-y-4">
      <p className="cf-eyebrow">Programa de revenda</p>
      <h1 className="font-display text-2xl font-bold flex items-center gap-2">
        <Building2 className="w-5 h-5" /> Convite de parceiro
      </h1>
      {accepted ? (
        <div className="space-y-2">
          <p className="text-sm flex items-center gap-2" style={{ color: "var(--good)" }}>
            <CheckCircle2 className="w-4 h-4" /> Convite aceito. Sua empresa agora está vinculada ao parceiro.
          </p>
          <a href="/" className="cf-btn-primary inline-flex px-4 py-2 text-sm">
            Ir para o painel
          </a>
        </div>
      ) : (
        <>
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            Ao aceitar, sua empresa passa a ser acompanhada pelo parceiro que enviou o convite. Seus dados,
            cobranças, integrações e o acesso dos seus usuários continuam isolados e inalterados.
          </p>
          {error ? (
            <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>
              {error}
            </p>
          ) : null}
          <button
            type="button"
            className="cf-btn-primary px-4 py-2 text-sm"
            disabled={accepting || !token}
            onClick={accept}
          >
            {accepting ? "Aceitando..." : "Aceitar convite"}
          </button>
        </>
      )}
    </div>
  );
}

export const Route = createFileRoute("/convite-parceiro")({
  head: () => ({
    meta: [
      { title: "Convite de parceiro | Connect Finance 2.0" },
      { name: "description", content: "Aceite do convite de vínculo de empresa a um parceiro Connect Finance." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PartnerInvitePage,
});
