import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { centralApi, type CentralSubscriptionRow } from "@/services/admin";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dateBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("pt-BR");
}

const STATUS_LABEL: Record<string, string> = {
  active: "Ativa",
  trial: "Teste",
  paused: "Pausada",
  cancelled: "Cancelada",
};

export function AdminSubscriptionsPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<CentralSubscriptionRow | null>(null);
  const [planId, setPlanId] = useState("");
  const [status, setStatus] = useState("active");
  const [reason, setReason] = useState("");

  const q = useQuery({
    queryKey: ["admin", "central-subscriptions"],
    queryFn: () => centralApi.subscriptions(),
    retry: false,
  });

  const update = useMutation({
    mutationFn: () =>
      centralApi.updateSubscription({
        workspace_id: editing!.workspace_id,
        plan_id: planId,
        status,
        reason,
      }),
    onSuccess: async () => {
      setMessage("Assinatura atualizada e alteração registrada no histórico.");
      setEditing(null);
      setReason("");
      await qc.invalidateQueries({ queryKey: ["admin", "central-subscriptions"] });
      await qc.invalidateQueries({ queryKey: ["admin", "central-dashboard"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const items = q.data?.items ?? [];
  const plans = q.data?.plans ?? [];

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Gestão de assinaturas</p>
        <p className="text-xs text-muted-foreground mt-1">
          Plano, período, pagamento, renovação, cancelamento e inadimplência. Alterações exigem
          justificativa e são registradas. O Mercado Pago e as regras atuais de cobrança são
          preservados.
        </p>
        <p className="text-xs text-muted-foreground mt-2">
          Para cadastrar uma pessoa ou trocar o plano de um usuário específico, use a área{" "}
          <strong>Usuários e planos</strong> no menu lateral.
        </p>
      </div>

      {message ? (
        <p role="status" className="cf-card p-3 text-sm">
          {message}
        </p>
      ) : null}
      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar assinaturas."}
        </p>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {items.map((s) => (
          <section key={s.id} className="cf-card p-4 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{s.workspace_name || "Empresa"}</p>
                <p className="text-xs text-muted-foreground">{s.workspace_email}</p>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full ${
                  s.overdue
                    ? "bg-red-500/15 text-red-600"
                    : s.status === "active"
                      ? "bg-emerald-500/15 text-emerald-600"
                      : "bg-amber-500/15 text-amber-600"
                }`}
              >
                {s.overdue ? "Inadimplente" : (STATUS_LABEL[s.status] ?? s.status)}
              </span>
            </div>
            <p className="text-xs">
              Plano: <strong>{s.plan_name || "—"}</strong> · Valor:{" "}
              <strong>{money(Number(s["price_cents"] ?? 0))}</strong> · Periodicidade:{" "}
              {String(s["billing_type"] ?? "monthly")}
            </p>
            <p className="text-xs text-muted-foreground">
              Início: {dateBR(s["starts_at"])} · Próximo vencimento: {dateBR(s["next_due_at"])} · Fim:{" "}
              {dateBR(s["ends_at"])}
            </p>
            {s.last_payment ? (
              <p className="text-xs text-muted-foreground">
                Último pagamento: {money(Number(s.last_payment["amount_cents"] ?? 0))} ·{" "}
                {String(s.last_payment["status"] ?? "")} · {dateBR(s.last_payment["created_at"])}
              </p>
            ) : null}
            <button
              className="cf-btn-secondary px-3 py-1.5 text-xs mt-1"
              onClick={() => {
                setEditing(s);
                setPlanId(s.plan_id);
                setStatus(s.status);
                setReason("");
                setMessage(null);
              }}
            >
              Alterar plano ou situação
            </button>
          </section>
        ))}
        {q.data && items.length === 0 ? (
          <p className="cf-card p-4 text-sm">Nenhuma assinatura cadastrada.</p>
        ) : null}
      </div>

      {editing ? (
        <section className="cf-card p-4 space-y-3">
          <p className="font-semibold">Alterar assinatura de {editing.workspace_name}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm space-y-1">
              <span>Plano</span>
              <select
                className="cf-input w-full px-3 py-2"
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={String(p["id"])} value={String(p["id"])}>
                    {String(p["name"])} — {money(Number(p["monthly_price_cents"] ?? 0))}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm space-y-1">
              <span>Situação</span>
              <select
                className="cf-input w-full px-3 py-2"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Ativa</option>
                <option value="trial">Teste</option>
                <option value="paused">Pausada</option>
                <option value="cancelled">Cancelada</option>
              </select>
            </label>
          </div>
          <label className="block text-sm space-y-1">
            <span>Justificativa da alteração (obrigatória)</span>
            <textarea
              className="cf-input w-full px-3 py-2 min-h-[70px]"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex.: Solicitação do cliente para upgrade de plano registrada no protocolo 5678."
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className="cf-btn-primary px-4 py-2 text-sm"
              disabled={update.isPending || reason.trim().length < 5 || !planId}
              onClick={() => update.mutate()}
            >
              Salvar alteração
            </button>
            <button className="cf-btn-secondary px-4 py-2 text-sm" onClick={() => setEditing(null)}>
              Cancelar
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
