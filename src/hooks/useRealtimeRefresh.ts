import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/context/AppContext";

/**
 * Etapa 73 — Atualização em tempo real (Supabase Realtime).
 * Assina alterações nas tabelas informadas, filtradas pela empresa atual,
 * e chama `onChange` (com debounce) para recarregar os dados da tela sem refresh manual.
 * Falhas de conexão são silenciosas: a tela continua funcionando com recarga normal.
 */
export function useRealtimeRefresh(
  tables: string[],
  onChange: () => void,
  options?: { enabled?: boolean; debounceMs?: number },
): void {
  const { workspace, isDemo } = useApp();
  const workspaceId = workspace?.id ?? null;
  const enabled = options?.enabled ?? true;
  const debounceMs = options?.debounceMs ?? 900;
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  const tablesKey = tables.join(",");

  useEffect(() => {
    if (!enabled || isDemo || !workspaceId) return;
    if (typeof window === "undefined") return;

    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        callbackRef.current();
      }, debounceMs);
    };

    const channelName = `cf-realtime-${workspaceId}-${tablesKey.replace(/[^a-z0-9]/gi, "-")}`;
    let channel = supabase.channel(channelName);

    for (const table of tablesKey.split(",").filter(Boolean)) {
      channel = channel.on(
        // @ts-expect-error — assinatura dinâmica de postgres_changes por tabela
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: `workspace_id=eq.${workspaceId}`,
        },
        schedule,
      );
    }

    try {
      channel.subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          // Sem Realtime disponível: segue com recarga manual.
        }
      });
    } catch {
      // Ambiente sem suporte a Realtime — ignora.
    }

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      try {
        void supabase.removeChannel(channel);
      } catch {
        // ignora
      }
    };
  }, [enabled, isDemo, workspaceId, tablesKey, debounceMs]);
}
