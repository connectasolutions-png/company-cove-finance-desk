import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Circle,
  CreditCard,
  FileText,
  Landmark,
  MessageCircle,
  Palette,
  Rocket,
  Users,
  X,
} from "lucide-react";
import { useNavigate } from "@/lib/router-compat";
import { Modal } from "@/components/Modal";
import { useApp } from "@/context/AppContext";
import { api } from "@/services/api";
import { engagementApi, type OnboardingState } from "@/services/engagement";

const STEP_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  company: Building2,
  financial: Landmark,
  billing: FileText,
  clients: Users,
  mercadopago: CreditCard,
  whatsapp: MessageCircle,
  portal: Palette,
  first_charge: Rocket,
};

const STEP_HELP: Record<string, string> = {
  company: "Confirme os dados da sua empresa que aparecem nos documentos, mensagens e portal do cliente.",
  financial: "Defina como sua operação financeira funciona: vencimento padrão, lembretes e chave PIX de referência.",
  billing: "Escolha a régua de cobrança e os lembretes automáticos que serão usados nas suas cobranças.",
  clients: "Cadastre seus primeiros clientes ou importe sua base atual para começar a cobrar.",
  mercadopago: "Conecte sua conta Mercado Pago para gerar PIX com QR Code e confirmação automática de pagamento.",
  whatsapp: "Conecte o WhatsApp pela Evolution API para enviar cobranças, lembretes e confirmações.",
  portal: "Personalize o portal do cliente com o nome, as cores e a mensagem de boas-vindas da sua marca.",
  first_charge: "Crie uma cobrança de teste para validar o fluxo completo: PIX, mensagem e confirmação.",
};

const STEP_LINK: Record<string, string> = {
  company: "/integracoes",
  financial: "/integracoes",
  billing: "/mensagens",
  clients: "/clientes",
  mercadopago: "/integracoes",
  whatsapp: "/integracoes",
  portal: "/comercial",
  first_charge: "/cobrancas",
};

interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
  state: OnboardingState | null;
  onSaved: (next: OnboardingState) => void;
}

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  open,
  onClose,
  state,
  onSaved,
}) => {
  const { workspace, notify, refreshWorkspace } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || !state) return;
    setStep(state.current_step || 1);
    const data = state.data ?? {};
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === "object") {
        for (const [fk, fv] of Object.entries(v as Record<string, unknown>)) {
          flat[`${k}.${fk}`] = String(fv ?? "");
        }
      }
    }
    setForm(flat);
  }, [open, state]);

  const steps = state?.steps ?? [];
  const current = useMemo(() => steps.find((s) => s.step === step), [steps, step]);
  const completed = useMemo(() => new Set(state?.completed_steps ?? []), [state]);

  const setField = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const saveStep = useCallback(
    async (nextStep: number, markDone: boolean) => {
      if (!current) return;
      setSaving(true);
      try {
        const data: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(form)) {
          if (!k.startsWith(`${current.key}.`)) continue;
          const field = k.slice(current.key.length + 1);
          if (!data[current.key]) data[current.key] = {};
          (data[current.key] as Record<string, unknown>)[field] = v;
        }
        const next = await engagementApi.onboarding.save({
          current_step: nextStep,
          step_key: markDone ? current.key : undefined,
          data,
        });
        onSaved(next);
        setStep(nextStep);
        if (current.key === "company" && form["company.name"] && form["company.name"] !== workspace?.name) {
          await api.updateWorkspace({ name: form["company.name"] }).catch(() => undefined);
          await refreshWorkspace().catch(() => undefined);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Não foi possível salvar o progresso.", "bad");
      } finally {
        setSaving(false);
      }
    },
    [current, form, notify, onSaved, refreshWorkspace, workspace?.name],
  );

  const finish = async () => {
    if (!current) return;
    await saveStep(8, true);
    notify("Configuração inicial concluída.", "good");
    onClose();
  };

  if (!open || !state || !current) return null;
  const Icon = STEP_ICON[current.key] ?? Rocket;
  const isLast = step >= 8;
  const done = completed.has(current.key);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Assistente de configuração"
      subtitle={`Etapa ${step} de 8 · ${current.label}`}
      size="lg"
    >
      <div className="space-y-4">
        <ol className="flex flex-wrap gap-1.5" aria-label="Etapas do assistente">
          {steps.map((s) => {
            const active = s.step === step;
            const isDone = completed.has(s.key);
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => setStep(s.step)}
                  aria-current={active ? "step" : undefined}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1"
                  style={{
                    backgroundColor: active ? "var(--accent)" : isDone ? "var(--accent-soft)" : "var(--card-2)",
                    borderColor: active ? "var(--accent)" : "var(--line)",
                    color: active ? "#ffffff" : isDone ? "var(--accent)" : "var(--ink-2)",
                  }}
                >
                  {isDone ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                  {s.step}. {s.label}
                </button>
              </li>
            );
          })}
        </ol>

        <div
          className="rounded-xl border p-4 space-y-3"
          style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
        >
          <div className="flex items-start gap-3">
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <Icon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="font-display font-bold text-base" style={{ color: "var(--ink)" }}>
                {current.label}
              </p>
              <p className="text-xs mt-0.5" style={{ color: "var(--ink-2)" }}>
                {STEP_HELP[current.key]}
              </p>
            </div>
          </div>

          {!current.available ? (
            <p
              className="text-xs rounded-lg px-3 py-2 border"
              style={{ borderColor: "var(--warn)", color: "var(--ink-2)", backgroundColor: "var(--card)" }}
            >
              Este recurso não está incluído no seu plano atual. Você pode pular esta etapa e continuar
              a configuração — nada será exigido além do que o seu plano oferece.
            </p>
          ) : null}

          {current.key === "company" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Nome da empresa
                <input
                  className="cf-input mt-1 w-full"
                  value={form["company.name"] ?? workspace?.name ?? ""}
                  onChange={(e) => setField("company.name", e.target.value)}
                  placeholder="Nome que aparece nas cobranças"
                />
              </label>
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Telefone de contato
                <input
                  className="cf-input mt-1 w-full"
                  value={form["company.phone"] ?? workspace?.phone ?? ""}
                  onChange={(e) => setField("company.phone", e.target.value)}
                  placeholder="(11) 99999-0000"
                />
              </label>
              <label className="block text-xs font-semibold sm:col-span-2" style={{ color: "var(--ink-2)" }}>
                Endereço
                <input
                  className="cf-input mt-1 w-full"
                  value={form["company.address"] ?? workspace?.address ?? ""}
                  onChange={(e) => setField("company.address", e.target.value)}
                  placeholder="Rua, número, cidade e estado"
                />
              </label>
            </div>
          ) : null}

          {current.key === "financial" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Dia padrão de vencimento
                <input
                  type="number"
                  min={1}
                  max={28}
                  className="cf-input mt-1 w-full"
                  value={form["financial.due_day"] ?? "10"}
                  onChange={(e) => setField("financial.due_day", e.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Chave PIX de referência (rótulo)
                <input
                  className="cf-input mt-1 w-full"
                  value={form["financial.pix_label"] ?? workspace?.pix_key_label ?? ""}
                  onChange={(e) => setField("financial.pix_label", e.target.value)}
                  placeholder="Ex.: PIX CNPJ, PIX celular"
                />
              </label>
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Lembretes antes do vencimento (dias)
                <input
                  type="number"
                  min={0}
                  max={30}
                  className="cf-input mt-1 w-full"
                  value={form["financial.remind_before"] ?? String(workspace?.auto_remind_days_before ?? 2)}
                  onChange={(e) => setField("financial.remind_before", e.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Avisos após o vencimento (dias)
                <input
                  type="number"
                  min={0}
                  max={60}
                  className="cf-input mt-1 w-full"
                  value={form["financial.remind_after"] ?? String(workspace?.auto_remind_days_after ?? 3)}
                  onChange={(e) => setField("financial.remind_after", e.target.value)}
                />
              </label>
            </div>
          ) : null}

          {current.key === "billing" ? (
            <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
              Observação para a régua de cobrança
              <textarea
                className="cf-input mt-1 w-full min-h-[80px]"
                value={form["billing.note"] ?? ""}
                onChange={(e) => setField("billing.note", e.target.value)}
                placeholder="Ex.: enviar lembrete amigável 2 dias antes e aviso firme 3 dias após o vencimento."
              />
            </label>
          ) : null}

          {current.key === "clients" ? (
            <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
              Quantidade aproximada de clientes para importar
              <input
                type="number"
                min={0}
                className="cf-input mt-1 w-full"
                value={form["clients.estimate"] ?? ""}
                onChange={(e) => setField("clients.estimate", e.target.value)}
                placeholder="Ex.: 120"
              />
            </label>
          ) : null}

          {current.key === "mercadopago" ? (
            <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
              Ambiente do Mercado Pago
              <select
                className="cf-input mt-1 w-full"
                value={form["mercadopago.environment"] ?? "production"}
                onChange={(e) => setField("mercadopago.environment", e.target.value)}
              >
                <option value="production">Produção</option>
                <option value="sandbox">Testes (sandbox)</option>
              </select>
            </label>
          ) : null}

          {current.key === "whatsapp" ? (
            <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
              Número ou instância que será usada nos envios
              <input
                className="cf-input mt-1 w-full"
                value={form["whatsapp.instance"] ?? ""}
                onChange={(e) => setField("whatsapp.instance", e.target.value)}
                placeholder="Ex.: cobrancas-empresa"
              />
            </label>
          ) : null}

          {current.key === "portal" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Título do portal
                <input
                  className="cf-input mt-1 w-full"
                  value={form["portal.title"] ?? ""}
                  onChange={(e) => setField("portal.title", e.target.value)}
                  placeholder="Ex.: Portal do Cliente"
                />
              </label>
              <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                Mensagem de boas-vindas
                <input
                  className="cf-input mt-1 w-full"
                  value={form["portal.welcome"] ?? ""}
                  onChange={(e) => setField("portal.welcome", e.target.value)}
                  placeholder="Ex.: Acompanhe suas cobranças e envie comprovantes por aqui."
                />
              </label>
            </div>
          ) : null}

          {current.key === "first_charge" ? (
            <label className="block text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
              Valor da cobrança de teste (R$)
              <input
                type="number"
                min={1}
                step="0.01"
                className="cf-input mt-1 w-full"
                value={form["first_charge.amount"] ?? "10"}
                onChange={(e) => setField("first_charge.amount", e.target.value)}
              />
            </label>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(STEP_LINK[current.key] ?? "/");
              }}
              className="cf-btn-secondary px-3 py-1.5 text-xs"
            >
              Abrir tela relacionada
            </button>
            {done ? (
              <span className="text-[11px] font-semibold inline-flex items-center gap-1" style={{ color: "var(--good)" }}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Etapa concluída
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step <= 1 || saving}
            className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Anterior
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void saveStep(step, false)}
              disabled={saving}
              className="cf-btn-secondary px-3 py-2 text-xs disabled:opacity-50"
            >
              Salvar e continuar depois
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={() => void finish()}
                disabled={saving}
                className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Concluir configuração
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void saveStep(Math.min(8, step + 1), true)}
                disabled={saving}
                className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                Salvar e avançar
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};

