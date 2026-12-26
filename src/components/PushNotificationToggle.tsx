import React from "react";
import { BellRing, BellOff } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { useMemberAccess } from "@/hooks/useMemberAccess";

/**
 * Alterna as notificações push do PWA (cobrança paga, vencimento, mensagens recebidas).
 * Aparece apenas quando o navegador suporta notificações, o usuário não bloqueou
 * e o recurso pwa_push está incluído no plano/empresa (Etapa 72).
 */
export const PushNotificationToggle: React.FC<{ className?: string }> = ({ className = "" }) => {
  const { supported, permission, enabled, busy, webPush, enable, disable, sendTest } =
    usePushNotifications();
  const { canFeature } = useMemberAccess();
  const [testMsg, setTestMsg] = React.useState("");

  if (!supported || permission === "denied" || permission === "unsupported") return null;
  if (!canFeature("pwa_push")) return null;

  const onTest = async () => {
    try {
      const res = await sendTest();
      setTestMsg(
        res.sent > 0
          ? `Teste enviado para ${res.sent} dispositivo(s).`
          : "Nenhum dispositivo recebeu o teste.",
      );
    } catch (err) {
      setTestMsg(err instanceof Error ? err.message : "Não foi possível enviar o teste.");
    }
    window.setTimeout(() => setTestMsg(""), 5000);
  };

  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => void (enabled ? disable() : enable())}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-60 ${className}`}
        style={{
          backgroundColor: enabled ? "var(--accent-soft)" : "var(--card-2)",
          color: enabled ? "var(--accent)" : "var(--ink-2)",
          boxShadow: "inset 0 0 0 1px var(--line-2)",
        }}
        title={
          enabled
            ? "Notificações ativadas — clique para desativar"
            : webPush
              ? "Ativar notificações push (funcionam mesmo com o app fechado)"
              : "Ativar notificações de cobrança, vencimento e mensagens"
        }
      >
        {enabled ? <BellRing className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
        {enabled ? (webPush ? "Push ativo" : "Notificações ativas") : "Ativar notificações"}
      </button>
      {enabled && webPush ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onTest()}
          className="px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-60"
          style={{
            backgroundColor: "var(--card-2)",
            color: "var(--ink-2)",
            boxShadow: "inset 0 0 0 1px var(--line-2)",
          }}
          title="Enviar uma notificação de teste para este dispositivo"
        >
          Testar
        </button>
      ) : null}
      {testMsg ? (
        <span className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          {testMsg}
        </span>
      ) : null}
    </div>
  );
};
