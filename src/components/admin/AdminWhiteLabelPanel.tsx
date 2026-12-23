import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { centralApi } from "@/services/admin";
import { useApp } from "@/context/AppContext";

function dateBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("pt-BR");
}

function dateTimeBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString("pt-BR");
}

function nestedName(value: unknown): string {
  if (!value) return "";
  if (Array.isArray(value)) return nestedName(value[0]);
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return String(obj["name"] ?? obj["commercial_name"] ?? "");
  }
  return "";
}

const DOMAIN_STATUS: Record<string, string> = {
  pending: "Aguardando verificação",
  verified: "Verificado",
  failed: "Falha",
  disabled: "Desativado",
};

const SSL_STATUS: Record<string, string> = {
  not_configured: "Não configurado",
  pending: "Pendente",
  issued: "Emitido",
  failed: "Falha",
};

const SSL_OPTIONS = ["not_configured", "pending", "issued", "failed"] as const;

export function AdminWhiteLabelPanel() {
  const { notify } = useApp();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "central-whitelabel"],
    queryFn: () => centralApi.whiteLabel(),
    retry: false,
  });
  const d = q.data;
  const health = d?.domain_health ?? null;

  async function setSsl(domainId: string, sslStatus: string) {
    setBusy(domainId);
    try {
      await centralApi.setWorkspaceDomainSsl({ domain_id: domainId, ssl_status: sslStatus });
      notify("Situação de SSL atualizada.", "good");
      await queryClient.invalidateQueries({ queryKey: ["admin", "central-whitelabel"] });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível atualizar o SSL.", "bad");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Gestão global de white label</p>
        <p className="text-xs text-muted-foreground mt-1">
          Marcas, domínios e subdomínios de parceiros e de empresas clientes, com situação de
          validação e SSL. Um domínio só é considerado ativo após propriedade verificada e SSL
          emitido. A resolução da marca acontece no servidor pelo cabeçalho Host: primeiro a marca do
          parceiro aprovado e ativo; se não houver, a marca da empresa cliente ativa.
        </p>
      </div>

      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar white label."}
        </p>
      ) : null}

      {health ? (
        <section className="cf-card p-4">
          <p className="text-sm font-semibold mb-2 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> Saúde dos domínios
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-lg p-3 border" style={{ borderColor: "var(--border)" }}>
              <p className="text-muted-foreground">Domínios de parceiros ativos</p>
              <p className="font-mono-num font-bold text-lg">
                {health.partner_domains_live}/{health.partner_domains_total}
              </p>
              <p className="text-muted-foreground">
                {health.partner_domains_pending_dns} aguardando DNS · {health.partner_domains_pending_ssl} aguardando SSL
              </p>
            </div>
            <div className="rounded-lg p-3 border" style={{ borderColor: "var(--border)" }}>
              <p className="text-muted-foreground">Domínios de empresas ativos</p>
              <p className="font-mono-num font-bold text-lg">
                {health.workspace_domains_live}/{health.workspace_domains_total}
              </p>
              <p className="text-muted-foreground">
                {health.workspace_domains_pending_dns} aguardando DNS · {health.workspace_domains_pending_ssl} aguardando SSL
              </p>
            </div>
            <div className="rounded-lg p-3 border" style={{ borderColor: "var(--border)" }}>
              <p className="text-muted-foreground">Domínios ativos no total</p>
              <p className="font-mono-num font-bold text-lg">
                {health.partner_domains_live + health.workspace_domains_live}
              </p>
              <p className="text-muted-foreground">Verificado + propriedade + SSL emitido</p>
            </div>
            <div className="rounded-lg p-3 border" style={{ borderColor: "var(--border)" }}>
              <p className="text-muted-foreground">Última conferência</p>
              <p className="font-semibold">{dateTimeBR(health.checked_at)}</p>
              <p className="text-muted-foreground">Inventário calculado no banco</p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Marcas de parceiros</p>
        {(d?.partners ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum parceiro cadastrado.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {(d?.partners ?? []).map((p) => (
              <div
                key={String(p["id"])}
                className="rounded-lg p-3 border text-xs space-y-1"
                style={{ borderColor: "var(--border)" }}
              >
                <p className="font-semibold text-sm">{String(p["commercial_name"] ?? "Parceiro")}</p>
                <p className="text-muted-foreground">
                  {p["kind"] === "sub_reseller" ? "Sub-revendedor" : "Parceiro"} · {String(p["status"] ?? "")} ·{" "}
                  {String(p["approval_status"] ?? "approved")}
                </p>
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block w-4 h-4 rounded"
                    style={{ backgroundColor: String(p["primary_color"] ?? "#111827") }}
                    title="Cor primária"
                  />
                  <span
                    className="inline-block w-4 h-4 rounded"
                    style={{ backgroundColor: String(p["accent_color"] ?? "#2563eb") }}
                    title="Cor de destaque"
                  />
                  <span className="text-muted-foreground">{p["logo_url"] ? "Logo configurado" : "Sem logo"}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Domínios de parceiros</p>
        {(d?.partner_domains ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum domínio de parceiro cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-3">Domínio</th>
                  <th className="py-1 pr-3">Parceiro</th>
                  <th className="py-1 pr-3">Validação</th>
                  <th className="py-1 pr-3">SSL</th>
                  <th className="py-1">Última checagem</th>
                </tr>
              </thead>
              <tbody>
                {(d?.partner_domains ?? []).map((row) => (
                  <tr key={String(row["id"])} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3">
                      {String(row["domain"])}
                      {row["is_primary"] ? " (principal)" : ""}
                    </td>
                    <td className="py-1.5 pr-3">{nestedName(row["cf_partners"]) || "—"}</td>
                    <td className="py-1.5 pr-3">
                      {DOMAIN_STATUS[String(row["status"])] ?? String(row["status"])}
                      {row["ownership_verified"] ? " · propriedade confirmada" : ""}
                    </td>
                    <td className="py-1.5 pr-3">{SSL_STATUS[String(row["ssl_status"])] ?? String(row["ssl_status"])}</td>
                    <td className="py-1.5">{dateBR(row["last_checked_at"])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Domínios de empresas clientes</p>
        <p className="text-xs text-muted-foreground mb-2">
          O SSL só pode ser marcado como emitido depois que a empresa confirmar a propriedade do
          domínio pelo registro TXT. A marca da empresa passa a valer nas páginas públicas e no
          Portal do Cliente quando o domínio estiver verificado com SSL emitido.
        </p>
        {(d?.workspace_domains ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum domínio de empresa cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-3">Domínio</th>
                  <th className="py-1 pr-3">Empresa</th>
                  <th className="py-1 pr-3">Validação</th>
                  <th className="py-1 pr-3">SSL</th>
                  <th className="py-1 pr-3">Última checagem</th>
                  <th className="py-1">Ação</th>
                </tr>
              </thead>
              <tbody>
                {(d?.workspace_domains ?? []).map((row) => {
                  const id = String(row["id"]);
                  const current = String(row["ssl_status"] ?? "not_configured");
                  const verified = Boolean(row["ownership_verified"]);
                  return (
                    <tr key={id} className="border-t" style={{ borderColor: "var(--border)" }}>
                      <td className="py-1.5 pr-3">{String(row["domain"])}</td>
                      <td className="py-1.5 pr-3">{nestedName(row["cf_workspaces"]) || "—"}</td>
                      <td className="py-1.5 pr-3">
                        {DOMAIN_STATUS[String(row["status"])] ?? String(row["status"])}
                        {verified ? " · propriedade confirmada" : ""}
                      </td>
                      <td className="py-1.5 pr-3">{SSL_STATUS[current] ?? current}</td>
                      <td className="py-1.5 pr-3">{dateBR(row["last_checked_at"])}</td>
                      <td className="py-1.5">
                        <select
                          aria-label={`Situação de SSL de ${String(row["domain"])}`}
                          className="cf-input text-xs py-1"
                          value={current}
                          disabled={busy === id}
                          onChange={(e) => void setSsl(id, e.target.value)}
                        >
                          {SSL_OPTIONS.map((opt) => (
                            <option key={opt} value={opt} disabled={opt === "issued" && !verified}>
                              {SSL_STATUS[opt]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Histórico de verificações de domínio</p>
        {(d?.verification_logs ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma verificação registrada ainda.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {(d?.verification_logs ?? []).map((log) => (
              <li key={String(log["id"])} className="flex flex-wrap gap-x-2">
                <span className="font-mono">{dateTimeBR(log["created_at"])}</span>
                <span className="font-semibold">{String(log["domain"])}</span>
                <span className="text-muted-foreground">
                  {log["scope"] === "partner" ? "Parceiro" : "Empresa"} ·{" "}
                  {log["check_type"] === "ssl" ? "SSL" : "DNS TXT"} ·{" "}
                  {log["success"] ? "confirmado" : "não confirmado"}
                </span>
                {log["detail"] ? <span className="text-muted-foreground">— {String(log["detail"])}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Marcas de empresas clientes</p>
        {(d?.workspace_brands ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma marca de empresa configurada.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {(d?.workspace_brands ?? []).map((b) => (
              <li key={String(b["workspace_id"])}>
                {nestedName(b["cf_workspaces"]) || "Empresa"} ·{" "}
                <strong>{String(b["commercial_name"] ?? "Sem nome comercial")}</strong> ·{" "}
                {String(b["portal_title"] ?? "")} · atualizado em {dateBR(b["updated_at"])}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
