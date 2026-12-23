import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Globe, MessageCircle, Plus, Trash2 } from "lucide-react";
import { centralApi, type ValidationPayload } from "@/services/admin";

const STATUS_LABEL: Record<string, string> = {
  approved: "Aprovado",
  reproved: "Reprovado",
  partial: "Parcial",
  external_pending: "Pendente externo",
  not_tested: "Não testado",
};

function statusColor(status: string): string {
  if (status === "approved") return "var(--good)";
  if (status === "reproved") return "var(--bad)";
  if (status === "partial" || status === "external_pending") return "var(--warn)";
  return "var(--ink-3)";
}

export function AdminValidationTests({ data }: { data: ValidationPayload | undefined }) {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [wsId, setWsId] = useState("");
  const [phone, setPhone] = useState("");
  const [label, setLabel] = useState("");
  const [consent, setConsent] = useState(false);

  const onDone = (payload: ValidationPayload, msg: string) => {
    qc.setQueryData(["admin", "central-validation"], payload);
    setMessage(msg);
  };
  const onErr = (e: Error) => setMessage(e.message);

  const domainCheck = useMutation({
    mutationFn: () => centralApi.checkValidationDomain(domain),
    onSuccess: (p) => onDone(p, "Verificação de domínio registrada (nenhum DNS ou certificado foi alterado)."),
    onError: onErr,
  });
  const saveRecipient = useMutation({
    mutationFn: (body: { workspace_id: string; phone: string; label?: string; consent_confirmed?: boolean; remove?: boolean }) =>
      centralApi.saveTestRecipient(body),
    onSuccess: (p) => onDone(p, "Lista de destinatários de teste atualizada."),
    onError: onErr,
  });
  const sendTest = useMutation({
    mutationFn: (body: { workspace_id: string; phone: string }) => centralApi.sendControlledTest(body),
    onSuccess: (p) => onDone(p, "Envio controlado executado e registrado."),
    onError: onErr,
  });

  const recipients = data?.recipients ?? [];
  const tests = data?.tests ?? [];

  return (
    <div className="space-y-4">
      {message ? (
        <p role="status" className="cf-card p-3 text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}

      <section className="cf-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4" style={{ color: "var(--accent)" }} />
          <p className="text-sm font-semibold">White label · resolução por Host</p>
        </div>
        <p className="text-xs text-muted-foreground">
          Consulta somente leitura: verifica se o domínio está cadastrado, com propriedade verificada e SSL
          emitido. Nenhum registro DNS é alterado e nenhum certificado é publicado.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            className="cf-input text-xs flex-1 min-w-[220px]"
            placeholder="exemplo: financeiro.suaempresa.com.br"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            maxLength={253}
          />
          <button
            type="button"
            className="cf-btn-primary px-3 py-1.5 text-xs"
            disabled={domainCheck.isPending || domain.trim().length < 4}
            onClick={() => domainCheck.mutate()}
          >
            Verificar domínio
          </button>
        </div>
      </section>

      <section className="cf-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4" style={{ color: "var(--accent)" }} />
          <p className="text-sm font-semibold">Evolution API · destinatários de teste autorizados</p>
        </div>
        <p className="text-xs text-muted-foreground">
          Somente números cadastrados aqui, com consentimento confirmado, podem receber o envio controlado.
          Nunca envie mensagens a clientes reais.
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input
            className="cf-input text-xs"
            placeholder="ID da empresa (workspace)"
            value={wsId}
            onChange={(e) => setWsId(e.target.value)}
          />
          <input
            className="cf-input text-xs"
            placeholder="Telefone com DDD (ex.: 11999990000)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <input
            className="cf-input text-xs"
            placeholder="Identificação (ex.: número do titular)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={120}
          />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            Consentimento confirmado
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            disabled={saveRecipient.isPending || !wsId.trim() || phone.replace(/\D/g, "").length < 10}
            onClick={() =>
              saveRecipient.mutate({
                workspace_id: wsId.trim(),
                phone: phone.replace(/\D/g, ""),
                label,
                consent_confirmed: consent,
              })
            }
          >
            <Plus className="h-3.5 w-3.5" /> Autorizar número
          </button>
          <button
            type="button"
            className="cf-btn-secondary px-3 py-1.5 text-xs"
            disabled={sendTest.isPending || !wsId.trim() || phone.replace(/\D/g, "").length < 10}
            onClick={() => sendTest.mutate({ workspace_id: wsId.trim(), phone: phone.replace(/\D/g, "") })}
          >
            Enviar teste controlado
          </button>
        </div>
        {recipients.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum destinatário de teste autorizado.</p>
        ) : (
          <ul className="space-y-1">
            {recipients.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 py-1.5 border-t text-xs"
                style={{ borderColor: "var(--border)" }}
              >
                <span className="min-w-0 truncate">
                  <strong>{r.label || "Número de teste"}</strong> · {r.phone} · empresa {r.workspace_id.slice(0, 8)}… ·{" "}
                  {r.consent_confirmed ? "consentimento confirmado" : "sem consentimento"}
                </span>
                <button
                  type="button"
                  className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                  disabled={saveRecipient.isPending}
                  onClick={() =>
                    saveRecipient.mutate({ workspace_id: r.workspace_id, phone: r.phone, remove: true })
                  }
                >
                  <Trash2 className="h-3 w-3" /> Remover
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Histórico de testes controlados</p>
        {tests.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum teste controlado registrado ainda.</p>
        ) : (
          <ul className="space-y-1">
            {tests.slice(0, 15).map((t) => (
              <li key={t.id} className="py-1.5 border-t text-xs" style={{ borderColor: "var(--border)" }}>
                <span className="font-semibold" style={{ color: statusColor(t.status) }}>
                  {STATUS_LABEL[t.status] ?? t.status}
                </span>{" "}
                · {t.area} · {t.test_key} · {new Date(t.executed_at).toLocaleString("pt-BR")}
                {t.detail ? <span className="block text-muted-foreground">{t.detail}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
