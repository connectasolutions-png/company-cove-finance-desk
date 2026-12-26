import React, { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Bot, FileBadge, Mail, MessageSquareText, RefreshCw, Save, Send } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type FiscalCertificateRow, type WhatsappTemplateRow } from "@/services/financeEcosystem";

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const TPL_STATUS_STYLE: Record<string, string> = {
  approved: "var(--good)",
  pending: "var(--warn)",
  draft: "var(--ink-2)",
  rejected: "var(--bad)",
  paused: "var(--warn)",
  disabled: "var(--ink-2)",
};

export const IntegrationSetupPanel: React.FC = () => {
  const { notify } = useApp();
  const [templates, setTemplates] = useState<WhatsappTemplateRow[]>([]);
  const [certificates, setCertificates] = useState<FiscalCertificateRow[]>([]);
  const [emailSummary, setEmailSummary] = useState<Array<Record<string, unknown>>>([]);
  const [aiHealth, setAiHealth] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState("");
  const [tpl, setTpl] = useState({ name: "", category: "UTILITY", body_text: "", header_text: "", footer_text: "", sample_values: "" });
  const [bindRule, setBindRule] = useState<Record<string, string>>({});
  const [cert, setCert] = useState<{ filename: string; content: string; password: string; format: "pem" | "p12" }>({ filename: "", content: "", password: "", format: "pem" });
  const [fb, setFb] = useState({ fallback_enabled: false, fallback_provider: "openai", fallback_model: "gpt-4o-mini", fallback_api_key: "", monthly_limit_cents: 0 });

  const load = useCallback(async () => {
    try {
      const [t, c, e, h] = await Promise.all([
        financeEcosystemApi.etapa61.whatsappTemplates(),
        financeEcosystemApi.etapa61.fiscalCertificates(),
        financeEcosystemApi.etapa61.emailSummary(),
        financeEcosystemApi.etapa61.aiHealth(),
      ]);
      setTemplates(t);
      setCertificates(c.certificates);
      setEmailSummary(e);
      setAiHealth(h);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar os painéis de configuração.", "bad");
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveTemplate = async () => {
    if (!tpl.name.trim() || tpl.body_text.trim().length < 10) {
      notify("Informe o nome e o corpo do template.", "bad");
      return;
    }
    setBusy("tpl");
    try {
      const sample: Record<string, string> = {};
      for (const pair of tpl.sample_values.split("\n")) {
        const [k, ...rest] = pair.split("=");
        if (k && rest.length > 0) sample[k.trim()] = rest.join("=").trim();
      }
      await financeEcosystemApi.etapa61.whatsappSaveTemplate({
        name: tpl.name.trim().toLowerCase(),
        category: tpl.category,
        body_text: tpl.body_text,
        header_text: tpl.header_text,
        footer_text: tpl.footer_text,
        sample_values: sample,
      });
      notify("Template salvo como rascunho.", "good");
      setTpl({ name: "", category: "UTILITY", body_text: "", header_text: "", footer_text: "", sample_values: "" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao salvar template.", "bad");
    } finally {
      setBusy("");
    }
  };

  const submitTemplate = async (id: string) => {
    setBusy(`submit:${id}`);
    try {
      await financeEcosystemApi.etapa61.whatsappSubmitTemplate(id);
      notify("Template enviado para aprovação da Meta.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao enviar template.", "bad");
    } finally {
      setBusy("");
    }
  };

  const syncTemplates = async () => {
    setBusy("sync");
    try {
      const res = await financeEcosystemApi.etapa61.whatsappSyncStatus();
      notify(`Status consultado na Meta: ${res.checked} verificados, ${res.updated} atualizados.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao consultar status.", "bad");
    } finally {
      setBusy("");
    }
  };

  const bindTemplate = async (id: string) => {
    const rule = (bindRule[id] ?? "").trim();
    if (!rule) {
      notify("Informe a régua de cobrança (ex.: due_reminder).", "bad");
      return;
    }
    setBusy(`bind:${id}`);
    try {
      await financeEcosystemApi.etapa61.whatsappBind(id, rule);
      notify("Template aprovado vinculado à régua.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao vincular template.", "bad");
    } finally {
      setBusy("");
    }
  };

  const saveCertificate = async () => {
    if (cert.content.trim().length < 100) {
      notify("Cole o conteúdo do certificado (PEM ou P12 em base64).", "bad");
      return;
    }
    setBusy("cert");
    try {
      const saved = await financeEcosystemApi.etapa61.fiscalSaveCertificate({
        filename: cert.filename || `certificado.${cert.format}`,
        content: cert.content.trim(),
        password: cert.password,
        format: cert.format,
      });
      notify(`Certificado armazenado (status: ${saved.status}).`, saved.status === "expired" ? "bad" : "good");
      setCert({ filename: "", content: "", password: "", format: "pem" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao salvar certificado.", "bad");
    } finally {
      setBusy("");
    }
  };

  const revalidate = async (id: string) => {
    setBusy(`cert:${id}`);
    try {
      const updated = await financeEcosystemApi.etapa61.fiscalRevalidateCertificate(id);
      notify(`Validade revalidada: ${updated.status}.`, updated.status === "expired" ? "bad" : "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao revalidar certificado.", "bad");
    } finally {
      setBusy("");
    }
  };

  const saveFallback = async () => {
    setBusy("fb");
    try {
      await financeEcosystemApi.etapa61.aiSaveFallback({
        fallback_enabled: fb.fallback_enabled,
        fallback_provider: fb.fallback_provider,
        fallback_model: fb.fallback_model,
        fallback_api_key: fb.fallback_api_key,
        monthly_limit_cents: fb.monthly_limit_cents,
      });
      notify("Configuração de IA salva.", "good");
      setFb({ ...fb, fallback_api_key: "" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao salvar IA.", "bad");
    } finally {
      setBusy("");
    }
  };

  const testFallback = async () => {
    setBusy("fbtest");
    try {
      const res = await financeEcosystemApi.etapa61.aiTestFallback();
      notify(`${res.provider}: ${res.message}`, res.ok ? "good" : "bad");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha no teste do provedor alternativo.", "bad");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-4">
      {/* WhatsApp Cloud — templates */}
      <section className="cf-card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="cf-eyebrow flex items-center gap-2"><MessageSquareText className="w-4 h-4" /> WHATSAPP CLOUD — TEMPLATES</p>
            <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
              Templates com variáveis, envio para aprovação da Meta, consulta de status e vínculo com réguas. A Evolution API continua separada.
            </p>
          </div>
          <button onClick={() => void syncTemplates()} disabled={busy === "sync"} className="cf-btn-secondary px-3 py-2 text-xs flex items-center gap-2">
            <RefreshCw className={`w-3.5 h-3.5 ${busy === "sync" ? "animate-spin" : ""}`} /> Consultar status na Meta
          </button>
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <input value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} placeholder="nome_do_template (minúsculas)" className="cf-input px-3 py-2 text-xs" />
          <select value={tpl.category} onChange={(e) => setTpl({ ...tpl, category: e.target.value })} className="cf-input px-3 py-2 text-xs">
            <option value="UTILITY">UTILITY</option>
            <option value="MARKETING">MARKETING</option>
            <option value="AUTHENTICATION">AUTHENTICATION</option>
          </select>
          <input value={tpl.header_text} onChange={(e) => setTpl({ ...tpl, header_text: e.target.value })} placeholder="Cabeçalho (opcional)" className="cf-input px-3 py-2 text-xs" />
          <input value={tpl.footer_text} onChange={(e) => setTpl({ ...tpl, footer_text: e.target.value })} placeholder="Rodapé (opcional)" className="cf-input px-3 py-2 text-xs" />
          <textarea value={tpl.body_text} onChange={(e) => setTpl({ ...tpl, body_text: e.target.value })} rows={3} placeholder="Olá {{1}}, sua cobrança de {{2}} vence em {{3}}." className="cf-input px-3 py-2 text-xs md:col-span-2" />
          <textarea value={tpl.sample_values} onChange={(e) => setTpl({ ...tpl, sample_values: e.target.value })} rows={2} placeholder={"1=João\n2=R$ 250,00\n3=10/05"} className="cf-input px-3 py-2 text-xs md:col-span-2" />
        </div>
        <button onClick={() => void saveTemplate()} disabled={busy === "tpl"} className="cf-btn-primary px-3 py-2 text-xs flex items-center gap-2">
          <Save className="w-3.5 h-3.5" /> {busy === "tpl" ? "Salvando..." : "Salvar template"}
        </button>
        <div className="space-y-2">
          {templates.length === 0 && <p className="text-xs" style={{ color: "var(--ink-2)" }}>Nenhum template cadastrado.</p>}
          {templates.map((t) => (
            <div key={t.id} className="cf-card-subtle p-3 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-sm">{t.name}</span> <span style={{ color: "var(--ink-2)" }}>· {t.category} · {t.language}</span>
                  <div style={{ color: "var(--ink-2)" }}>Variáveis: {t.variables.length > 0 ? t.variables.map((v) => `{{${v}}}`).join(" ") : "nenhuma"}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ color: TPL_STATUS_STYLE[t.status] ?? "var(--ink-2)", backgroundColor: "color-mix(in srgb, currentColor 12%, transparent)" }}>{t.status}</span>
              </div>
              <p style={{ color: "var(--ink-2)" }}>{t.body_text}</p>
              {t.rejection_reason && <p style={{ color: "var(--bad)" }}>Motivo: {t.rejection_reason}</p>}
              <div className="flex flex-wrap items-center gap-2">
                {t.status === "draft" && (
                  <button onClick={() => void submitTemplate(t.id)} disabled={busy === `submit:${t.id}`} className="cf-btn-secondary px-2.5 py-1.5 text-[11px] flex items-center gap-1">
                    <Send className="w-3.5 h-3.5" /> {busy === `submit:${t.id}` ? "Enviando..." : "Enviar para aprovação"}
                  </button>
                )}
                {t.status === "approved" && (
                  <>
                    <input value={bindRule[t.id] ?? ""} onChange={(e) => setBindRule({ ...bindRule, [t.id]: e.target.value })} placeholder="régua (ex.: due_reminder)" className="cf-input px-2.5 py-1.5 text-[11px] w-44" />
                    <button onClick={() => void bindTemplate(t.id)} disabled={busy === `bind:${t.id}`} className="cf-btn-secondary px-2.5 py-1.5 text-[11px] flex items-center gap-1">
                      <BadgeCheck className="w-3.5 h-3.5" /> Vincular à régua
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Certificado digital A1 */}
      <section className="cf-card p-5 space-y-3">
        <p className="cf-eyebrow flex items-center gap-2"><FileBadge className="w-4 h-4" /> CERTIFICADO DIGITAL A1</p>
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Certificado e senha são armazenados cifrados. A validade é extraída do próprio certificado (PEM); para P12, envie também o PEM para confirmar a validade.
        </p>
        <div className="grid md:grid-cols-2 gap-2">
          <input value={cert.filename} onChange={(e) => setCert({ ...cert, filename: e.target.value })} placeholder="Nome do arquivo" className="cf-input px-3 py-2 text-xs" />
          <select value={cert.format} onChange={(e) => setCert({ ...cert, format: e.target.value as "pem" | "p12" })} className="cf-input px-3 py-2 text-xs">
            <option value="pem">PEM (validação automática)</option>
            <option value="p12">P12 em base64</option>
          </select>
          <input type="password" value={cert.password} onChange={(e) => setCert({ ...cert, password: e.target.value })} placeholder="Senha do certificado" className="cf-input px-3 py-2 text-xs md:col-span-2" />
          <textarea value={cert.content} onChange={(e) => setCert({ ...cert, content: e.target.value })} rows={3} placeholder="-----BEGIN CERTIFICATE----- ..." className="cf-input px-3 py-2 text-xs md:col-span-2" />
        </div>
        <button onClick={() => void saveCertificate()} disabled={busy === "cert"} className="cf-btn-primary px-3 py-2 text-xs flex items-center gap-2">
          <Save className="w-3.5 h-3.5" /> {busy === "cert" ? "Salvando..." : "Armazenar certificado"}
        </button>
        <div className="space-y-2">
          {certificates.length === 0 && <p className="text-xs" style={{ color: "var(--ink-2)" }}>Nenhum certificado cadastrado.</p>}
          {certificates.map((c) => (
            <div key={c.id} className="cf-card-subtle p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-sm">{c.filename} <span style={{ color: "var(--ink-2)" }}>· {c.format}</span></div>
                <div style={{ color: "var(--ink-2)" }}>{c.subject || "Titular não identificado"} · Válido até {formatDateTime(c.valid_until)}</div>
                <div style={{ color: c.status === "expired" ? "var(--bad)" : c.status === "valid" ? "var(--good)" : "var(--warn)" }}>Status: {c.status}</div>
              </div>
              <button onClick={() => void revalidate(c.id)} disabled={busy === `cert:${c.id}`} className="cf-btn-secondary px-2.5 py-1.5 text-[11px]">
                {busy === `cert:${c.id}` ? "Revalidando..." : "Revalidar validade"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* IA — fallback e disponibilidade */}
      <section className="cf-card p-5 space-y-3">
        <p className="cf-eyebrow flex items-center gap-2"><Bot className="w-4 h-4" /> INTELIGÊNCIA ARTIFICIAL — PROVEDOR ALTERNATIVO E LIMITES</p>
        <div className="grid md:grid-cols-2 gap-2">
          <label className="cf-card-subtle px-3 py-2 text-xs flex items-center justify-between cursor-pointer">
            <span>Ativar fallback automático</span>
            <input type="checkbox" checked={fb.fallback_enabled} onChange={(e) => setFb({ ...fb, fallback_enabled: e.target.checked })} className="w-4 h-4 accent-[var(--accent)]" />
          </label>
          <select value={fb.fallback_provider} onChange={(e) => setFb({ ...fb, fallback_provider: e.target.value })} className="cf-input px-3 py-2 text-xs">
            <option value="openai">OpenAI</option>
            <option value="gemini">Gemini</option>
            <option value="anthropic">Anthropic</option>
          </select>
          <input value={fb.fallback_model} onChange={(e) => setFb({ ...fb, fallback_model: e.target.value })} placeholder="Modelo alternativo" className="cf-input px-3 py-2 text-xs" />
          <input type="password" value={fb.fallback_api_key} onChange={(e) => setFb({ ...fb, fallback_api_key: e.target.value })} placeholder="Chave de API do provedor alternativo" className="cf-input px-3 py-2 text-xs" />
          <input type="number" min={0} value={fb.monthly_limit_cents} onChange={(e) => setFb({ ...fb, monthly_limit_cents: Number(e.target.value) })} placeholder="Limite mensal de consumo (centavos)" className="cf-input px-3 py-2 text-xs md:col-span-2" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void saveFallback()} disabled={busy === "fb"} className="cf-btn-primary px-3 py-2 text-xs flex items-center gap-2">
            <Save className="w-3.5 h-3.5" /> {busy === "fb" ? "Salvando..." : "Salvar configuração"}
          </button>
          <button onClick={() => void testFallback()} disabled={busy === "fbtest"} className="cf-btn-secondary px-3 py-2 text-xs">
            {busy === "fbtest" ? "Testando..." : "Testar provedor alternativo"}
          </button>
        </div>
        {aiHealth.length > 0 && (
          <div className="space-y-1 text-xs">
            {aiHealth.slice(0, 6).map((h, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 cf-card-subtle px-3 py-2">
                <span>{String(h["provider"] ?? "")} · {String(h["model"] ?? "")}</span>
                <span style={{ color: h["ok"] === true ? "var(--good)" : "var(--bad)" }}>
                  {h["ok"] === true ? "Disponível" : "Falha"} · {String(h["latency_ms"] ?? 0)} ms · {formatDateTime(String(h["checked_at"] ?? ""))}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* E-mail — entregabilidade */}
      <section className="cf-card p-5 space-y-3">
        <p className="cf-eyebrow flex items-center gap-2"><Mail className="w-4 h-4" /> E-MAIL — ENTREGABILIDADE CONFIRMADA PELO PROVEDOR</p>
        {emailSummary.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-2)" }}>Nenhum envio de e-mail registrado ainda.</p>
        ) : (
          <div className="space-y-1 text-xs">
            {emailSummary.map((row, i) => (
              <div key={i} className="cf-card-subtle px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{String(row["provider_key"] ?? "")}</span>
                <span style={{ color: "var(--ink-2)" }}>
                  Enviados: {String(row["sent"] ?? 0)} · Entregues: {String(row["delivered"] ?? 0)} · Abertos: {String(row["opened"] ?? 0)} · Falhas: {String(row["failed"] ?? 0)} · Rejeitados: {String(row["bounced"] ?? 0)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