export const OnboardingChecklistCard: React.FC = () => {
  const navigate = useNavigate();
  const [state, setState] = useState<OnboardingState | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await engagementApi.onboarding.get();
      setState(res);
      // Etapa 76 — no primeiro acesso, abre o assistente de configuração automaticamente
      // (uma única vez por navegador) enquanto a implantação não estiver concluída.
      if (!res.dismissed && res.progress_pct < 100 && typeof window !== "undefined") {
        try {
          const key = "cf_onboarding_autoshown_v1";
          if (!window.localStorage.getItem(key)) {
            window.localStorage.setItem(key, "1");
            setOpen(true);
          }
        } catch {
          // armazenamento indisponível: segue sem abrir automaticamente
        }
      }
    } catch {
      // silencioso
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !state) return null;
  if (state.dismissed) return null;

  const doneCount = state.checklist.filter((c) => c.done).length;

  return (
    <>
      <section className="cf-card p-5 space-y-4" aria-label="Checklist de implantação">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="cf-eyebrow">Primeiros passos</p>
            <h2 className="font-display text-lg font-bold tracking-tight mt-0.5">
              Checklist de implantação
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-2)" }}>
              {doneCount} de {state.checklist.length} itens concluídos · {state.progress_pct}% da configuração
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Rocket className="w-3.5 h-3.5" />
              {state.progress_pct >= 100 ? "Revisar configuração" : "Continuar configuração"}
            </button>
            {state.progress_pct < 100 ? (
              <button
                type="button"
                onClick={() => {
                  void engagementApi.onboarding.dismiss().then(setState).catch(() => undefined);
                }}
                className="cf-btn-secondary px-3 py-2 text-xs"
                title="Ocultar o checklist do painel inicial"
              >
                Ocultar
              </button>
            ) : null}
            {state.progress_pct >= 100 ? (
              <button
                type="button"
                onClick={() => {
                  void engagementApi.onboarding.dismiss().then(setState).catch(() => undefined);
                }}
                aria-label="Ocultar checklist"
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{ color: "var(--ink-3)" }}
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>

        <div
          className="h-2 rounded-full overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={state.progress_pct}
          style={{ backgroundColor: "var(--line)" }}
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${state.progress_pct}%`, backgroundColor: "var(--accent)" }}
          />
        </div>

        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {state.checklist.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => navigate(item.link)}
                className="w-full text-left flex items-start gap-2.5 p-3 rounded-xl border transition-colors hover:brightness-[0.98]"
                style={{
                  borderColor: item.done ? "var(--good)" : "var(--line)",
                  backgroundColor: item.done ? "var(--card-2)" : "var(--card)",
                }}
              >
                {item.done ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--good)" }} />
                ) : (
                  <Circle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--ink-3)" }} />
                )}
                <span className="min-w-0">
                  <span className="block text-xs font-semibold" style={{ color: "var(--ink)" }}>
                    {item.label}
                  </span>
                  <span className="block text-[11px] mt-0.5" style={{ color: "var(--ink-3)" }}>
                    {item.hint}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <OnboardingWizard
        open={open}
        onClose={() => setOpen(false)}
        state={state}
        onSaved={(next) => setState(next)}
      />
    </>
  );
};
