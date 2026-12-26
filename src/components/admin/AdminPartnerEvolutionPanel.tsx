import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plug, RefreshCw, Save } from "lucide-react";
import { adminRequest, type AdminPartnerEvolutionRow } from "@/services/admin";

function PartnerRow({ row }: { row: AdminPartnerEvolutionRow }) {
  const qc = useQueryClient();
  const [maxInstances, setMaxInstances] = useState(String(row.max_instances));
  const [maxMessages, setMaxMessages] = useState(String(row.max_messages_month));
  const [active, setActive] = useState(row.active);
  const [feedback, setFeedback] = useState("");

  const save = useMutation({
    mutationFn: () =>
      adminRequest<{ saved: boolean }>("partner-evolution-limits", {
        method: "POST",
        body: {
          partner_id: row.partner_id,
          max_instances: Number(maxInstances) || 0,
          max_messages_month: Number(maxMessages) || 0,
          active,
        },
      }),
    onSuccess: () => {
      setFeedback("Limites atualizados e registrados na auditoria.");
      qc.invalidateQueries({ queryKey: ["admin", "partner-evolution"] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  return (
    <div className="cf-card-subtle p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-sm truncate">{row.commercial_name || "Parceiro"}</p>
          <p className="text-[11px] text-muted-foreground">
            Modo: {row.mode === "own" ? "Evolution API própria" : "Infraestrutura da plataforma"}
            {row.base_url ? ` · ${row.base_url}` : ""}
          </p>
        </div>
        <span
          className="text-xs px-2 py-1 rounded-full"
          style={{
            backgroundColor:
              row.connection_status === "connected"
                ? "var(--good-soft)"
                : row.connection_status === "error"
                  ? "var(--bad-soft)"
                  : "var(--noir-2)",
            color:
              row.connection_status === "connected"
                ? "var(--good)"
                : row.connection_status === "error"
                  ? "var(--bad)"
                  : "var(--ink-2)",
          }}
        >
          {row.connection_status === "connected"
            ? "API disponível"
            : row.connection_status === "error"
              ? "API indisponível"
              : "Não verificada"}
        </span>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Instâncias: {row.instances_total} · Conectadas: {row.instances_connected} · Suspensas:{" "}
        {row.instances_suspended}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[11px] space-y-1">
          <span>Máx. instâncias (0 = sem teto)</span>
          <input
            className="cf-input text-xs w-28"
            type="number"
            min={0}
            value={maxInstances}
            onChange={(e) => setMaxInstances(e.target.value)}
          />
        </label>
        <label className="text-[11px] space-y-1">
          <span>Máx. mensagens/mês (0 = sem teto)</span>
          <input
            className="cf-input text-xs w-32"
            type="number"
            min={0}
            value={maxMessages}
            onChange={(e) => setMaxMessages(e.target.value)}
          />
        </label>
        <label className="text-[11px] inline-flex items-center gap-1.5 pb-2">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Ativo
        </label>
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => save.mutate()}
          className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <Save className="h-3.5 w-3.5" /> Salvar limites
        </button>
      </div>
      {row.last_error ? (
        <p className="text-[11px]" style={{ color: "var(--bad)" }}>{row.last_error}</p>
      ) : null}
      {feedback ? <p className="text-[11px] text-muted-foreground">{feedback}</p> : null}
    </div>
  );
}

export function AdminPartnerEvolutionPanel() {
  const q = useQuery({
    queryKey: ["admin", "partner-evolution"],
    queryFn: () => adminRequest<{ items: AdminPartnerEvolutionRow[] }>("partner-evolution-list"),
    retry: false,
  });

  return (
    <section className="cf-card p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <Plug className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold">Evolution API dos compradores White Label</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cada comprador utiliza a própria infraestrutura. O administrador principal acompanha
              disponibilidade, consumo e limites sem acessar API Keys nem QR Codes.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => q.refetch()}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      </div>
      {q.isPending ? (
        <p role="status" className="text-sm">Carregando parceiros...</p>
      ) : q.isError ? (
        <p role="alert" className="text-sm">{q.error?.message ?? "Não foi possível carregar os parceiros."}</p>
      ) : (q.data?.items ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum comprador White Label cadastrado.</p>
      ) : (
        <div className="space-y-2">
          {(q.data?.items ?? []).map((row) => (
            <PartnerRow key={row.partner_id} row={row} />
          ))}
        </div>
      )}
    </section>
  );
}
