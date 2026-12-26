import { useCallback, useEffect, useState } from "react";
import { Building2, Check, Globe, Layers, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type WlEntitlementPayload, type WlOverview } from "@/services/advanced";
import { adminPartnerApi, partnerApi } from "@/services/partner";

/**
 * Etapa 62 — Gerenciador White Label (Nível 1 e Nível 2).
 * O administrador principal define a licença; o proprietário White Label ativa módulos
 * permitidos e libera recursos por empresa cliente. O cliente final não acessa esta tela.
 */
export function WhiteLabelManagerPanel({ partnerId: fixedPartnerId }: { partnerId?: string }) {
  const { notify } = useApp();
  const [partnerId, setPartnerId] = useState<string>(fixedPartnerId ?? "");
  const [partners, setPartners] = useState<Array<{ id: string; name: string }>>([]);
  const [data, setData] = useState<WlOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<string>("");
  const [entitlement, setEntitlement] = useState<WlEntitlementPayload["entitlement"] | null>(null);

  useEffect(() => {
    if (!partnerId) return;
    advancedApi.whiteLabel
      .entitlement(partnerId)
      .then((res) => setEntitlement(res.entitlement))
      .catch(() => setEntitlement(null));
  }, [partnerId]);

  useEffect(() => {
    if (fixedPartnerId) return;
    partnerApi
      .overview()
      .then((res) => {
        const id = String((res.partner as unknown as Record<string, unknown>)?.id ?? "");
        if (id) setPartnerId(id);
      })
      .catch(() => {
        // Administrador principal: escolhe o comprador White Label na lista de parceiros.
        adminPartnerApi
          .list()
          .then((res) => {
            const list = (res.partners ?? []).map((p) => ({
              id: String((p as unknown as Record<string, unknown>)["id"] ?? ""),
              name: String((p as unknown as Record<string, unknown>)["commercial_name"] ?? "Parceiro"),
            }));
            setPartners(list);
            if (list[0]) setPartnerId(list[0].id);
          })
          .catch(() => undefined);
      });
  }, [fixedPartnerId]);

  const load = useCallback(async () => {
    if (!partnerId) return;
    setLoading(true);
    try {
      const res = await advancedApi.whiteLabel.overview(partnerId);
      setData(res);
      setSelectedCompany((prev) => prev || res.companies[0]?.workspace_id || "");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar painel White Label.", "bad");
    } finally {
      setLoading(false);
    }
  }, [partnerId, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleModule(key: string, enabled: boolean) {
    setBusy(key);
    try {
      await advancedApi.whiteLabel.saveModule({ partner_id: partnerId, module_key: key, enabled });
      notify("Módulo atualizado.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar módulo.", "bad");
    } finally {
      setBusy(null);
    }
  }

  async function toggleCompanyModule(workspaceId: string, key: string, enabled: boolean) {
    setBusy(`${workspaceId}:${key}`);
    try {
      await advancedApi.whiteLabel.saveWorkspaceModule({ partner_id: partnerId, workspace_id: workspaceId, module_key: key, enabled });
      notify("Liberação da empresa atualizada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar liberação.", "bad");
    } finally {
      setBusy(null);
    }
  }

  if (!partnerId) {
    return (
      <section className="cf-card p-6 text-sm" style={{ color: "var(--ink-2)" }}>
        Nenhum comprador White Label vinculado ao seu usuário.
      </section>
    );
  }

  const partnerSelector =
    !fixedPartnerId && partners.length > 0 ? (
      <div className="cf-card p-3 flex flex-wrap items-center gap-2 text-xs">
        <span style={{ color: "var(--ink-3)" }}>Comprador White Label:</span>
        <select
          value={partnerId}
          onChange={(e) => {
            setPartnerId(e.target.value);
            setSelectedCompany("");
          }}
          className="cf-input px-2 py-1.5 text-xs"
        >
          {partners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
    ) : null;

  if (loading && !data) {
    return <div className="cf-card p-6 h-48 animate-pulse" />;
  }

  if (!data) {
    return (
      <section className="cf-card p-6 text-sm" style={{ color: "var(--ink-2)" }}>
        Não foi possível carregar o painel White Label.
      </section>
    );
  }

  const company = data.companies.find((c) => c.workspace_id === selectedCompany) ?? data.companies[0] ?? null;
  const licenseActive = data.license.status === "active" || data.license.status === "trial";

  return (
    <div className="space-y-4">
      {partnerSelector}
      <section className="cf-card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="cf-eyebrow">Licença White Label</p>
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" /> {data.license.plan_name}
            </h2>
            <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
              Situação: <strong>{data.license.status}</strong> · Empresas: {data.usage.companies}/{data.usage.max_companies || "ilimitado"} · IA/mês:{" "}
              {data.license.max_ai_requests_month || "ilimitado"}
            </p>
          </div>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
        {!licenseActive ? (
          <p className="text-xs p-3 rounded-lg" style={{ backgroundColor: "var(--card-3)", color: "var(--warn)" }}>
            Licença inativa ou suspensa. Os módulos ficam bloqueados para todas as empresas até a regularização pelo administrador principal.
          </p>
        ) : null}
        {data.license.notes ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>{data.license.notes}</p>
        ) : null}
        {entitlement ? (
          <div className="grid gap-2 sm:grid-cols-3 text-[11px]" style={{ color: "var(--ink-2)" }}>
            <p>
              <strong>Limite de empresas:</strong> {entitlement.max_companies || "ilimitado"}
              {entitlement.addon_companies > 0 ? ` (inclui +${entitlement.addon_companies} de adicionais)` : ""}
            </p>
            <p>
              <strong>Limite de usuários:</strong> {entitlement.max_users || "ilimitado"}
              {entitlement.addon_users > 0 ? ` (inclui +${entitlement.addon_users})` : ""}
            </p>
            <p>
              <strong>Módulos liberados pela licença:</strong> {entitlement.effective_modules.length}
              {entitlement.addon_modules.length > 0 ? ` (${entitlement.addon_modules.length} por adicionais)` : ""}
            </p>
          </div>
        ) : null}
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <Layers className="w-4 h-4" /> Módulos disponíveis na licença
        </h2>
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Ative ou desative os módulos permitidos pela licença contratada. Módulos fora da licença não podem ser liberados.
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {data.modules.map((m) => (
            <div
              key={m.key}
              className="p-3 rounded-xl border space-y-1.5"
              style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{m.label}</p>
                  <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>{m.description}</p>
                </div>
                <button
                  type="button"
                  disabled={!m.license_allowed || busy === m.key}
                  onClick={() => void toggleModule(m.key, !m.enabled)}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold disabled:opacity-40"
                  style={{
                    backgroundColor: m.enabled ? "var(--good)" : "var(--card-3)",
                    color: m.enabled ? "#fff" : "var(--ink-2)",
                  }}
                >
                  {m.enabled ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                  {m.enabled ? "Ativo" : "Inativo"}
                </button>
              </div>
              <p className="text-[11px]" style={{ color: m.license_allowed ? "var(--ink-3)" : "var(--warn)" }}>{m.reason}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <Building2 className="w-4 h-4" /> Liberação por empresa cliente
        </h2>
        {data.companies.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma empresa cliente vinculada a este comprador White Label.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {data.companies.map((c) => (
                <button
                  key={c.workspace_id}
                  type="button"
                  onClick={() => setSelectedCompany(c.workspace_id)}
                  className={company?.workspace_id === c.workspace_id ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}
                >
                  {c.name}
                </button>
              ))}
            </div>
            {company ? (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {data.modules
                  .filter((m) => m.enabled)
                  .map((m) => {
                    const grant = company.grants[m.key];
                    const enabled = grant ? grant.enabled : true;
                    return (
                      <div
                        key={m.key}
                        className="p-3 rounded-xl border flex items-center justify-between gap-2"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                      >
                        <span className="text-xs font-semibold">{m.label}</span>
                        <button
                          type="button"
                          disabled={busy === `${company.workspace_id}:${m.key}`}
                          onClick={() => void toggleCompanyModule(company.workspace_id, m.key, !enabled)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold disabled:opacity-40"
                          style={{
                            backgroundColor: enabled ? "var(--good)" : "var(--card-3)",
                            color: enabled ? "#fff" : "var(--ink-2)",
                          }}
                        >
                          {enabled ? "Liberado" : "Bloqueado"}
                        </button>
                      </div>
                    );
                  })}
              </div>
            ) : null}
          </>
        )}
        <p className="text-[11px] flex items-center gap-1.5" style={{ color: "var(--ink-3)" }}>
          <Globe className="w-3.5 h-3.5" /> A liberação é validada no servidor em cada requisição; ocultar o menu não é controle de acesso.
        </p>
      </section>
    </div>
  );
}
