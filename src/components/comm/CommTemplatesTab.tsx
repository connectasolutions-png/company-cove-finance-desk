import React, { useCallback, useEffect, useState } from "react";
import { FileText, Save } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commApi } from "@/services/comm";

const CHANNELS = [
  { key: "email", label: "E-mail" },
  { key: "sms", label: "SMS" },
  { key: "whatsapp", label: "WhatsApp" },
];

export const CommTemplatesTab: React.FC = () => {
  const { notify } = useApp();
  const [defs, setDefs] = useState<Array<Record<string, unknown>>>([]);
  const [custom, setCustom] = useState<Array<Record<string, unknown>>>([]);
  const [channel, setChannel] = useState("email");
  const [selectedKey, setSelectedKey] = useState("due_reminder");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cat, list] = await Promise.all([commApi.catalog(), commApi.templates()]);
      setDefs((cat.templates as Array<Record<string, unknown>>) ?? []);
      setCustom(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar modelos.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const def = defs.find((d) => d["key"] === selectedKey);
    const saved = custom.find((c) => c["template_key"] === selectedKey && c["channel"] === channel);
    setSubject(String(saved?.["subject"] ?? def?.["subject"] ?? ""));
    setBody(String(saved?.["body"] ?? def?.["text"] ?? ""));
  }, [selectedKey, channel, defs, custom]);

  async function save() {
    setBusy(true);
    try {
      await commApi.saveTemplate({
        template_key: selectedKey,
        channel,
        name: String(defs.find((d) => d["key"] === selectedKey)?.["name"] ?? selectedKey),
        subject,
        body,
        is_active: true,
      });
      notify("Modelo salvo para esta empresa.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar modelo.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="cf-card p-6 h-64 animate-pulse" />;

  return (
    <div className="space-y-4">
      <section className="cf-card p-5">
        <h3 className="font-display font-bold text-base flex items-center gap-2">
          <FileText className="w-4 h-4" /> Modelos de mensagem
        </h3>
        <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
          Personalize assunto e texto por empresa. O e-mail é montado em HTML responsivo com a identidade
          visual da empresa, nome do cliente, valor, vencimento, identificação da cobrança, link seguro de
          pagamento, QR Code PIX (quando aplicável), instruções e contato de suporte.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="cf-card p-4 space-y-2">
          <label className="text-xs space-y-1 block">
            <span style={{ color: "var(--ink-2)" }}>Canal</span>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              className="cf-input w-full px-3 py-2 text-sm"
            >
              {CHANNELS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1 max-h-[420px] overflow-y-auto">
            {defs.map((d) => {
              const key = String(d["key"]);
              const active = key === selectedKey;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedKey(key)}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs transition-colors"
                  style={{
                    backgroundColor: active ? "var(--card-3)" : "transparent",
                    color: active ? "var(--ink)" : "var(--ink-2)",
                  }}
                >
                  {String(d["name"] ?? key)}
                </button>
              );
            })}
          </div>
        </section>

        <section className="cf-card p-5 lg:col-span-2 space-y-3">
          <label className="text-xs space-y-1 block">
            <span style={{ color: "var(--ink-2)" }}>Assunto</span>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs space-y-1 block">
            <span style={{ color: "var(--ink-2)" }}>Corpo da mensagem</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={14}
              className="cf-input w-full px-3 py-2 text-sm font-mono"
            />
          </label>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Variáveis: {"{primeiro_nome}"}, {"{nome_completo}"}, {"{descricao}"}, {"{valor}"},{" "}
            {"{vencimento}"}, {"{dias_atraso}"}, {"{codigo_cobranca}"}, {"{link_pagamento}"},{" "}
            {"{link_portal}"}, {"{codigo_pix}"}, {"{linha_digitavel}"}, {"{link_boleto}"},{" "}
            {"{comprovante}"}, {"{suporte}"}.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Save className="w-4 h-4" /> Salvar modelo
          </button>
        </section>
      </div>
    </div>
  );
};
