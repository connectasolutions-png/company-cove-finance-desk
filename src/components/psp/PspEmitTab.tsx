import React, { useCallback, useEffect, useState } from "react";
import { CreditCard, Send } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { pspApi, type PspProviderRow } from "@/services/psp";

const METHODS = [
  { key: "pix", label: "PIX" },
  { key: "boleto", label: "Boleto" },
  { key: "card", label: "Cartão (tokenizado)" },
];

export const PspEmitTab: React.FC = () => {
  const { notify } = useApp();
  const [providers, setProviders] = useState<PspProviderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ charge_id: "", method: "pix", psp_key: "", installments: "1", card_token: "", card_payment_token: "" });
  const [result, setResult] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await pspApi.providers();
      setProviders(p.filter((r) => r.is_enabled));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar PSPs.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function emit() {
    if (!form.charge_id.trim()) {
      notify("Informe o ID da cobrança.", "warn");
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await pspApi.createCharge({
        charge_id: form.charge_id.trim(),
        method: form.method,
        psp_key: form.psp_key || undefined,
        installments: Number(form.installments) || 1,
        card_token: form.card_token || undefined,
        card_payment_token: form.card_payment_token || undefined,
      });
      setResult(res);
      notify(
        res["ok"]
          ? `Cobrança emitida via ${String(res["pspKey"])} (${String(res["status"])}).`
          : String(res["error"] ?? "Falha ao emitir cobrança."),
        res["ok"] ? "good" : "bad",
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao emitir cobrança.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <section className="cf-card p-5 space-y-3">
        <h3 className="font-display font-bold text-base flex items-center gap-2">
          <CreditCard className="w-4 h-4" /> Emitir cobrança via PSP
        </h3>
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Selecione uma cobrança existente e o meio de pagamento. O roteamento escolhe o PSP principal
          habilitado para o meio; se o resultado da primeira operação for desconhecido, o sistema consulta
          o provedor antes de qualquer fallback — nunca cria cobrança duplicada.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>ID da cobrança</span>
            <input
              value={form.charge_id}
              onChange={(e) => setForm((p) => ({ ...p, charge_id: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
              placeholder="uuid da cobrança"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Meio de pagamento</span>
            <select
              value={form.method}
              onChange={(e) => setForm((p) => ({ ...p, method: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            >
              {METHODS.map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>PSP (opcional)</span>
            <select
              value={form.psp_key}
              onChange={(e) => setForm((p) => ({ ...p, psp_key: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            >
              <option value="">Automático (principal)</option>
              {providers.map((p) => (
                <option key={p.psp_key} value={p.psp_key}>{p.psp_key}</option>
              ))}
            </select>
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Parcelas (cartão)</span>
            <input
              type="number"
              min={1}
              max={24}
              value={form.installments}
              onChange={(e) => setForm((p) => ({ ...p, installments: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          {form.method === "card" ? (
            <>
              <label className="text-xs space-y-1 sm:col-span-2">
                <span style={{ color: "var(--ink-2)" }}>Token do cartão (gerado no checkout do PSP)</span>
                <input
                  value={form.card_token}
                  onChange={(e) => setForm((p) => ({ ...p, card_token: e.target.value }))}
                  className="cf-input w-full px-3 py-2 text-sm"
                  autoComplete="off"
                />
              </label>
              <label className="text-xs space-y-1 sm:col-span-2">
                <span style={{ color: "var(--ink-2)" }}>Payment method ID do cartão</span>
                <input
                  value={form.card_payment_token}
                  onChange={(e) => setForm((p) => ({ ...p, card_payment_token: e.target.value }))}
                  className="cf-input w-full px-3 py-2 text-sm"
                  autoComplete="off"
                />
              </label>
            </>
          ) : null}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void emit()}
          className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <Send className="w-4 h-4" /> Emitir
        </button>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          O Connect Finance não armazena número completo de cartão, CVV nem dados de autenticação. Use
          apenas tokens gerados pelo checkout hospedado do provedor.
        </p>
      </section>

      {result ? (
        <section className="cf-card p-5 space-y-2 text-xs">
          <h3 className="font-display font-bold text-base">Resultado</h3>
          <pre className="overflow-x-auto p-3 rounded-lg" style={{ backgroundColor: "var(--card-3)" }}>
            {JSON.stringify(result, null, 2)}
          </pre>
        </section>
      ) : null}
    </div>
  );
};
