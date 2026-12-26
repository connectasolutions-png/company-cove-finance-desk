import { useEffect, useRef, useState } from "react";
import { Loader2, Plug, QrCode, RefreshCw, Unplug } from "lucide-react";
import { EvolutionPairingQR } from "@/components/EvolutionPairingQR";
import { api } from "@/services/api";
import type { EvolutionConfig } from "@/types";

const STATUS_LABEL: Record<string, string> = {
  not_connected: "Não conectado",
  creating: "Criando instância",
  qr_pending: "Gerando QR Code",
  awaiting_scan: "Aguardando leitura",
  connecting: "Conectando",
  connected: "Conectado",
  disconnected: "Desconectado",
  session_expired: "Sessão expirada",
  error: "Erro de conexão",
};

/**
 * Etapa 67 — experiência simples de conexão do WhatsApp para empresas clientes de um
 * comprador White Label com Evolution API própria. O cliente final nunca vê URL, API Key
 * ou configurações técnicas: apenas GERAR QR CODE, status, número conectado e desconectar.
 */
export function PartnerManagedWhatsApp({
  config,
  onRefresh,
}: {
  config: EvolutionConfig;
  onRefresh: () => Promise<void>;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [status, setStatus] = useState<string>(config.partner_instance_status || "not_connected");
  const [phone, setPhone] = useState<string>(config.partner_phone || "");
  const [pending, setPending] = useState<"qr" | "status" | "disconnect" | null>(null);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    setStatus(config.partner_instance_status || "not_connected");
    setPhone(config.partner_phone || "");
  }, [config.partner_instance_status, config.partner_phone]);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const startPolling = () => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    let attempts = 0;
    pollRef.current = window.setInterval(() => {
      attempts += 1;
      if (attempts > 20) {
        if (pollRef.current) window.clearInterval(pollRef.current);
        return;
      }
      void api
        .controlEvolution("status")
        .then((res) => {
          if (res.state === "open") {
            setStatus("connected");
            setQr(null);
            setFeedback({ error: false, text: "WhatsApp conectado com sucesso." });
            if (pollRef.current) window.clearInterval(pollRef.current);
            void onRefresh();
          }
        })
        .catch(() => undefined);
    }, 4000);
  };

  const generateQr = async () => {
    setPending("qr");
    setFeedback(null);
    setQr(null);
    try {
      const res = await api.controlEvolution("qr");
      if (res.qr_code) {
        setQr(res.qr_code);
        setStatus("awaiting_scan");
        setFeedback({ error: false, text: "Escaneie o QR Code com o WhatsApp do celular." });
        startPolling();
      } else if (res.state === "open") {
        setStatus("connected");
        setFeedback({ error: false, text: "WhatsApp já está conectado." });
      } else {
        setFeedback({ error: true, text: "O servidor não retornou QR Code. Tente atualizar." });
      }
    } catch (err) {
      setFeedback({
        error: true,
        text: err instanceof Error ? err.message : "Não foi possível gerar o QR Code.",
      });
    } finally {
      setPending(null);
    }
  };

  const refreshStatus = async () => {
    setPending("status");
    try {
      const res = await api.controlEvolution("status");
      setStatus(res.state === "open" ? "connected" : res.state === "close" ? "disconnected" : res.state);
      await onRefresh();
    } catch (err) {
      setFeedback({
        error: true,
        text: err instanceof Error ? err.message : "Não foi possível consultar o status.",
      });
    } finally {
      setPending(null);
    }
  };

  const disconnect = async () => {
    if (!window.confirm("Desconectar o WhatsApp desta empresa? Nenhuma mensagem será enviada.")) return;
    setPending("disconnect");
    try {
      await api.controlEvolution("disconnect");
      setQr(null);
      setStatus("disconnected");
      setFeedback({ error: false, text: "WhatsApp desconectado." });
      await onRefresh();
    } catch (err) {
      setFeedback({
        error: true,
        text: err instanceof Error ? err.message : "Não foi possível desconectar.",
      });
    } finally {
      setPending(null);
    }
  };

  const tone =
    status === "connected"
      ? { bg: "var(--good-soft)", fg: "var(--good)" }
      : status === "error" || status === "session_expired"
        ? { bg: "var(--bad-soft)", fg: "var(--bad)" }
        : { bg: "var(--noir-2)", fg: "var(--ink-2)" };

  return (
    <div className="space-y-4">
      <div className="cf-card-subtle p-4 text-sm space-y-2">
        <p>
          <strong>WhatsApp da empresa: {config.partner_phone || "número ainda não conectado"}</strong>
        </p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          A conexão é gerenciada pelo seu provedor White Label. Você não precisa informar URL nem
          API Key: basta gerar o QR Code e escanear com o WhatsApp do celular.
        </p>
        <p className="flex items-center gap-2 text-xs">
          <span className="px-2 py-1 rounded-full" style={{ backgroundColor: tone.bg, color: tone.fg }}>
            {STATUS_LABEL[status] ?? status}
          </span>
          {config.last_checked_at ? (
            <span style={{ color: "var(--ink-3)" }}>
              Última verificação: {new Date(config.last_checked_at).toLocaleString("pt-BR")}
            </span>
          ) : null}
        </p>
        {config.last_error ? (
          <p role="alert" className="text-xs" style={{ color: "var(--bad)" }}>
            {config.last_error}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void generateQr()}
          className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
        >
          {pending === "qr" ? <Loader2 className="size-4 animate-spin" /> : <QrCode className="size-4" />}
          {qr ? "Atualizar QR Code" : "Gerar QR Code"}
        </button>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void refreshStatus()}
          className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2"
        >
          {pending === "status" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          Atualizar status
        </button>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void generateQr()}
          className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2"
        >
          <Plug className="size-4" /> Reconectar
        </button>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void disconnect()}
          className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2"
        >
          {pending === "disconnect" ? <Loader2 className="size-4 animate-spin" /> : <Unplug className="size-4" />}
          Desconectar
        </button>
      </div>

      {feedback ? (
        <p
          role={feedback.error ? "alert" : "status"}
          className="cf-card-subtle p-3 text-sm"
          style={{ color: feedback.error ? "var(--bad)" : "var(--good)" }}
        >
          {feedback.text}
        </p>
      ) : null}

      {qr ? <EvolutionPairingQR code={qr} /> : null}
    </div>
  );
}
