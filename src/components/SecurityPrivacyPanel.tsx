import React, { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { supabaseAuthClient } from "@/services/supabaseClient";
import { advancedApi } from "@/services/advanced";
import { PageHeader } from "@/components/advanced/PageHeader";
import { FeatureGate } from "@/components/FeatureGate";

/**
 * Etapa 69 — Segurança e privacidade (self-service).
 * - 2FA (TOTP) via Supabase Auth MFA: ativar, confirmar e desativar.
 * - LGPD: baixar meus dados (portabilidade) e solicitar exclusão com protocolo.
 */
export const SecurityPrivacyPanel: React.FC = () => {
  const { notify, user } = useApp();
  const [factors, setFactors] = useState<Array<{ id: string; friendly_name?: string; status: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [enrollFactorId, setEnrollFactorId] = useState("");
  const [enrollQr, setEnrollQr] = useState("");
  const [enrollSecret, setEnrollSecret] = useState("");
  const [code, setCode] = useState("");
  const [deletionProtocol, setDeletionProtocol] = useState<string | null>(null);

  const loadFactors = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabaseAuthClient.auth.mfa.listFactors();
      const list = (data?.totp ?? []).map((f) => ({
        id: f.id,
        friendly_name: f.friendly_name ?? undefined,
        status: f.status,
      }));
      setFactors(list);
    } catch {
      setFactors([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  const activeFactor = factors.find((f) => f.status === "verified");

  async function startEnroll() {
    setBusy(true);
    try {
      const { data, error } = await supabaseAuthClient.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Connect Finance · ${user?.email ?? "conta"}`,
      });
      if (error || !data) throw new Error(error?.message ?? "Não foi possível iniciar a ativação do 2FA.");
      setEnrollFactorId(data.id);
      setEnrollSecret(data.totp.secret);
      const qr = await QRCode.toDataURL(data.totp.uri, { width: 220, margin: 1 });
      setEnrollQr(qr);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao ativar 2FA.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnroll(e: React.FormEvent) {
    e.preventDefault();
    const clean = code.replace(/\D/g, "");
    if (clean.length !== 6 || !enrollFactorId) return;
    setBusy(true);
    try {
      const { error } = await supabaseAuthClient.auth.mfa.challengeAndVerify({
        factorId: enrollFactorId,
        code: clean,
      });
      if (error) throw new Error("Código inválido. Confira o horário do dispositivo e tente novamente.");
      notify("Autenticação em dois fatores ativada.", "good");
      setEnrollFactorId("");
      setEnrollQr("");
      setEnrollSecret("");
      setCode("");
      await loadFactors();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível confirmar o código.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function disableFactor(factorId: string) {
    setBusy(true);
    try {
      const { error } = await supabaseAuthClient.auth.mfa.unenroll({ factorId });
      if (error) throw new Error(error.message);
      notify("2FA desativado.", "info");
      await loadFactors();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível desativar o 2FA.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function downloadMyData() {
    setBusy(true);
    try {
      const data = await advancedApi.privacy.selfExport();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `meus-dados-connect-finance-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify("Exportação dos seus dados gerada.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível gerar a exportação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function requestDeletion() {
    setBusy(true);
    try {
      const res = await advancedApi.privacy.selfDeletion();
      setDeletionProtocol(res.protocol);
      notify(`Solicitação registrada com protocolo ${res.protocol}.`, "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível registrar a solicitação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="SEGURANÇA E PRIVACIDADE"
        title="Sua conta, seus dados"
        description="Ative a verificação em duas etapas (2FA) e exerça seus direitos de titular da LGPD diretamente pelo painel."
      />

      {/* Etapa 72 — o 2FA só é liberado quando o recurso sec_2fa está incluído no plano/empresa. */}
      <FeatureGate featureKey="sec_2fa">
      <section className="cf-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold">Autenticação em dois fatores (2FA)</h2>
            <p className="text-sm" style={{ color: "var(--ink-2)" }}>
              Protege o acesso com um código de 6 dígitos gerado no seu aplicativo autenticador.
              Recomendado para administradores e donos de empresa.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="text-sm" style={{ color: "var(--ink-3)" }}>Carregando...</p>
        ) : activeFactor ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl" style={{ backgroundColor: "var(--good-soft)" }}>
            <span className="text-sm font-semibold" style={{ color: "var(--good)" }}>
              2FA ativo · {activeFactor.friendly_name || "Aplicativo autenticador"}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void disableFactor(activeFactor.id)}
              className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Desativar 2FA
            </button>
          </div>
        ) : enrollFactorId ? (
          <form onSubmit={confirmEnroll} className="space-y-3">
            <div className="flex flex-wrap gap-4 items-start">
              {enrollQr ? (
                <img
                  src={enrollQr}
                  alt="QR Code para configurar o autenticador"
                  className="w-44 h-44 rounded-xl bg-white p-2"
                  style={{ boxShadow: "inset 0 0 0 1px var(--line-2)" }}
                />
              ) : null}
              <div className="space-y-2 text-sm min-w-[220px] flex-1">
                <p style={{ color: "var(--ink-2)" }}>
                  1. Escaneie o QR Code no aplicativo autenticador ou digite a chave manualmente:
                </p>
                <code
                  className="block px-3 py-2 rounded-lg text-xs break-all font-mono-num"
                  style={{ backgroundColor: "var(--card-2)", color: "var(--ink)" }}
                >
                  {enrollSecret}
                </code>
                <p style={{ color: "var(--ink-2)" }}>2. Informe o código de 6 dígitos gerado:</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="cf-input px-3 py-2 text-center tracking-[0.3em] font-mono-num w-36"
                  />
                  <button
                    type="submit"
                    disabled={busy || code.length !== 6}
                    className="cf-btn-primary px-4 py-2 text-sm disabled:opacity-60"
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void startEnroll()}
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2 disabled:opacity-60"
          >
            <KeyRound className="w-4 h-4" />
            Ativar 2FA
          </button>
        )}
      </section>
      </FeatureGate>

      <section className="cf-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <Download className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold">Seus dados (LGPD)</h2>
            <p className="text-sm" style={{ color: "var(--ink-2)" }}>
              Baixe uma cópia dos seus dados pessoais e de vínculo (portabilidade) ou registre uma
              solicitação de exclusão com protocolo para acompanhamento.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void downloadMyData()}
            className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            Baixar meus dados
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void requestDeletion()}
            className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2 disabled:opacity-60"
            style={{ color: "var(--bad)" }}
          >
            <Trash2 className="w-4 h-4" />
            Solicitar exclusão
          </button>
        </div>
        {deletionProtocol ? (
          <p className="text-xs font-semibold" style={{ color: "var(--good)" }}>
            Solicitação registrada · protocolo {deletionProtocol}. A equipe responsável entrará em
            contato pelo seu e-mail dentro do prazo legal.
          </p>
        ) : null}
      </section>
    </div>
  );
};
