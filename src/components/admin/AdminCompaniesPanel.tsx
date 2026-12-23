import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { centralApi, type CentralCompanyRow } from "@/services/admin";
import { CompanyFeaturesPanel } from "./CompanyFeaturesPanel";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dateBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("pt-BR");
}

function statusLabel(status: string | null): string {
  if (status === "active") return "Ativa";
  if (status === "trial") return "Teste";
  if (status === "paused") return "Pausada";
  if (status === "cancelled") return "Cancelada";
  return "Sem assinatura";
}

export function AdminCompaniesPanel() {
  const qc = useQueryClient();
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<CentralCompanyRow | null>(null);
  const [justification, setJustification] = useState("");
  const [appliedJustification, setAppliedJustification] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ["admin", "central-companies", search],
    queryFn: () => centralApi.companies(search),
    retry: false,
  });

  const detail = useQuery({
    queryKey: ["admin", "central-company-detail", selected?.id, appliedJustification],
    queryFn: () => centralApi.companyDetail(selected!.id, appliedJustification),
    enabled: Boolean(selected && appliedJustification.trim().length >= 10),
    retry: false,
  });

  const statusMutation = useMutation({
    mutationFn: (input: { workspace_id: string; status: "active" | "suspended"; reason: string }) =>
      centralApi.setCompanyStatus(input),
    onSuccess: async () => {
      setMessage("Situação da empresa atualizada e registrada no histórico administrativo.");
      setReason("");
      await qc.invalidateQueries({ queryKey: ["admin", "central-companies"] });
      await qc.invalidateQueries({ queryKey: ["admin", "central-company-detail"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Gestão de empresas</p>
        <p className="text-xs text-muted-foreground mt-1">
          Busque por nome, e-mail, identificador (slug/ID) ou parceiro. Dados financeiros da empresa
          só são exibidos após informar uma justificativa, que fica registrada em log.
        </p>
      </div>

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(term);
        }}
      >
        <input
          className="cf-input flex-1 min-w-[220px] px-3 py-2"
          placeholder="Buscar empresa, e-mail, slug ou parceiro"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <button className="cf-btn-primary px-4 py-2 text-sm">Buscar</button>
      </form>

      {message ? (
        <p role="status" className="cf-card p-3 text-sm">
          {message}
        </p>
      ) : null}

      {list.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {list.error instanceof Error ? list.error.message : "Erro ao carregar empresas."}
        </p>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {(list.data?.items ?? []).map((row) => (
          <section key={row.id} className="cf-card p-4 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{row.name}</p>
                <p className="text-xs text-muted-foreground">
                  {row.slug} · {row.email || "sem e-mail"}
                </p>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full ${
                  row.admin_status === "suspended"
                    ? "bg-red-500/15 text-red-600"
                    : "bg-emerald-500/15 text-emerald-600"
                }`}
              >
                {row.admin_status === "suspended" ? "Suspensa" : "Ativa"}
              </span>
            </div>
            <p className="text-xs">
              Plano: <strong>{row.plan_name || "Sem plano"}</strong> · Assinatura:{" "}
              <strong>{statusLabel(row.subscription_status)}</strong>
              {row.price_cents > 0 ? ` · ${money(row.price_cents)}` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              Parceiro: {row.partner_name || "Nenhum (venda direta)"} · Criada em {dateBR(row.created_at)}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                className="cf-btn-secondary px-3 py-1.5 text-xs"
                onClick={() => {
                  setSelected(row);
                  setJustification("");
                  setAppliedJustification("");
                  setReason("");
                  setMessage(null);
                }}
              >
                Consultar detalhes
              </button>
              {row.admin_status === "suspended" ? (
                <button
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                  disabled={statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate({ workspace_id: row.id, status: "active", reason: "Reativação administrativa" })
                  }
                >
                  Reativar
                </button>
              ) : null}
            </div>
          </section>
        ))}
        {list.data && list.data.items.length === 0 ? (
          <p className="cf-card p-4 text-sm">Nenhuma empresa encontrada para a busca.</p>
        ) : null}
      </div>

      {selected ? (
        <section className="cf-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">Detalhes de {selected.name}</p>
            <button className="cf-btn-secondary px-3 py-1 text-xs" onClick={() => setSelected(null)}>
              Fechar
            </button>
          </div>
          <label className="block text-sm space-y-1">
            <span>Justificativa para acessar os dados financeiros (mínimo 10 caracteres)</span>
            <textarea
              className="cf-input w-full px-3 py-2 min-h-[70px]"
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Ex.: Verificação de cobrança contestada pelo cliente no protocolo 1234."
            />
          </label>
          <button
            className="cf-btn-primary px-4 py-2 text-sm"
            disabled={justification.trim().length < 10}
            onClick={() => setAppliedJustification(justification.trim())}
          >
            Consultar dados da empresa
          </button>
          {detail.isError ? (
            <p role="alert" className="text-sm text-red-600">
              {detail.error instanceof Error ? detail.error.message : "Erro ao consultar detalhes."}
            </p>
          ) : null}
          {detail.data ? (
            <div className="space-y-3 text-sm">
              <div className="grid gap-2 sm:grid-cols-2">
                <p>
                  <strong>Identificador:</strong> {String(detail.data.workspace["slug"] ?? "")}
                </p>
                <p>
                  <strong>E-mail:</strong> {String(detail.data.workspace["email"] ?? "—")}
                </p>
                <p>
                  <strong>Telefone:</strong> {String(detail.data.workspace["phone"] ?? "—")}
                </p>
                <p>
                  <strong>CNPJ:</strong> {String(detail.data.workspace["document_cnpj"] ?? "—")}
                </p>
                <p>
                  <strong>Plano:</strong> {String(detail.data.plan?.["name"] ?? "Sem plano")}
                </p>
                <p>
                  <strong>Assinatura:</strong> {statusLabel(detail.data.subscription ? String(detail.data.subscription["status"]) : null)}
                </p>
                <p>
                  <strong>Parceiro:</strong> {detail.data.partner?.commercial_name ?? "Nenhum"}
                </p>
                <p>
                  <strong>Uso:</strong> {detail.data.usage.members} usuário(s) · {detail.data.usage.clients} cliente(s) ·{" "}
                  {detail.data.usage.charges_total} cobrança(s)
                </p>
              </div>
              <div className="rounded-lg p-3" style={{ backgroundColor: "var(--surface-2, rgba(0,0,0,0.03))" }}>
                <p className="text-xs text-muted-foreground mb-1">
                  Situação financeira da empresa (dados da empresa cliente — acesso registrado)
                </p>
                <p>
                  Em aberto: <strong>{money(detail.data.financial.open_cents)}</strong> · Recebido:{" "}
                  <strong>{money(detail.data.financial.paid_cents)}</strong>
                </p>
              </div>
              <div>
                <p className="font-semibold text-xs uppercase text-muted-foreground mb-1">
                  Histórico de suporte
                </p>
                {detail.data.support_history.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma solicitação de suporte registrada.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {detail.data.support_history.map((s) => (
                      <li key={String(s["id"])}>
                        {String(s["protocol"])} · {String(s["subject"])} · {String(s["status"])} ·{" "}
                        {dateBR(s["created_at"])}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="font-semibold text-xs uppercase text-muted-foreground mb-1">
                  Logs de ações administrativas
                </p>
                {detail.data.admin_actions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma ação administrativa registrada.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {detail.data.admin_actions.map((a) => (
                      <li key={String(a["id"])}>
                        {String(a["action"])} · {dateBR(a["created_at"])}
                        {a["reason"] ? ` · ${String(a["reason"])}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}

          <CompanyFeaturesPanel workspaceId={selected.id} />

          <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--border)" }}>
            <p className="text-sm font-semibold">Suspender ou reativar empresa</p>
            <input
              className="cf-input w-full px-3 py-2 text-sm"
              placeholder="Motivo (obrigatório para suspender)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <button
                className="cf-btn-secondary px-3 py-2 text-sm"
                disabled={statusMutation.isPending || reason.trim().length < 5}
                onClick={() =>
                  statusMutation.mutate({ workspace_id: selected.id, status: "suspended", reason })
                }
              >
                Suspender empresa
              </button>
              <button
                className="cf-btn-primary px-3 py-2 text-sm"
                disabled={statusMutation.isPending}
                onClick={() =>
                  statusMutation.mutate({
                    workspace_id: selected.id,
                    status: "active",
                    reason: reason.trim() || "Reativação administrativa",
                  })
                }
              >
                Reativar empresa
              </button>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
