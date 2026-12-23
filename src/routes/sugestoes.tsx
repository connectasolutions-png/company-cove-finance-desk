import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, LifeBuoy, Paperclip, Send } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { collectionApi } from "@/services/collection";
import type { SupportReply, SupportRequest } from "@/types";
import { formatDateTimeBR } from "@/utils/validators";

const TYPES: Array<{ value: SupportRequest["request_type"]; label: string }> = [
  { value: "duvida", label: "Dúvida" },
  { value: "sugestao", label: "Sugestão" },
  { value: "melhoria", label: "Melhoria" },
  { value: "problema", label: "Problema" },
  { value: "elogio", label: "Elogio" },
];

const STATUS_LABEL: Record<string, string> = {
  received: "Recebida",
  in_review: "Em análise",
  answered: "Respondida",
  completed: "Concluída",
};

const STATUS_COLOR: Record<string, string> = {
  received: "var(--accent)",
  in_review: "var(--warn)",
  answered: "var(--good)",
  completed: "var(--ink-3)",
};

function SupportPage() {
  const { notify, user, workspace } = useApp();
  const [requests, setRequests] = useState<SupportRequest[]>([]);
  const [replies, setReplies] = useState<SupportReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestType, setRequestType] = useState<SupportRequest["request_type"]>("duvida");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [requesterName, setRequesterName] = useState(user?.display_name ?? "");
  const [requesterEmail, setRequesterEmail] = useState(user?.email ?? "");
  const [attachment, setAttachment] = useState<{ path: string; public_url: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastProtocol, setLastProtocol] = useState<string | null>(null);
  const [lastEmailWarning, setLastEmailWarning] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await collectionApi.listSupport();
      setRequests(res.requests);
      setReplies(res.replies);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar solicitações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await collectionApi.uploadAttachment(file);
      setAttachment({ path: res.path, public_url: res.public_url, name: file.name });
      notify("Anexo enviado.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao enviar anexo.", "bad");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (subject.trim().length < 3 || description.trim().length < 10) {
      notify("Informe um assunto e descreva sua solicitação com pelo menos 10 caracteres.", "warn");
      return;
    }
    setSending(true);
    setLastProtocol(null);
    setLastEmailWarning(null);
    try {
      const res = await collectionApi.createSupport({
        request_type: requestType,
        subject: subject.trim(),
        description: description.trim(),
        requester_name: requesterName.trim(),
        requester_email: requesterEmail.trim(),
        attachment_path: attachment?.path ?? "",
        attachment_url: attachment?.public_url ?? "",
      });
      setLastProtocol(res.protocol);
      if (!res.email_notified) {
        setLastEmailWarning(
          res.email_error ||
            "A solicitação foi registrada no banco, mas a notificação por e-mail falhou.",
        );
      }
      setSubject("");
      setDescription("");
      setAttachment(null);
      notify(`Solicitação registrada com protocolo ${res.protocol}.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao enviar solicitação.", "bad");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="cf-card p-5">
        <p className="cf-eyebrow">Fale com a equipe</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">
          Sugestões e Atendimento
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--ink-2)" }}>
          Envie dúvidas, sugestões, melhorias, problemas ou elogios. Cada solicitação gera um protocolo
          e é encaminhada para suporteconnectasolutions@gmail.com.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 cf-card p-5 space-y-4">
          <h2 className="font-display font-bold text-lg flex items-center gap-2">
            <LifeBuoy className="w-5 h-5" style={{ color: "var(--accent)" }} />
            Nova solicitação
          </h2>

          {lastProtocol && (
            <div className="rounded-lg p-3 text-sm space-y-1" style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}>
              <p className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                Solicitação registrada! Protocolo {lastProtocol}
              </p>
              {lastEmailWarning && (
                <p className="text-xs" style={{ color: "var(--warn)" }}>
                  Atenção: {lastEmailWarning}
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block text-sm space-y-1">
              <span>Tipo de solicitação</span>
              <select
                value={requestType}
                onChange={(e) => setRequestType(e.target.value as SupportRequest["request_type"])}
                className="cf-input w-full px-3 py-2"
              >
                {TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm space-y-1">
              <span>Assunto</span>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} className="cf-input w-full px-3 py-2" maxLength={140} />
            </label>
            <label className="block text-sm space-y-1">
              <span>Descrição</span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="cf-input w-full px-3 py-2 min-h-[120px]"
                maxLength={4000}
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-sm space-y-1">
                <span>Nome</span>
                <input value={requesterName} onChange={(e) => setRequesterName(e.target.value)} className="cf-input w-full px-3 py-2" maxLength={120} />
              </label>
              <label className="block text-sm space-y-1">
                <span>E-mail para retorno</span>
                <input value={requesterEmail} onChange={(e) => setRequesterEmail(e.target.value)} className="cf-input w-full px-3 py-2" maxLength={160} />
              </label>
            </div>
            <div className="text-sm space-y-1">
              <span>Empresa vinculada</span>
              <p className="cf-input w-full px-3 py-2 text-sm" style={{ color: "var(--ink-2)" }}>
                {workspace?.name ?? "—"}
              </p>
            </div>
            <label className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Paperclip className="w-3.5 h-3.5" />
              {uploading ? "Enviando anexo..." : attachment ? `Anexo: ${attachment.name}` : "Anexar arquivo (opcional)"}
              <input
                type="file"
                className="hidden"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => void handleUpload(e)}
              />
            </label>
            <button
              type="submit"
              disabled={sending}
              className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              {sending ? "Enviando..." : "Enviar solicitação"}
            </button>
          </form>
        </section>

        <section className="lg:col-span-6 cf-card p-5 space-y-3">
          <h2 className="font-display font-bold text-lg">Histórico de solicitações</h2>
          {loading ? (
            <div className="h-40 animate-pulse rounded-lg" style={{ backgroundColor: "var(--card-3)" }} />
          ) : requests.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--ink-3)" }}>
              Você ainda não enviou solicitações.
            </p>
          ) : (
            <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
              {requests.map((r) => {
                const reqReplies = replies.filter((rep) => rep.request_id === r.id);
                return (
                  <article key={r.id} className="rounded-lg p-3 space-y-2" style={{ backgroundColor: "var(--card-3)" }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{r.subject}</p>
                        <p className="text-[11px] font-mono-num" style={{ color: "var(--ink-3)" }}>
                          {r.protocol} · {TYPES.find((t) => t.value === r.request_type)?.label} ·{" "}
                          {formatDateTimeBR(r.created_at)}
                        </p>
                      </div>
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                        style={{ color: STATUS_COLOR[r.status], backgroundColor: "var(--card)" }}
                      >
                        {STATUS_LABEL[r.status]}
                      </span>
                    </div>
                    <p className="text-xs whitespace-pre-wrap" style={{ color: "var(--ink-2)" }}>
                      {r.description}
                    </p>
                    {!r.email_notified && r.email_error && (
                      <p className="text-[11px]" style={{ color: "var(--warn)" }}>
                        Notificação por e-mail não enviada: {r.email_error}
                      </p>
                    )}
                    {reqReplies.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
                        {reqReplies.map((rep) => (
                          <div key={rep.id} className="rounded p-2" style={{ backgroundColor: "var(--card)" }}>
                            <p className="text-[11px] font-semibold" style={{ color: "var(--accent)" }}>
                              {rep.author_name} · {formatDateTimeBR(rep.created_at)}
                            </p>
                            <p className="text-xs whitespace-pre-wrap mt-1">{rep.message}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/sugestoes")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sugestões e Atendimento | Connect Finance" },
      { name: "description", content: "Envie dúvidas, sugestões, melhorias, problemas ou elogios." },
    ],
  }),
  component: SupportPage,
});
