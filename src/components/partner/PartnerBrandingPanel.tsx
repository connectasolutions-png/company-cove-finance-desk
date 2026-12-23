import React, { useEffect, useState } from "react";
import { Globe, Palette, Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { partnerApi, type PartnerOverview } from "@/services/partner";
import { DOMAIN_STATUS_LABEL, SSL_STATUS_LABEL } from "@/lib/cobra/advanced/partner-rules";

const COLORS = [
  { key: "primary_color", label: "Cor principal" },
  { key: "accent_color", label: "Cor de destaque" },
  { key: "surface_color", label: "Cor de superfície" },
] as const;

export const PartnerBrandingPanel: React.FC<{
  data: PartnerOverview;
  onChanged: () => Promise<void> | void;
}> = ({ data, onChanged }) => {
  const { notify } = useApp();
  const p = data.partner;
  const [form, setForm] = useState({
    commercial_name: p.commercial_name,
    legal_name: p.legal_name,
    logo_url: p.logo_url,
    favicon_url: p.favicon_url,
    primary_color: p.primary_color,
    accent_color: p.accent_color,
    surface_color: p.surface_color,
    institutional_headline: p.institutional_headline,
    institutional_text: p.institutional_text,
    plans_headline: p.plans_headline,
    email_sender_name: p.email_sender_name,
    email_footer: p.email_footer,
    portal_title: p.portal_title,
    portal_welcome: p.portal_welcome,
    portal_logo_url: p.portal_logo_url,
  });
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setForm({
      commercial_name: p.commercial_name,
      legal_name: p.legal_name,
      logo_url: p.logo_url,
      favicon_url: p.favicon_url,
      primary_color: p.primary_color,
      accent_color: p.accent_color,
      surface_color: p.surface_color,
      institutional_headline: p.institutional_headline,
      institutional_text: p.institutional_text,
      plans_headline: p.plans_headline,
      email_sender_name: p.email_sender_name,
      email_footer: p.email_footer,
      portal_title: p.portal_title,
      portal_welcome: p.portal_welcome,
      portal_logo_url: p.portal_logo_url,
    });
  }, [p]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
      await onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível concluir a ação.", "bad");
    } finally {
      setBusy(null);
    }
  }

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="space-y-4">
      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <Palette className="w-4 h-4" /> Identidade white label
        </p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          Aplicada à página institucional, à página de planos, às comunicações e ao Portal do Cliente
          quando o domínio próprio estiver validado. Não altera os planos oficiais nem os preços da plataforma.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs space-y-1">
            <span>Nome comercial</span>
            <input className="cf-input w-full" value={form.commercial_name} onChange={(e) => set("commercial_name", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1">
            <span>Razão social</span>
            <input className="cf-input w-full" value={form.legal_name} onChange={(e) => set("legal_name", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1">
            <span>URL do logotipo (https)</span>
            <input className="cf-input w-full" value={form.logo_url} onChange={(e) => set("logo_url", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1">
            <span>URL do favicon (https)</span>
            <input className="cf-input w-full" value={form.favicon_url} onChange={(e) => set("favicon_url", e.target.value)} disabled={!data.can_manage} />
          </label>
          {COLORS.map((c) => (
            <label key={c.key} className="text-xs space-y-1">
              <span>{c.label}</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form[c.key]}
                  onChange={(e) => set(c.key, e.target.value)}
                  disabled={!data.can_manage}
                  className="w-10 h-9 rounded border"
                />
                <input className="cf-input flex-1" value={form[c.key]} onChange={(e) => set(c.key, e.target.value)} disabled={!data.can_manage} />
              </div>
            </label>
          ))}
          <label className="text-xs space-y-1 sm:col-span-2">
            <span>Título da página institucional</span>
            <input className="cf-input w-full" value={form.institutional_headline} onChange={(e) => set("institutional_headline", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1 sm:col-span-2">
            <span>Texto institucional</span>
            <textarea className="cf-input w-full min-h-20" value={form.institutional_text} onChange={(e) => set("institutional_text", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1 sm:col-span-2">
            <span>Título da página de planos</span>
            <input className="cf-input w-full" value={form.plans_headline} onChange={(e) => set("plans_headline", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1">
            <span>Remetente dos e-mails</span>
            <input className="cf-input w-full" value={form.email_sender_name} onChange={(e) => set("email_sender_name", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1">
            <span>Rodapé das comunicações</span>
            <input className="cf-input w-full" value={form.email_footer} onChange={(e) => set("email_footer", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1">
            <span>Título do Portal do Cliente</span>
            <input className="cf-input w-full" value={form.portal_title} onChange={(e) => set("portal_title", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1">
            <span>Logotipo do Portal (https)</span>
            <input className="cf-input w-full" value={form.portal_logo_url} onChange={(e) => set("portal_logo_url", e.target.value)} disabled={!data.can_manage} />
          </label>
          <label className="text-xs space-y-1 sm:col-span-2">
            <span>Boas-vindas do Portal do Cliente</span>
            <textarea className="cf-input w-full min-h-16" value={form.portal_welcome} onChange={(e) => set("portal_welcome", e.target.value)} disabled={!data.can_manage} />
          </label>
        </div>
        <button
          type="button"
          className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
          disabled={!data.can_manage || busy === "branding"}
          onClick={() =>
            run("branding", async () => {
              await partnerApi.saveBranding(form);
              notify("Identidade do parceiro salva.", "good");
            })
          }
        >
          <Save className="w-4 h-4" /> {busy === "branding" ? "Salvando..." : "Salvar identidade"}
        </button>
      </section>

      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <Globe className="w-4 h-4" /> Domínios próprios
        </p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          O domínio só é considerado ativo após a verificação de propriedade (registro TXT) e a emissão do
          certificado SSL. A marca é resolvida no servidor pelo domínio validado, nunca por parâmetro de URL.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            className="cf-input flex-1 min-w-52"
            placeholder="app.suamarca.com.br"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            disabled={!data.can_manage}
          />
          <button
            type="button"
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
            disabled={!data.can_manage || busy === "add-domain" || domain.trim().length < 4}
            onClick={() =>
              run("add-domain", async () => {
                await partnerApi.addDomain(domain.trim());
                setDomain("");
                notify("Domínio cadastrado. Configure o registro TXT para verificar.", "good");
              })
            }
          >
            <Plus className="w-4 h-4" /> Adicionar domínio
          </button>
        </div>
        {data.domains.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum domínio cadastrado.</p>
        ) : (
          <ul className="space-y-3">
            {data.domains.map((d) => (
              <li key={d.id} className="border-t pt-3 space-y-2" style={{ borderColor: "var(--line)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">
                      {d.domain} {d.is_primary ? <span className="cf-status-pill ml-1">Principal</span> : null}
                    </p>
                    <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                      {DOMAIN_STATUS_LABEL[d.status as keyof typeof DOMAIN_STATUS_LABEL] ?? d.status} ·{" "}
                      {SSL_STATUS_LABEL[d.ssl_status as keyof typeof SSL_STATUS_LABEL] ?? d.ssl_status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="cf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                      disabled={!data.can_manage || busy === `verify-${d.id}`}
                      onClick={() =>
                        run(`verify-${d.id}`, async () => {
                          const res = await partnerApi.verifyDomain(d.id);
                          notify(
                            res.ownership_verified
                              ? "Domínio verificado. Aguarde a emissão do SSL."
                              : res.last_error || "Registro TXT ainda não encontrado.",
                            res.ownership_verified ? "good" : "warn",
                          );
                        })
                      }
                    >
                      <ShieldCheck className="w-3 h-3" /> Verificar DNS
                    </button>
                    <button
                      type="button"
                      className="cf-btn-secondary px-2 py-1 text-xs"
                      disabled={!data.can_manage || !d.ownership_verified || d.ssl_status !== "issued" || d.is_primary}
                      onClick={() =>
                        run(`primary-${d.id}`, async () => {
                          await partnerApi.setPrimaryDomain(d.id);
                          notify("Domínio definido como principal.", "good");
                        })
                      }
                    >
                      Tornar principal
                    </button>
                    <button
                      type="button"
                      className="cf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                      disabled={!data.can_manage || busy === `remove-${d.id}`}
                      onClick={() =>
                        run(`remove-${d.id}`, async () => {
                          await partnerApi.removeDomain(d.id);
                          notify("Domínio removido.", "good");
                        })
                      }
                    >
                      <Trash2 className="w-3 h-3" /> Remover
                    </button>
                  </div>
                </div>
                <p className="text-[11px] font-mono break-all" style={{ color: "var(--ink-2)" }}>
                  TXT _cf-verify.{d.domain} = {d.verification_token}
                </p>
                {d.last_error ? (
                  <p className="text-[11px]" style={{ color: "var(--warn)" }}>{d.last_error}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
