import React, { useCallback, useEffect, useState } from "react";
import { Globe, Palette, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commercialApi, type BrandingRow, type DomainRow } from "@/services/commercial";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

const EMPTY: Partial<BrandingRow> = {
  commercial_name: "",
  logo_url: "",
  primary_color: "#111827",
  accent_color: "#2563eb",
  surface_color: "#ffffff",
  portal_title: "",
  portal_welcome: "",
  document_footer: "",
  message_signature: "",
  receipt_header: "",
};

const DOMAIN_STATUS: Record<string, string> = {
  pending: "Aguardando verificação",
  verified: "Domínio verificado",
  failed: "Falha na verificação",
  disabled: "Desativado",
};

const SSL_STATUS: Record<string, string> = {
  not_configured: "SSL não configurado",
  pending: "SSL pendente",
  issued: "SSL emitido",
  failed: "SSL com falha",
};

export const BrandingPanel: React.FC = () => {
  const { notify } = useApp();
  const [form, setForm] = useState<Partial<BrandingRow>>(EMPTY);
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [newDomain, setNewDomain] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyDomain, setBusyDomain] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await commercialApi.overview();
      setForm(data.branding ? { ...EMPTY, ...data.branding } : EMPTY);
      setDomains(data.domains);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível carregar a identidade visual.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function update<K extends keyof BrandingRow>(key: K, value: BrandingRow[K]) {
    setForm((prev) => ({ ...prev, [key]: value }) as Partial<BrandingRow>);
  }

  async function save() {
    setSaving(true);
    try {
      await commercialApi.saveBranding(form);
      notify("Identidade visual salva. Portal, documentos e mensagens já usam a nova marca.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível salvar.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function addDomain() {
    const value = newDomain.trim();
    if (!value) return;
    setBusyDomain("new");
    try {
      await commercialApi.addDomain(value);
      setNewDomain("");
      notify("Domínio cadastrado. Publique o registro TXT e clique em verificar.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível cadastrar o domínio.", "bad");
    } finally {
      setBusyDomain(null);
    }
  }

  async function verifyDomain(id: string) {
    setBusyDomain(id);
    try {
      const res = await commercialApi.verifyDomain(id);
      notify(
        res.ownership_verified
          ? "Propriedade do domínio confirmada. SSL entra em provisionamento."
          : res.last_error || "Registro TXT ainda não encontrado.",
        res.ownership_verified ? "good" : "info",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Falha ao verificar domínio.", "bad");
    } finally {
      setBusyDomain(null);
    }
  }

  async function removeDomain(id: string) {
    setBusyDomain(id);
    try {
      await commercialApi.removeDomain(id);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível remover.", "bad");
    } finally {
      setBusyDomain(null);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Carregando identidade visual...</p>;
  }

  const verified = domains.filter((d) => d.ownership_verified).length;

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-3 gap-3">
        <StatCard label="Marca configurada" value={form.commercial_name ? "Sim" : "Padrão"} hint="Nome comercial exibido no portal e documentos" />
        <StatCard label="Domínios cadastrados" value={String(domains.length)} hint="Domínio próprio por empresa" />
        <StatCard label="Domínios verificados" value={String(verified)} tone={verified > 0 ? "good" : "default"} hint="Propriedade confirmada via DNS" />
      </div>

      <section className="cf-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4" />
          <h2 className="font-display text-lg font-bold">Identidade da empresa</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">Nome comercial</span>
            <input value={form.commercial_name ?? ""} onChange={(e) => update("commercial_name", e.target.value)} className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">URL do logotipo</span>
            <input value={form.logo_url ?? ""} onChange={(e) => update("logo_url", e.target.value)} placeholder="https://..." className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">Cor principal</span>
            <div className="flex gap-2 items-center">
              <input type="color" value={form.primary_color ?? "#111827"} onChange={(e) => update("primary_color", e.target.value)} className="h-9 w-12 rounded border" />
              <input value={form.primary_color ?? ""} onChange={(e) => update("primary_color", e.target.value)} className="flex-1 text-sm px-3 py-2 rounded-lg border bg-transparent font-mono" style={{ borderColor: "var(--line)" }} />
            </div>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">Cor de destaque</span>
            <div className="flex gap-2 items-center">
              <input type="color" value={form.accent_color ?? "#2563eb"} onChange={(e) => update("accent_color", e.target.value)} className="h-9 w-12 rounded border" />
              <input value={form.accent_color ?? ""} onChange={(e) => update("accent_color", e.target.value)} className="flex-1 text-sm px-3 py-2 rounded-lg border bg-transparent font-mono" style={{ borderColor: "var(--line)" }} />
            </div>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">Título do Portal do Cliente</span>
            <input value={form.portal_title ?? ""} onChange={(e) => update("portal_title", e.target.value)} className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">Cabeçalho de recibos</span>
            <input value={form.receipt_header ?? ""} onChange={(e) => update("receipt_header", e.target.value)} className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs font-semibold text-muted-foreground">Boas-vindas no portal</span>
            <textarea value={form.portal_welcome ?? ""} onChange={(e) => update("portal_welcome", e.target.value)} rows={2} className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs font-semibold text-muted-foreground">Rodapé de documentos e recibos</span>
            <input value={form.document_footer ?? ""} onChange={(e) => update("document_footer", e.target.value)} className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs font-semibold text-muted-foreground">Assinatura das mensagens de cobrança</span>
            <input value={form.message_signature ?? ""} onChange={(e) => update("message_signature", e.target.value)} className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent" style={{ borderColor: "var(--line)" }} />
          </label>
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={save} disabled={saving} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2">
            <Save className="w-4 h-4" /> {saving ? "Salvando..." : "Salvar identidade"}
          </button>
        </div>
      </section>

      <section className="cf-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4" />
          <h2 className="font-display text-lg font-bold">Domínio próprio</h2>
        </div>
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Cadastre o domínio, publique o registro TXT indicado no seu provedor de DNS e clique em verificar.
          A verificação confirma a propriedade; o certificado SSL é provisionado pela infraestrutura após a confirmação.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="portal.suaempresa.com.br"
            className="flex-1 min-w-[220px] text-sm px-3 py-2 rounded-lg border bg-transparent"
            style={{ borderColor: "var(--line)" }}
          />
          <button type="button" onClick={addDomain} disabled={busyDomain === "new"} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2">
            <Plus className="w-4 h-4" /> Adicionar domínio
          </button>
        </div>
        {domains.length === 0 ? (
          <EmptyState icon={<Globe className="w-6 h-6" />} title="Nenhum domínio cadastrado" hint="O portal continua funcionando pelo endereço padrão do Connect Finance." />
        ) : (
          <div className="space-y-2">
            {domains.map((d) => (
              <article key={d.id} className="cf-card p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">{d.domain}</p>
                    <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                      {DOMAIN_STATUS[d.status] ?? d.status} · {SSL_STATUS[d.ssl_status] ?? d.ssl_status}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => verifyDomain(d.id)} disabled={busyDomain === d.id} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5" /> Verificar DNS
                    </button>
                    <button type="button" onClick={() => removeDomain(d.id)} disabled={busyDomain === d.id} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                      <Trash2 className="w-3.5 h-3.5" /> Remover
                    </button>
                  </div>
                </div>
                <div className="text-xs rounded-lg p-2 font-mono break-all" style={{ backgroundColor: "var(--card-2)", color: "var(--ink-2)" }}>
                  TXT _cf-verify.{d.domain} = {d.verification_token}
                </div>
                {d.last_error ? (
                  <p className="text-xs" style={{ color: "var(--warn)" }}>{d.last_error}</p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
