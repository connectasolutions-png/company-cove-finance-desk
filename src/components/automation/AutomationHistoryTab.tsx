import React from "react";
import { RefreshCw } from "lucide-react";
import { Pagination } from "@/components/Pagination";
import type { MessageLog } from "@/types";
import { formatDateTimeBR, formatPhoneBR } from "@/utils/validators";

interface Props {
  messages: MessageLog[];
  msgPage: number;
  msgLimit: number;
  msgTotal: number;
  msgTotalPages: number;
  msgLoading: boolean;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  onRefresh: () => Promise<void>;
  notify: (message: string, tone?: "good" | "bad" | "warn" | "info") => void;
}

const AutomationHistoryTab: React.FC<Props> = ({
  messages,
  msgPage,
  msgLimit,
  msgTotal,
  msgTotalPages,
  msgLoading,
  onPageChange,
  onLimitChange,
  onRefresh,
  notify,
}) => (
  <section data-auto-anim className="cf-card overflow-hidden">
    <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: "var(--line)" }}>
      <h2 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
        Histórico de Disparos e Webhook ({msgTotal})
      </h2>
      <button
        type="button"
        disabled={msgLoading}
        onClick={async () => {
          await onRefresh();
          notify("Histórico atualizado.", "info");
        }}
        className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${msgLoading ? "animate-spin" : ""}`} />
        Atualizar
      </button>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[700px]">
        <thead>
          <tr className="border-b text-xs" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
            <th className="py-3 px-4 font-semibold">Data</th>
            <th className="py-3 px-4 font-semibold">WhatsApp</th>
            <th className="py-3 px-4 font-semibold">Evento · Direção</th>
            <th className="py-3 px-4 font-semibold">Mensagem</th>
            <th className="py-3 px-4 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y text-xs" style={{ borderColor: "var(--line)" }}>
          {messages.map((m) => (
            <tr key={m.id}>
              <td className="py-3 px-4 font-mono-num whitespace-nowrap" style={{ color: "var(--ink-3)" }}>
                {formatDateTimeBR(m.created_at)}
              </td>
              <td className="py-3 px-4 font-mono-num whitespace-nowrap" style={{ color: "var(--ink)" }}>
                {formatPhoneBR(m.phone_sanitized)}
              </td>
              <td className="py-3 px-4 whitespace-nowrap" style={{ color: "var(--ink-2)" }}>
                {m.event_type} · {m.direction === "inbound" ? "Entrada" : "Saída"}
                {m.media_sent ? " · QR PNG" : ""}
              </td>
              <td className="py-3 px-4 max-w-md truncate" style={{ color: "var(--ink-2)" }} title={m.message}>
                {m.message}
              </td>
              <td className="py-3 px-4 font-semibold whitespace-nowrap">
                <span
                  style={{
                    color:
                      m.status === "sent" || m.status === "received"
                        ? "var(--good)"
                        : m.status === "failed"
                          ? "var(--bad)"
                          : "var(--warn)",
                  }}
                >
                  {m.status === "sent"
                    ? "Enviado"
                    : m.status === "received"
                      ? "Recebido"
                      : m.status === "failed"
                        ? "Falha"
                        : "Anti-Ban"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <Pagination
      page={msgPage}
      limit={msgLimit}
      total={msgTotal}
      totalPages={msgTotalPages}
      loading={msgLoading}
      onPageChange={onPageChange}
      onLimitChange={onLimitChange}
    />
  </section>
);

export default AutomationHistoryTab;
