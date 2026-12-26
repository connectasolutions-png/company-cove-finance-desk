import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Square } from "lucide-react";
import { api } from "@/services/api";
import type { Client, EvolutionConfig } from "@/types";
import {
  computeRandomDelayMs,
  estimateCampaignDurationSec,
  formatDurationSec,
  resolveSpintax,
} from "@/utils/antiban";
import { formatPhoneBR, sanitizePhoneNumber } from "@/utils/validators";
import type { BulkRecipient } from "./automationTabs";

interface Props {
  clients: Client[];
  evoConfig: EvolutionConfig;
  notify: (message: string, tone?: "good" | "bad" | "warn" | "info") => void;
  onFinished: () => Promise<void>;
}

const AutomationBulkTab: React.FC<Props> = ({ clients, evoConfig, notify, onFinished }) => {
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [pastedNumbers, setPastedNumbers] = useState("");
  const [bulkMessage, setBulkMessage] = useState(
    "{Olá|Oi|Bom dia} {{nome}}! Lembrando que sua fatura vence em breve. Responda esta mensagem se precisar da 2ª via do PIX.",
  );
  const [spintaxSeed, setSpintaxSeed] = useState(0);
  const [bulkRecipients, setBulkRecipients] = useState<BulkRecipient[]>([]);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkPaused, setBulkPaused] = useState(false);
  const [bulkCountdownLabel, setBulkCountdownLabel] = useState("");
  const bulkControlRef = useRef({ paused: false, cancelled: false });
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      bulkControlRef.current.cancelled = true;
    };
  }, []);

  const previewRecipients = useMemo((): BulkRecipient[] => {
    const out: BulkRecipient[] = [];
    const seen = new Set<string>();

    for (const cid of selectedClientIds) {
      const c = clients.find((item) => item.id === cid);
      if (!c) continue;
      const check = sanitizePhoneNumber(c.phone_sanitized || c.phone_raw);
      if (check.sanitized && seen.has(check.sanitized)) continue;
      if (check.sanitized) seen.add(check.sanitized);
      out.push({
        id: `c-${c.id}`,
        name: c.name,
        phoneRaw: c.phone_raw || c.phone_sanitized,
        sanitized: check.sanitized,
        valid: check.valid,
        error: check.error,
        clientId: c.id,
        status: "pending",
      });
    }

    const lines = pastedNumbers
      .split(/\r?\n|,|;/)
      .map((l) => l.trim())
      .filter(Boolean);

    lines.forEach((raw, idx) => {
      const [partA, partB] = raw.includes("|") ? raw.split("|").map((s) => s.trim()) : [raw, ""];
      const phonePart = partB ? partB : partA;
      const namePart = partB ? partA : `Contato ${idx + 1}`;
      const check = sanitizePhoneNumber(phonePart);
      if (check.sanitized && seen.has(check.sanitized)) return;
      if (check.sanitized) seen.add(check.sanitized);
      out.push({
        id: `p-${idx}-${phonePart}`,
        name: namePart,
        phoneRaw: phonePart,
        sanitized: check.sanitized,
        valid: check.valid,
        error: check.error,
        status: "pending",
      });
    });

    return out;
  }, [selectedClientIds, clients, pastedNumbers]);

  const validBulkCount = useMemo(
    () => previewRecipients.filter((r) => r.valid).length,
    [previewRecipients],
  );

  const estimatedBulkSec = useMemo(
    () => estimateCampaignDurationSec(validBulkCount, evoConfig),
    [validBulkCount, evoConfig],
  );

  const spintaxPreview = useMemo(() => {
    void spintaxSeed;
    return resolveSpintax(bulkMessage.replace(/\{\{nome\}\}/g, "Mariana"));
  }, [bulkMessage, spintaxSeed]);

  const waitWithControl = async (ms: number, labelPrefix: string): Promise<boolean> => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (bulkControlRef.current.cancelled || unmountedRef.current) return false;
      if (bulkControlRef.current.paused) {
        setBulkCountdownLabel("Pausado pelo operador");
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      const remSec = Math.max(1, Math.ceil((ms - (Date.now() - start)) / 1000));
      setBulkCountdownLabel(`${labelPrefix} (${remSec}s)`);
      await new Promise((r) => setTimeout(r, 250));
    }
    return !bulkControlRef.current.cancelled && !unmountedRef.current;
  };

  const handleStartBulk = async () => {
    const validList = previewRecipients.filter((r) => r.valid);
    if (validList.length === 0) {
      notify("Selecione ao menos um cliente ou número válido para iniciar o disparo.", "warn");
      return;
    }
    if (!bulkMessage.trim()) {
      notify("Escreva o texto da campanha.", "warn");
      return;
    }

    bulkControlRef.current = { paused: false, cancelled: false };
    setBulkPaused(false);
    setBulkRunning(true);
    setBulkRecipients(previewRecipients);

    let sentInBatch = 0;
    let dispatchedCount = 0;

    for (let i = 0; i < previewRecipients.length; i++) {
      if (bulkControlRef.current.cancelled || unmountedRef.current) break;

      while (
        bulkControlRef.current.paused &&
        !bulkControlRef.current.cancelled &&
        !unmountedRef.current
      ) {
        setBulkCountdownLabel("Campanha pausada");
        await new Promise((r) => setTimeout(r, 300));
      }
      if (bulkControlRef.current.cancelled || unmountedRef.current) break;

      const rec = previewRecipients[i];
      if (!rec.valid || !rec.sanitized) {
        setBulkRecipients((prev) =>
          prev.map((item) =>
            item.id === rec.id
              ? { ...item, status: "skipped", detail: rec.error || "Número inválido" }
              : item,
          ),
        );
        continue;
      }

      setBulkRecipients((prev) =>
        prev.map((item) => (item.id === rec.id ? { ...item, status: "sending" } : item)),
      );
      setBulkCountdownLabel(`Enviando para ${rec.name}...`);

      try {
        const finalMsg = evoConfig.spintax_enabled ? resolveSpintax(bulkMessage) : bulkMessage;
        await api.sendWhatsAppMessage({
          phone: rec.sanitized,
          message: finalMsg,
          recipient_name: rec.name,
          client_id: rec.clientId,
          event_type: "bulk",
        });
        dispatchedCount += 1;
        sentInBatch += 1;
        setBulkRecipients((prev) =>
          prev.map((item) =>
            item.id === rec.id ? { ...item, status: "sent", detail: "Enviado" } : item,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Falha no envio";
        setBulkRecipients((prev) =>
          prev.map((item) =>
            item.id === rec.id ? { ...item, status: "failed", detail: msg } : item,
          ),
        );
      }

      const hasMore = previewRecipients.slice(i + 1).some((r) => r.valid);
      if (hasMore && evoConfig.antiban_enabled) {
        if (evoConfig.batch_size > 0 && sentInBatch >= evoConfig.batch_size) {
          sentInBatch = 0;
          const ok = await waitWithControl(
            evoConfig.batch_pause_sec * 1000,
            "Pausa entre lotes Anti-Ban",
          );
          if (!ok) break;
        } else {
          const delayMs = computeRandomDelayMs(
            Math.min(evoConfig.delay_min_sec, 4),
            Math.min(evoConfig.delay_max_sec, 6),
          );
          const ok = await waitWithControl(delayMs, "Cadência Anti-Ban");
          if (!ok) break;
        }
      }
    }

    if (!unmountedRef.current) {
      setBulkRunning(false);
      setBulkCountdownLabel("");
      notify(
        bulkControlRef.current.cancelled
          ? `Campanha interrompida após ${dispatchedCount} envio(s).`
          : `Campanha finalizada: ${dispatchedCount} mensagem(ns) enviada(s).`,
        "good",
      );
      await onFinished();
    }
  };

  const queue = bulkRunning || bulkRecipients.length > 0 ? bulkRecipients : previewRecipients;

  return (
    <section data-auto-anim className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 cf-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
              Disparo Cadenciado em Massa
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
              Validação prévia de números BR, variação Spintax automática e pausa/retomada em tempo
              real.
            </p>
          </div>
          <span className="font-mono-num text-xs font-bold shrink-0" style={{ color: "var(--accent)" }}>
            {validBulkCount} válido(s) · ~{formatDurationSec(estimatedBulkSec)}
          </span>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
              Selecionar clientes ({selectedClientIds.length})
            </label>
            <button
              type="button"
              onClick={() =>
                setSelectedClientIds(
                  selectedClientIds.length === clients.length ? [] : clients.map((c) => c.id),
                )
              }
              className="text-xs font-semibold"
              style={{ color: "var(--accent)" }}
            >
              {selectedClientIds.length === clients.length ? "Desmarcar todos" : "Selecionar todos"}
            </button>
          </div>
          <div
            className="max-h-36 overflow-y-auto rounded-xl border p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5"
            style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
          >
            {clients.map((c) => {
              const checked = selectedClientIds.includes(c.id);
              return (
                <label
                  key={c.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={bulkRunning}
                    onChange={() =>
                      setSelectedClientIds((prev) =>
                        checked ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                      )
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span className="truncate font-medium" style={{ color: "var(--ink)" }}>
                    {c.name}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
            Ou colar números avulsos (um por linha — opcional Nome | Telefone)
          </label>
          <textarea
            rows={3}
            disabled={bulkRunning}
            value={pastedNumbers}
            onChange={(e) => setPastedNumbers(e.target.value)}
            placeholder={"João Silva | (11) 99988-7766\n21988776655"}
            className="cf-input w-full px-3.5 py-2 text-xs font-mono-num resize-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
              Mensagem da campanha (Spintax + {"{{nome}}"})
            </label>
            <button
              type="button"
              onClick={() => setSpintaxSeed((s) => s + 1)}
              className="text-xs font-semibold"
              style={{ color: "var(--accent)" }}
            >
              Sortear variação
            </button>
          </div>
          <textarea
            rows={3}
            disabled={bulkRunning}
            value={bulkMessage}
            onChange={(e) => setBulkMessage(e.target.value)}
            className="cf-input w-full px-3.5 py-2.5 text-sm resize-none"
          />
          <div className="cf-card-subtle p-3 mt-2 text-xs" style={{ color: "var(--ink-2)" }}>
            <span className="font-semibold" style={{ color: "var(--ink-3)" }}>
              Prévia Spintax:{" "}
            </span>
            {spintaxPreview}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!bulkRunning ? (
            <button
              type="button"
              disabled={validBulkCount === 0}
              onClick={() => void handleStartBulk()}
              className="cf-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
            >
              <Play className="w-4 h-4" />
              Iniciar Disparo ({validBulkCount})
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  bulkControlRef.current.paused = !bulkControlRef.current.paused;
                  setBulkPaused(bulkControlRef.current.paused);
                }}
                className="cf-btn-secondary px-4 py-2.5 text-sm inline-flex items-center gap-2"
              >
                {bulkPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                {bulkPaused ? "Retomar" : "Pausar"}
              </button>
              <button
                type="button"
                onClick={() => {
                  bulkControlRef.current.cancelled = true;
                }}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2"
                style={{ backgroundColor: "var(--bad)" }}
              >
                <Square className="w-4 h-4" />
                Cancelar
              </button>
            </>
          )}
          {bulkCountdownLabel && (
            <span className="text-xs font-semibold ml-1" style={{ color: "var(--accent)" }}>
              {bulkCountdownLabel}
            </span>
          )}
        </div>
      </div>

      <aside className="lg:col-span-5 cf-card p-5 space-y-3">
        <h3 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
          Fila de Validação & Progresso
        </h3>
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {queue.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--ink-3)" }}>
              Selecione clientes ou cole telefones para pré-validar a fila.
            </p>
          ) : (
            queue.map((r) => (
              <div
                key={r.id}
                className="p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate" style={{ color: "var(--ink)" }}>
                    {r.name}
                  </p>
                  <p className="font-mono-num text-[11px] truncate" style={{ color: "var(--ink-3)" }}>
                    {r.sanitized ? formatPhoneBR(r.sanitized) : r.phoneRaw}
                  </p>
                </div>
                <span
                  className="font-semibold shrink-0"
                  style={{
                    color:
                      r.status === "sent"
                        ? "var(--good)"
                        : r.status === "failed" || !r.valid
                          ? "var(--bad)"
                          : r.status === "sending"
                            ? "var(--accent)"
                            : "var(--ink-3)",
                  }}
                >
                  {!r.valid
                    ? "Inválido"
                    : r.status === "sent"
                      ? "Enviado"
                      : r.status === "sending"
                        ? "Enviando..."
                        : r.status === "failed"
                          ? "Falhou"
                          : "Pronto"}
                </span>
              </div>
            ))
          )}
        </div>
      </aside>
    </section>
  );
};

export default AutomationBulkTab;
