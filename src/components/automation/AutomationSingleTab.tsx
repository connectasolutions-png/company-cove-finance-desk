import React, { useMemo, useState } from "react";
import { Send } from "lucide-react";
import { api } from "@/services/api";
import type { Client, EvolutionConfig } from "@/types";
import { resolveSpintax } from "@/utils/antiban";
import { formatPhoneBR, sanitizePhoneNumber } from "@/utils/validators";

interface Props {
  clients: Client[];
  evoConfig: EvolutionConfig;
  notify: (message: string, tone?: "good" | "bad" | "warn" | "info") => void;
  onSent: () => Promise<void>;
}

const AutomationSingleTab: React.FC<Props> = ({ clients, evoConfig, notify, onSent }) => {
  const [singlePhone, setSinglePhone] = useState("");
  const [singleName, setSingleName] = useState("");
  const [singleMsg, setSingleMsg] = useState(
    "{Olá|Oi} {{nome}}, tudo bem? Passando para confirmar o recebimento da sua cobrança PIX.",
  );
  const [singleSending, setSingleSending] = useState(false);

  const singlePhoneCheck = useMemo(() => {
    if (!singlePhone.trim()) return null;
    return sanitizePhoneNumber(singlePhone);
  }, [singlePhone]);

  const handleSendSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singlePhoneCheck?.valid) {
      notify(singlePhoneCheck?.error || "Informe um WhatsApp brasileiro válido.", "warn");
      return;
    }
    if (!singleMsg.trim()) {
      notify("Digite a mensagem a enviar.", "warn");
      return;
    }
    if (
      !window.confirm(
        "Enviar esta mensagem real pelo WhatsApp para o número informado? Confira o destinatário e o conteúdo antes de confirmar.",
      )
    )
      return;
    setSingleSending(true);
    try {
      const rendered = evoConfig.spintax_enabled ? resolveSpintax(singleMsg) : singleMsg;
      await api.sendWhatsAppMessage({
        phone: singlePhone,
        message: rendered,
        recipient_name: singleName.trim() || "Cliente",
        event_type: "manual",
      });
      notify("Mensagem enviada via Evolution API!", "good");
      await onSent();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao enviar mensagem.", "bad");
    } finally {
      setSingleSending(false);
    }
  };

  return (
    <section data-auto-anim className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <form onSubmit={handleSendSingle} className="lg:col-span-7 cf-card p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
            Disparo Individual via Evolution API
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
            Validação automática de DDD brasileiro (+55), variação Spintax e proteção de cota no
            servidor.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
              WhatsApp do destinatário *
            </label>
            <input
              type="tel"
              value={singlePhone}
              onChange={(e) => setSinglePhone(e.target.value)}
              placeholder="(11) 98765-4321"
              className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
            />
            {singlePhoneCheck && (
              <p
                className="text-[11px] mt-1 font-medium"
                style={{ color: singlePhoneCheck.valid ? "var(--good)" : "var(--bad)" }}
              >
                {singlePhoneCheck.valid
                  ? `Formatado: ${formatPhoneBR(singlePhoneCheck.sanitized)}`
                  : singlePhoneCheck.error}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
              Nome (para {"{{nome}}"})
            </label>
            <input
              type="text"
              value={singleName}
              onChange={(e) => setSingleName(e.target.value)}
              placeholder="Ex.: Mariana"
              className="cf-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--ink-2)" }}>
            Mensagem (suporta Spintax {"{Olá|Oi}"})
          </label>
          <textarea
            rows={4}
            value={singleMsg}
            onChange={(e) => setSingleMsg(e.target.value)}
            className="cf-input w-full px-3.5 py-2.5 text-sm resize-none"
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              const first = clients[0];
              if (first) {
                setSinglePhone(first.phone_sanitized);
                setSingleName(first.name);
              }
            }}
            className="cf-btn-secondary px-3 py-2 text-xs"
          >
            Preencher com cliente
          </button>
          <button
            type="submit"
            disabled={singleSending}
            className="cf-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
          >
            <Send className="w-4 h-4" />
            {singleSending ? "Enviando..." : "Enviar WhatsApp"}
          </button>
        </div>
      </form>

      <aside className="lg:col-span-5 cf-card p-5 space-y-4">
        <h3 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
          Proteção Anti-Ban Ativa
        </h3>
        <div className="space-y-2.5 text-xs">
          <div className="flex justify-between py-2 border-b" style={{ borderColor: "var(--line)" }}>
            <span style={{ color: "var(--ink-3)" }}>Cadência aleatória</span>
            <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
              {evoConfig.delay_min_sec}s – {evoConfig.delay_max_sec}s
            </span>
          </div>
          <div className="flex justify-between py-2 border-b" style={{ borderColor: "var(--line)" }}>
            <span style={{ color: "var(--ink-3)" }}>Pausa por lote</span>
            <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
              {evoConfig.batch_pause_sec}s a cada {evoConfig.batch_size} envios
            </span>
          </div>
          <div className="flex justify-between py-2 border-b" style={{ borderColor: "var(--line)" }}>
            <span style={{ color: "var(--ink-3)" }}>Horário de descanso (BRT)</span>
            <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
              {evoConfig.quiet_hours_enabled
                ? `${evoConfig.quiet_start_hour}h às ${evoConfig.quiet_end_hour}h`
                : "Desativado"}
            </span>
          </div>
          <div className="flex justify-between py-2">
            <span style={{ color: "var(--ink-3)" }}>Deduplicação de campanha</span>
            <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
              {evoConfig.dedup_window_hours}h
            </span>
          </div>
        </div>
      </aside>
    </section>
  );
};

export default AutomationSingleTab;
