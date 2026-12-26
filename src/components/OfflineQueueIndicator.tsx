import React, { useCallback, useEffect, useState } from "react";
import { CloudOff, RefreshCw, WifiOff } from "lucide-react";
import {
  flushQueue,
  listQueuedActions,
  onQueueChange,
  type QueuedAction,
} from "@/lib/offlineQueue";

/**
 * Etapa 69 — Indicador da fila offline do PWA.
 * Mostra quando o app está sem conexão e quantas ações estão aguardando sincronização.
 */
export const OfflineQueueIndicator: React.FC = () => {
  const [online, setOnline] = useState(true);
  const [items, setItems] = useState<QueuedAction[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<string>("");

  const refresh = useCallback(async () => {
    setItems(await listQueuedActions());
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await flushQueue();
      await refresh();
      if (res.sent > 0) {
        setLastResult(`${res.sent} ação(ões) sincronizada(s).`);
        window.setTimeout(() => setLastResult(""), 4000);
      }
    } finally {
      setSyncing(false);
    }
  }, [refresh]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setOnline(navigator.onLine !== false);
    void refresh();
    const off = onQueueChange(() => void refresh());
    const goOnline = () => {
      setOnline(true);
      void sync();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      off();
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [refresh, sync]);

  if (online && items.length === 0 && !lastResult) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-4 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold"
      style={{
        backgroundColor: "var(--card)",
        color: "var(--ink)",
        boxShadow: "var(--shadow-md), inset 0 0 0 1px var(--line-2)",
      }}
    >
      {!online ? (
        <WifiOff className="w-4 h-4" style={{ color: "var(--warn)" }} />
      ) : items.length > 0 ? (
        <CloudOff className="w-4 h-4" style={{ color: "var(--info)" }} />
      ) : (
        <RefreshCw className="w-4 h-4" style={{ color: "var(--good)" }} />
      )}
      <span>
        {!online
          ? `Sem conexão${items.length ? ` · ${items.length} ação(ões) na fila` : ""}`
          : items.length > 0
            ? `${items.length} ação(ões) aguardando sincronização`
            : lastResult}
      </span>
      {online && items.length > 0 ? (
        <button
          type="button"
          onClick={() => void sync()}
          disabled={syncing}
          className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
        >
          <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
          Sincronizar
        </button>
      ) : null}
    </div>
  );
};
