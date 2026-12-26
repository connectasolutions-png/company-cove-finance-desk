import React from "react";
import { BellRing, BellOff } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";

/**
 * Alterna as notificações push do PWA (cobrança paga, vencimento, mensagens recebidas).
 * Aparece apenas quando o navegador suporta notificações e o usuário não bloqueou.
 */
export const PushNotificationToggle: React.FC<{ className?: string }> = ({ className = "" }) => {
  const { supported, permission, enabled, busy, enable, disable } = usePushNotifications();

  if (!supported || permission === "denied" || permission === "unsupported") return null;

  return (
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
          : "Ativar notificações de cobrança, vencimento e mensagens"
      }
    >
      {enabled ? <BellRing className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
      {enabled ? "Notificações ativas" : "Ativar notificações"}
    </button>
  );
};
