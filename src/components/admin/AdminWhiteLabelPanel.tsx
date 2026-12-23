import { useQuery } from "@tanstack/react-query";
import { centralApi } from "@/services/admin";

function dateBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("pt-BR");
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

export function AdminWhiteLabelPanel() {
  const q = useQuery({
    queryKey: ["admin", "central-whitelabel"],
    queryFn: () => centralApi.whiteLabel(),
    retry: false,
  });
  const d = q.data;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Gestão global de white label</p>
        <p className="text-xs text-muted-foreground mt-1">
          Marcas, domínios e subdomínios de parceiros e de empresas clientes, com situação de
          validação e SSL. Um domínio só é considerado ativo após propriedade verificada e SSL
          emitido.
        </p>
      </div>

      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar white label."}
        </p>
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
                  <th className="py-1">Última checagem</th>
                </tr>
              </thead>
              <tbody>
                {(d?.workspace_domains ?? []).map((row) => (
                  <tr key={String(row["id"])} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3">{String(row["domain"])}</td>
                    <td className="py-1.5 pr-3">{nestedName(row["cf_workspaces"]) || "—"}</td>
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
