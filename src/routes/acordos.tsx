import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useCallback, useEffect, useState } from "react";
import { Check, CheckCheck, HandCoins, History, Plus, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  advancedApi,
  type NegotiationProposalRow,
  type NegotiationRow,
  type OverdueCharge,
} from "@/services/advanced";
import { EmptyState, PageHeader, StatCard } from "@/components/advanced/PageHeader";
import { Modal } from "@/components/Modal";
import { useMemberAccess } from "@/hooks/useMemberAccess";
import { formatCurrencyBRL, formatDateBR } from "@/utils/validators";

const STATUS_LABEL: Record<string, string> = {
  pending_approval: "Aguardando aprovação",
  approved: "Aprovado",
  rejected: "Rejeitado",
  cancelled: "Cancelado",
  settled: "Quitado",
};

const STATUS_COLOR: Record<string, string> = {
  pending_approval: "var(--warn)",
  approved: "var(--good)",
  rejected: "var(--bad)",
  cancelled: "var(--ink-3)",
  settled: "var(--good)",
};

function NegotiationsPage() {
  const { notify } = useApp();
  const { can } = useMemberAccess();
  const [overdue, setOverdue] = useState<OverdueCharge[]>([]);
  const [negotiations, setNegotiations] = useState<NegotiationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [charge, setCharge] = useState<OverdueCharge | null>(null);
  const [discountPct, setDiscountPct] = useState("0");
  const [installments, setInstallments] = useState("1");
  const [firstDue, setFirstDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState("");
  const [simulation, setSimulation] = useState<{
    open_amount_cents: number;
    discount_cents: number;
    negotiated_total_cents: number;
    installment_cents: number;
    schedule: Array<{ number: number; due_date: string; amount_cents: number }>;
  } | null>(null);
  const [rejecting, setRejecting] = useState<NegotiationRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [proposalsFor, setProposalsFor] = useState<string | null>(null);
  const [proposals, setProposals] = useState<NegotiationProposalRow[]>([]);
  const [accepting, setAccepting] = useState<NegotiationRow | null>(null);
  const [acceptName, setAcceptName] = useState("");
  const [acceptChannel, setAcceptChannel] = useState("whatsapp");
  const [acceptNote, setAcceptNote] = useState("");
  const [newVersionFor, setNewVersionFor] = useState<NegotiationRow | null>(null);
  const [newDiscount, setNewDiscount] = useState("0");
  const [newInstallments, setNewInstallments] = useState("1");
  const [newFirstDue, setNewFirstDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.negotiations.overdue();
      setOverdue(res.overdue);
      setNegotiations(res.negotiations);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar negociações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function simulate() {
    if (!charge) return;
    try {
      const res = await advancedApi.negotiations.simulate({
        charge_id: charge.id,
        discount_pct: Number(discountPct.replace(",", ".")) || 0,
        installments: Number(installments) || 1,
        first_due_date: firstDue,
      });
      setSimulation(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro na simulação.", "bad");
    }
  }

  function openProposal(c: OverdueCharge) {
    setCharge(c);
    setDiscountPct("0");
    setInstallments("1");
    setNotes("");
    setSimulation(null);
    const d = new Date();
    d.setDate(d.getDate() + 3);
    setFirstDue(d.toISOString().slice(0, 10));
    setModalOpen(true);
  }

  async function createProposal() {
    if (!charge) return;
    setBusy(true);
    try {
      await advancedApi.negotiations.create({
        charge_id: charge.id,
        discount_pct: Number(discountPct.replace(",", ".")) || 0,
        installments: Number(installments) || 1,
        first_due_date: firstDue,
        notes,
      });
      notify("Proposta registrada. Ela precisa de aprovação de um usuário autorizado.", "good");
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar proposta.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function approve(n: NegotiationRow) {
    setBusy(true);
    try {
      const res = await advancedApi.negotiations.approve(n.id);
      notify(
        `Acordo aprovado. ${res.created_charges} parcela(s) criada(s) como cobranças pendentes.`,
        "good",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao aprovar acordo.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    if (!rejecting) return;
    setBusy(true);
    try {
      await advancedApi.negotiations.reject(rejecting.id, rejectReason);
      notify("Proposta rejeitada.", "info");
      setRejecting(null);
      setRejectReason("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao rejeitar.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function loadProposals(negotiationId: string) {
    if (proposalsFor === negotiationId) {
      setProposalsFor(null);
      setProposals([]);
      return;
    }
    try {
      const rows = await advancedApi.negotiations.proposals(negotiationId);
      setProposals(rows);
      setProposalsFor(negotiationId);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar propostas.", "bad");
    }
  }

  async function decideProposal(proposalId: string, decision: "approve" | "reject") {
    setBusy(true);
    try {
      await advancedApi.negotiations.decideProposal(proposalId, decision);
      notify(decision === "approve" ? "Proposta aprovada." : "Proposta rejeitada.", "good");
      if (proposalsFor) setProposals(await advancedApi.negotiations.proposals(proposalsFor));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao decidir proposta.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function submitNewVersion() {
    if (!newVersionFor) return;
    setBusy(true);
    try {
      await advancedApi.negotiations.propose({
        negotiation_id: newVersionFor.id,
        discount_pct: Number(newDiscount.replace(",", ".")) || 0,
        installments: Number(newInstallments) || 1,
        first_due_date: newFirstDue,
      });
      notify("Nova versão da proposta registrada. Ela precisa de nova aprovação.", "good");
      setNewVersionFor(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar nova proposta.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function registerAcceptance() {
    if (!accepting) return;
    setBusy(true);
    try {
      await advancedApi.negotiations.accept({
        negotiation_id: accepting.id,
        accepted_by_name: acceptName,
        channel: acceptChannel,
        note: acceptNote,
      });
      notify("Aceite do acordo registrado no histórico.", "good");
      setAccepting(null);
      setAcceptName("");
      setAcceptNote("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar aceite.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const pending = negotiations.filter((n) => n.status === "pending_approval");
  const approved = negotiations.filter((n) => n.status === "approved");
  const totalOpen = overdue.reduce((s, c) => s + c.open_amount_cents, 0);
  const totalNegotiated = approved.reduce((s, n) => s + n.negotiated_total_cents, 0);
  const totalDiscount = approved.reduce((s, n) => s + n.discount_cents, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Recuperação de inadimplência"
        title="Acordos e negociações"
        description="Selecione cobranças vencidas, simule descontos e parcelamentos e envie a proposta para aprovação. Nenhum desconto é concedido e nenhum acordo é aprovado automaticamente — a aprovação exige um usuário com permissão."
      />

      {loading ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Cobranças vencidas" value={String(overdue.length)} tone={overdue.length > 0 ? "warn" : "default"} />
            <StatCard label="Em aberto vencido" value={formatCurrencyBRL(totalOpen)} tone="bad" />
            <StatCard label="Propostas pendentes" value={String(pending.length)} tone={pending.length > 0 ? "warn" : "default"} />
            <StatCard
              label="Acordos aprovados"
              value={formatCurrencyBRL(totalNegotiated)}
              hint={`Descontos concedidos: ${formatCurrencyBRL(totalDiscount)}`}
              tone="good"
            />
          </div>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Cobranças vencidas</h2>
            {overdue.length === 0 ? (
              <EmptyState title="Nenhuma cobrança vencida" hint="Sua carteira está em dia." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Cobrança</th>
                      <th className="py-2">Cliente</th>
                      <th className="py-2">Vencimento</th>
                      <th className="py-2 text-right">Atraso</th>
                      <th className="py-2 text-right">Em aberto</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {overdue.map((c) => (
                      <tr key={c.id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2">
                          <span className="font-semibold">{c.charge_code}</span>
                          <span className="block" style={{ color: "var(--ink-3)" }}>{c.title}</span>
                        </td>
                        <td className="py-2">{c.cf_clients?.name ?? "—"}</td>
                        <td className="py-2">{formatDateBR(c.due_date)}</td>
                        <td className="py-2 text-right font-mono-num" style={{ color: "var(--bad)" }}>
                          {c.days_overdue}d
                        </td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(c.open_amount_cents)}</td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => openProposal(c)}
                            className="cf-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            Simular acordo
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <HandCoins className="w-4 h-4" />
              Histórico de negociações
            </h2>
            {negotiations.length === 0 ? (
              <EmptyState title="Nenhuma negociação registrada" hint="Simule um acordo a partir de uma cobrança vencida." />
            ) : (
              <div className="space-y-2">
                {negotiations.map((n) => (
                  <article
                    key={n.id}
                    className="p-3 rounded-xl border text-xs space-y-2"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {n.cf_charges?.charge_code ?? "Cobrança"} · {n.cf_charges?.cf_clients?.name ?? "Cliente"}
                        </p>
                        <p style={{ color: "var(--ink-3)" }}>
                          Em aberto {formatCurrencyBRL(n.open_amount_cents)} · desconto {Number(n.discount_pct).toFixed(1)}% (
                          {formatCurrencyBRL(n.discount_cents)}) · {n.installments}x de{" "}
                          {formatCurrencyBRL(n.installment_cents)} · 1º venc. {formatDateBR(n.first_due_date)}
                        </p>
                        {n.notes ? <p className="mt-1">Obs.: {n.notes}</p> : null}
                        {n.rejection_reason ? (
                          <p className="mt-1" style={{ color: "var(--bad)" }}>
                            Motivo da rejeição: {n.rejection_reason}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                        style={{ color: STATUS_COLOR[n.status], backgroundColor: "var(--card-3)" }}
                      >
                        {STATUS_LABEL[n.status] ?? n.status}
                      </span>
                    </div>
                    {n.status === "pending_approval" ? (
                      <div className="flex flex-wrap gap-1.5">
                        {can("charges", "approve") ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void approve(n)}
                              className="cf-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                            >
                              <Check className="w-3 h-3" />
                              Aprovar acordo
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRejecting(n);
                                setRejectReason("");
                              }}
                              className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                            >
                              <X className="w-3 h-3" />
                              Rejeitar
                            </button>
                          </>
                        ) : (
                          <span style={{ color: "var(--ink-3)" }}>
                            Aguardando aprovação de um perfil autorizado (Financeiro, Administrador ou Proprietário).
                          </span>
                        )}
                      </div>
                    ) : null}

                    {n.accepted_at ? (
                      <p className="text-[11px]" style={{ color: "var(--good)" }}>
                        Aceite registrado em {formatDateBR(String(n.accepted_at).slice(0, 10))}
                        {n.accepted_by_name ? ` por ${n.accepted_by_name}` : ""}
                        {n.acceptance_channel ? ` · canal ${n.acceptance_channel}` : ""}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void loadProposals(n.id)}
                        className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                      >
                        <History className="w-3 h-3" />
                        {proposalsFor === n.id ? "Ocultar propostas" : "Histórico de propostas"}
                      </button>
                      {n.status === "pending_approval" || n.status === "approved" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setNewVersionFor(n);
                            setNewDiscount(String(Number(n.discount_pct ?? 0)));
                            setNewInstallments(String(Number(n.installments ?? 1)));
                            setNewFirstDue(String(n.first_due_date ?? "").slice(0, 10));
                          }}
                          className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          Nova versão
                        </button>
                      ) : null}
                      {n.status === "approved" && !n.accepted_at ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAccepting(n);
                            setAcceptName("");
                            setAcceptNote("");
                            setAcceptChannel("whatsapp");
                          }}
                          className="cf-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                        >
                          <CheckCheck className="w-3 h-3" />
                          Registrar aceite
                        </button>
                      ) : null}
                    </div>

                    {proposalsFor === n.id ? (
                      <div className="rounded-lg border p-2 space-y-1.5" style={{ borderColor: "var(--line)" }}>
                        {proposals.length === 0 ? (
                          <p style={{ color: "var(--ink-3)" }}>Nenhuma proposta versionada para esta negociação.</p>
                        ) : (
                          proposals.map((p) => (
                            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                v{p.version} · {Number(p.discount_pct).toFixed(1)}% desc. · {p.installments}x de{" "}
                                {formatCurrencyBRL(p.installment_cents)} · total{" "}
                                {formatCurrencyBRL(p.negotiated_total_cents)} · {p.status}
                              </span>
                              {p.status === "pending" && can("charges", "approve") ? (
                                <span className="flex gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void decideProposal(p.id, "approve")}
                                    className="cf-btn-primary px-2 py-0.5 text-[11px]"
                                  >
                                    Aprovar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void decideProposal(p.id, "reject")}
                                    className="cf-btn-secondary px-2 py-0.5 text-[11px]"
                                  >
                                    Rejeitar
                                  </button>
                                </span>
                              ) : null}
                            </div>
                          ))
                        )}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Simular acordo"
        subtitle={charge ? `${charge.charge_code} · ${charge.cf_clients?.name ?? ""}` : undefined}
        size="lg"
      >
        {charge ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Desconto (%)</span>
                <input
                  value={discountPct}
                  onChange={(e) => setDiscountPct(e.target.value)}
                  inputMode="decimal"
                  className="cf-input w-full px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Parcelas</span>
                <input
                  value={installments}
                  onChange={(e) => setInstallments(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  className="cf-input w-full px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>1º vencimento</span>
                <input
                  type="date"
                  value={firstDue}
                  onChange={(e) => setFirstDue(e.target.value)}
                  className="cf-input w-full px-3 py-2"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => void simulate()}
              className="cf-btn-secondary px-3 py-2 text-xs"
            >
              Simular
            </button>

            {simulation ? (
              <div className="p-3 rounded-xl border text-xs space-y-2" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                <p>
                  Em aberto: <strong>{formatCurrencyBRL(simulation.open_amount_cents)}</strong> · Desconto:{" "}
                  <strong>{formatCurrencyBRL(simulation.discount_cents)}</strong> · Total negociado:{" "}
                  <strong>{formatCurrencyBRL(simulation.negotiated_total_cents)}</strong>
                </p>
                <ul className="space-y-1">
                  {simulation.schedule.map((s) => (
                    <li key={s.number} className="flex justify-between">
                      <span>
                        Parcela {s.number} · {formatDateBR(s.due_date)}
                      </span>
                      <span className="font-mono-num">{formatCurrencyBRL(s.amount_cents)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <label className="block text-xs space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Observações da negociação</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                maxLength={600}
                className="cf-input w-full px-3 py-2"
              />
            </label>

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="cf-btn-secondary px-4 py-2 text-xs">
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void createProposal()}
                className="cf-btn-primary px-4 py-2 text-xs disabled:opacity-60"
              >
                Enviar proposta para aprovação
              </button>
            </div>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              A proposta não altera a cobrança nem gera parcelas até ser aprovada por um usuário autorizado.
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(newVersionFor)}
        onClose={() => setNewVersionFor(null)}
        title="Nova versão da proposta"
        subtitle={newVersionFor ? `Negociação de ${formatCurrencyBRL(newVersionFor.open_amount_cents)} em aberto` : undefined}
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Desconto (%)</span>
              <input
                value={newDiscount}
                onChange={(e) => setNewDiscount(e.target.value)}
                inputMode="decimal"
                className="cf-input w-full px-3 py-2"
              />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Parcelas</span>
              <input
                value={newInstallments}
                onChange={(e) => setNewInstallments(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                className="cf-input w-full px-3 py-2"
              />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>1º vencimento</span>
              <input
                type="date"
                value={newFirstDue}
                onChange={(e) => setNewFirstDue(e.target.value)}
                className="cf-input w-full px-3 py-2"
              />
            </label>
          </div>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            A nova versão substitui a proposta anterior, mantém os valores originais da cobrança e exige nova
            aprovação de um perfil autorizado.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewVersionFor(null)} className="cf-btn-secondary px-4 py-2 text-xs">
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void submitNewVersion()}
              className="cf-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              Registrar nova versão
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(accepting)}
        onClose={() => setAccepting(null)}
        title="Registrar aceite do acordo"
        subtitle={accepting ? `${accepting.installments}x de ${formatCurrencyBRL(accepting.installment_cents)}` : undefined}
      >
        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Quem aceitou</span>
            <input
              value={acceptName}
              onChange={(e) => setAcceptName(e.target.value)}
              maxLength={120}
              placeholder="Nome de quem confirmou o acordo"
              className="cf-input w-full px-3 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Canal do aceite</span>
            <select
              value={acceptChannel}
              onChange={(e) => setAcceptChannel(e.target.value)}
              className="cf-input w-full px-3 py-2"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="telefone">Telefone</option>
              <option value="email">E-mail</option>
              <option value="presencial">Presencial</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Observação do aceite</span>
            <textarea
              value={acceptNote}
              onChange={(e) => setAcceptNote(e.target.value)}
              rows={3}
              maxLength={400}
              className="cf-input w-full px-3 py-2"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAccepting(null)} className="cf-btn-secondary px-4 py-2 text-xs">
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void registerAcceptance()}
              className="cf-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              Confirmar aceite
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(rejecting)} onClose={() => setRejecting(null)} title="Rejeitar proposta">
        <div className="space-y-3">
          <label className="block text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Motivo da rejeição</span>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              maxLength={400}
              className="cf-input w-full px-3 py-2"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejecting(null)} className="cf-btn-secondary px-4 py-2 text-xs">
              Voltar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void reject()}
              className="cf-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              Confirmar rejeição
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export const Route = createFileRoute("/acordos")({
  component: () => (
    <FeatureGate featureKey="col_negotiations">
      <NegotiationsPage />
    </FeatureGate>
  ),
});
