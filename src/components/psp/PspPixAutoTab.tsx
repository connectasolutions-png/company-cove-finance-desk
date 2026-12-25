import React, { useCallback, useEffect, useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { pspApi } from "@/services/psp";
import { formatCurrencyBRL } from "@/utils/validators";

const PERIODICITIES = [
  { key: "weekly", label: "Semanal" },
  { key: "monthly", label: "Mensal" },
  { key: "quarterly", label: "Trimestral" },
  { key: "semiannual", label: "Semestral" },
  { key: "annual", label: "Anual" },
  { key: "custom", label: "Personalizada" },
];

const STATUS_LABEL: Record<string, string> = {
  pending: "Aguardando consentimento",
  authorized: "Autorizado",
  active: "Ativo",
  suspended: "Suspenso",
  cancelled: "Cancelado",
  expired: "Expirado",
  rejected: "Recusado",
};

export const PspPixAutoTab: React.FC = () => {
  const { notify } = useApp();
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    client_id: "",
    psp_key: "asaas",
    periodicity: "monthly",
    custom_days: "0",
    amount_cents: "0",
    next_charge_date: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await pspApi.pixAutoList());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar PIX Automático.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    if (!form.client_id.trim()) {
      notify("Informe o ID do cliente.", "warn");
      return;
    }
    setBusy(true);
    try {
      await pspApi.pixAutoCreate({
        client_id: form.client_id.trim(),
        psp_key: form.psp_key,
        periodicity: form.periodicity,
        custom_days: Number(form.custom_days) || 0,
        amount_cents: Math.round(Number(form.amount_cents) || 0),
        next_charge_date: form.next_charge_date || undefined,
      });
      notify("Solicitação de autorização registrada. O pagador precisa consentir no app do banco.", "good");
      setForm({ ...form, client_id: "", amount_cents: "0" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar autorização.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(id: string, status: string) {
    setBusy(true);
    try {
      await pspApi.pixAutoStatus(id, status);
      notify("Status atualizado.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar status.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 text-xs" style={{ color: "var(--ink-2)" }}>
        <Repeat className="w-4 h-4 inline mr-1.5" />
        PIX Automático é diferente de PIX tradicional e de cobrança recorrente manual: exige autorização
        do pagador no ambiente do banco. Só é exibido como PIX Automático quando o PSP suporta o recurso
        (Asaas e Efí).
      </div>

      <section className="cf-card p-5 space-y-3">
        <h3 className="font-display font-bold text-base">Nova autorização</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <input value={form.client_id} onChange={(e) => setForm((p) => ({ ...p, client_id: e.target.value }))} placeholder="ID do cliente" className="cf-input px-3 py-2 text-sm" />
          <select value={form.psp_key} onChange={(e) => setForm((p) => ({ ...p, psp_key: e.target.value }))} className="cf-input px-3 py-2 text-sm">
            <option value="asaas">Asaas</option>
            <option value="efi">Efí Bank</option>
          </select>
          <select value={form.periodicity} onChange={(e) => setForm((p) => ({ ...p, periodicity: e.target.value }))} className="cf-input px-3 py-2 text-sm">
            {PERIODICITIES.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>
          <input type="number" value={form.custom_days} onChange={(e) => setForm((p) => ({ ...p, custom_days: e.target.value }))} placeholder="Dias (personalizada)" className="cf-input px-3 py-2 text-sm" />
          <input type="number" value={form.amount_cents} onChange={(e) => setForm((p) => ({ ...p, amount_cents: e.target.value }))} placeholder="Valor (centavos)" className="cf-input px-3 py-2 text-sm" />
          <input type="date" value={form.next_charge_date} onChange={(e) => setForm((p) => ({ ...p, next_charge_date: e.target.value }))} className="cf-input px-3 py-2 text-sm" />
        </div>
        <button type="button" disabled={busy} onClick={() => void create()} className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60">
          <Plus className="w-4 h-4" /> Solicitar autorização
        </button>
      </section>

      <section className="cf-card p-5 overflow-x-auto">
        <h3 className="font-display font-bold text-base mb-3">Autorizações</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left" style={{ color: "var(--ink-3)" }}>
              <th className="pb-2 pr-3">Cliente</th>
              <th className="pb-2 pr-3">PSP</th>
              <th className="pb-2 pr-3">Periodicidade</th>
              <th className="pb-2 pr-3">Valor</th>
              <th className="pb-2 pr-3">Próxima cobrança</th>
              <th className="pb-2 pr-3">Status</th>
              <th className="pb-2">Ações</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => {
              const id = String(a["id"]);
              const status = String(a["status"] ?? "pending");
              return (
                <tr key={id} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-1.5 pr-3">{String(a["client_id"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(a["psp_key"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(a["periodicity"] ?? "")}</td>
                  <td className="py-1.5 pr-3 font-mono-num">{formatCurrencyBRL(Number(a["amount_cents"] ?? 0))}</td>
                  <td className="py-1.5 pr-3">{String(a["next_charge_date"] ?? "—")}</td>
                  <td className="py-1.5 pr-3">{STATUS_LABEL[status] ?? status}</td>
                  <td className="py-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {status === "pending" ? (
                        <button type="button" disabled={busy} onClick={() => void changeStatus(id, "authorized")} className="cf-btn-primary px-2 py-1 text-[11px] disabled:opacity-60">
                          Marcar autorizado
                        </button>
                      ) : null}
                      {status === "authorized" ? (
                        <button type="button" disabled={busy} onClick={() => void changeStatus(id, "active")} className="cf-btn-primary px-2 py-1 text-[11px] disabled:opacity-60">
                          Ativar
                        </button>
                      ) : null}
                      {status !== "cancelled" ? (
                        <button type="button" disabled={busy} onClick={() => void changeStatus(id, "cancelled")} className="cf-btn-secondary px-2 py-1 text-[11px] disabled:opacity-60">
                          Cancelar
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {items.length === 0 ? (
              <tr><td colSpan={7} className="py-3" style={{ color: "var(--ink-3)" }}>Nenhuma autorização registrada.</td></tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </div>
  );
};
