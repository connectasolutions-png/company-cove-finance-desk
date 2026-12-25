import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Mail, MessageCircle, Smartphone } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commApi, type CommStats } from "@/services/comm";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const CHANNEL_ICON: Record<string, React.ReactNode> = {
  whatsapp: <MessageCircle className="w-3.5 h-3.5" />,
  email: <Mail className="w-3.5 h-3.5" />,
  sms: <Smartphone className="w-3.5 h-3.5" />,
};

function fmtDateTime(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
}

export const CommResultsTab: React.FC = () => {
  const { notify } = useApp();
  const [stats, setStats] = useState<CommStats | null>(null);
  const [messages, setMessages] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [channelFilter, setChannelFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, m] = await Promise.all([
        commApi.stats(),
        commApi.messages({ channel: channelFilter || undefined, limit: "80" }),
      ]);
      setStats(s);
      setMessages(m);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar resultados.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify, channelFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !stats) return <div className="cf-card p-6 h-64 animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Mensagens enviadas" value={String(stats.totals.sent)} hint={`${stats.totals.delivered} entregue(s)`} />
        <StatCard label="Falhas" value={String(stats.totals.failed)} tone={stats.totals.failed > 0 ? "warn" : undefined} />
        <StatCard label="Aberturas / cliques" value={`${stats.totals.opened} / ${stats.totals.clicked}`} hint="E-mail com rastreamento" />
        <StatCard label="Custo registrado" value={formatCurrencyBRL(stats.totals.cost_cents)} hint="Somatório por canal" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="cf-card p-5">
          <h3 className="font-display font-bold text-base flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4" /> Desempenho por canal
          </h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="pb-2 pr-3">Canal</th>
                <th className="pb-2 pr-3">Enviadas</th>
                <th className="pb-2 pr-3">Entregues</th>
                <th className="pb-2 pr-3">Falhas</th>
                <th className="pb-2 pr-3">Abertas</th>
                <th className="pb-2">Custo</th>
              </tr>
            </thead>
            <tbody>
              {stats.by_channel.map((c) => (
                <tr key={c.channel} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 pr-3 inline-flex items-center gap-1.5">
                    {CHANNEL_ICON[c.channel] ?? null} {c.channel}
                  </td>
                  <td className="py-2 pr-3 font-mono-num">{c.sent}</td>
                  <td className="py-2 pr-3 font-mono-num">{c.delivered}</td>
                  <td className="py-2 pr-3 font-mono-num">{c.failed}</td>
                  <td className="py-2 pr-3 font-mono-num">{c.opened}</td>
                  <td className="py-2 font-mono-num">{formatCurrencyBRL(c.cost_cents)}</td>
                </tr>
              ))}
              {stats.by_channel.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-3" style={{ color: "var(--ink-3)" }}>
                    Nenhuma mensagem registrada ainda.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>

        <section className="cf-card p-5">
          <h3 className="font-display font-bold text-base mb-3">Recuperação de cobranças</h3>
          <div className="grid grid-cols-2 gap-3">
            <StatCard label="Cobranças recuperadas" value={String(stats.recovery.recovered_count)} tone="good" />
            <StatCard label="Valor recuperado" value={formatCurrencyBRL(stats.recovery.recovered_cents)} tone="good" />
            <StatCard
              label="Taxa de recuperação"
              value={stats.recovery.recovery_rate_pct !== null ? `${stats.recovery.recovery_rate_pct}%` : "—"}
              hint="Cobranças contatadas que foram pagas"
            />
            <StatCard label="Campanhas" value={String(stats.campaigns.length)} />
          </div>
        </section>
      </div>

      <section className="cf-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-display font-bold text-base">Histórico de comunicações</h3>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="cf-input px-3 py-1.5 text-xs"
          >
            <option value="">Todos os canais</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">E-mail</option>
            <option value="sms">SMS</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="pb-2 pr-3">Data</th>
                <th className="pb-2 pr-3">Canal</th>
                <th className="pb-2 pr-3">Provedor</th>
                <th className="pb-2 pr-3">Destinatário</th>
                <th className="pb-2 pr-3">Evento</th>
                <th className="pb-2 pr-3">Status</th>
                <th className="pb-2">Detalhe</th>
              </tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <tr key={String(m["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(m["created_at"])}</td>
                  <td className="py-1.5 pr-3">{String(m["channel"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(m["provider_key"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(m["recipient"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(m["event_type"] ?? "")}</td>
                  <td className="py-1.5 pr-3">{String(m["status"] ?? "")}</td>
                  <td className="py-1.5 max-w-[260px] truncate" style={{ color: "var(--ink-3)" }}>
                    {String(m["error_detail"] ?? "") || String(m["subject"] ?? "")}
                  </td>
                </tr>
              ))}
              {messages.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-3" style={{ color: "var(--ink-3)" }}>
                    Nenhuma mensagem registrada.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
