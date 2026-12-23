import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminRequest } from "@/services/admin";
import type { SupportReply, SupportRequest } from "@/types";
import { formatDateTimeBR } from "@/utils/validators";

const STATUS_LABEL: Record<string, string> = {
  received: "Recebida",
  in_review: "Em análise",
  answered: "Respondida",
  completed: "Concluída",
};

const TYPE_LABEL: Record<string, string> = {
  duvida: "Dúvida",
  sugestao: "Sugestão",
  melhoria: "Melhoria",
  problema: "Problema",
  elogio: "Elogio",
};

export const AdminSupportPanel: React.FC = () => {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<SupportRequest | null>(null);
  const [replyText, setReplyText] = useState("");
  const [statusAfter, setStatusAfter] = useState("answered");
  const [feedback, setFeedback] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin", "support"],
    queryFn: () =>
      adminRequest<{ requests: SupportRequest[]; replies: SupportReply[] }>("support"),
    retry: false,
  });

  const replyMutation = useMutation({
    mutationFn: () =>
      adminRequest<{ saved: boolean; email_notified: boolean; email_error: string }>(
        "support-reply",
        {
          method: "POST",
          body: { request_id: selected?.id, message: replyText, status: statusAfter },
        },
      ),
    onSuccess: (res) => {
      setFeedback(
        res.email_notified
          ? "Resposta registrada e e-mail enviado ao solicitante."
          : `Resposta registrada. O e-mail não foi enviado: ${res.email_error || "serviço indisponível"}`,
      );
      setReplyText("");
      qc.invalidateQueries({ queryKey: ["admin", "support"] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  if (q.isPending) return <p role="status">Carregando solicitações...</p>;
  if (q.error) return <p role="alert" className="cf-card p-4">{(q.error as Error).message}</p>;

  const requests = q.data?.requests ?? [];
  const replies = q.data?.replies ?? [];

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="cf-card p-3 text-sm" role="status">
          {feedback}
        </div>
      )}
      {requests.length === 0 ? (
        <p className="cf-card p-6">Nenhuma solicitação recebida.</p>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {requests.map((r) => {
            const reqReplies = replies.filter((rep) => rep.request_id === r.id);
            return (
              <section key={r.id} className="cf-card p-5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{r.subject}</p>
                    <p className="text-xs text-muted-foreground font-mono-num">
                      {r.protocol} · {TYPE_LABEL[r.request_type] ?? r.request_type} ·{" "}
                      {formatDateTimeBR(r.created_at)}
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-muted">
                    {STATUS_LABEL[r.status] ?? r.status}
                  </span>
                </div>
                <p className="text-sm whitespace-pre-wrap">{r.description}</p>
                <p className="text-xs text-muted-foreground">
                  {r.requester_name} · {r.requester_email}
                </p>
                {r.attachment_url && (
                  <a
                    href={r.attachment_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs underline"
                  >
                    Abrir anexo
                  </a>
                )}
                {!r.email_notified && r.email_error && (
                  <p className="text-xs" style={{ color: "var(--warn)" }}>
                    Notificação por e-mail falhou: {r.email_error}
                  </p>
                )}
                {reqReplies.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
                    {reqReplies.map((rep) => (
                      <div key={rep.id} className="rounded p-2 text-xs bg-muted">
                        <p className="font-semibold">
                          {rep.author_name} · {formatDateTimeBR(rep.created_at)}
                        </p>
                        <p className="whitespace-pre-wrap mt-1">{rep.message}</p>
                      </div>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelected(r);
                    setStatusAfter(r.status === "received" ? "in_review" : "answered");
                    setReplyText("");
                  }}
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                >
                  Responder / alterar status
                </button>
              </section>
            );
          })}
        </div>
      )}

      {selected && (
        <section className="cf-card p-5 space-y-3">
          <h2 className="font-bold text-lg">Responder {selected.protocol}</h2>
          <textarea
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            className="cf-input w-full px-3 py-2 min-h-[110px]"
            placeholder="Digite a resposta ao solicitante..."
            maxLength={4000}
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusAfter}
              onChange={(e) => setStatusAfter(e.target.value)}
              className="cf-input px-3 py-2 text-sm"
            >
              <option value="in_review">Em análise</option>
              <option value="answered">Respondida</option>
              <option value="completed">Concluída</option>
            </select>
            <button
              type="button"
              disabled={replyMutation.isPending || replyText.trim().length < 2}
              onClick={() => replyMutation.mutate()}
              className="cf-btn-primary px-4 py-2 text-sm"
            >
              {replyMutation.isPending ? "Enviando..." : "Registrar resposta"}
            </button>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="cf-btn-secondary px-4 py-2 text-sm"
            >
              Fechar
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
