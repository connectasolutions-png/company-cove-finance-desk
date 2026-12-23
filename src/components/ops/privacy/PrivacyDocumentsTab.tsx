import React, { useEffect, useState } from "react";
import { FileText, Save, Send } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PrivacyDocument } from "@/services/advanced";
import { DEFAULT_LEGAL_DOCUMENTS, LEGAL_DOC_LABEL } from "@/lib/legal-content";

interface Props {
  documents: PrivacyDocument[];
  onReload: () => Promise<void>;
}

const DOC_KEYS = ["privacy_policy", "terms_of_use", "cookie_policy", "data_processing"] as const;

function emptyDoc(docKey: string): PrivacyDocument {
  const def = DEFAULT_LEGAL_DOCUMENTS[docKey];
  return {
    doc_key: docKey,
    title: def?.title ?? LEGAL_DOC_LABEL[docKey] ?? docKey,
    version: "1.0",
    content: def?.content ?? "",
    status: "draft",
    requires_legal_review: true,
  };
}

export const PrivacyDocumentsTab: React.FC<Props> = ({ documents, onReload }) => {
  const { notify } = useApp();
  const [docKey, setDocKey] = useState<string>("privacy_policy");
  const [draft, setDraft] = useState<PrivacyDocument>(emptyDoc("privacy_policy"));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const existing = documents.find((d) => d.doc_key === docKey);
    setDraft(existing ? { ...existing } : emptyDoc(docKey));
  }, [docKey, documents]);

  async function save() {
    if (draft.title.trim().length < 3 || draft.content.trim().length < 20) {
      notify("Informe título e conteúdo do documento.", "bad");
      return;
    }
    setBusy(true);
    try {
      await advancedApi.privacy.saveDocument({
        doc_key: draft.doc_key,
        title: draft.title,
        version: draft.version,
        content: draft.content,
        requires_legal_review: draft.requires_legal_review,
      });
      notify("Documento salvo como rascunho.", "good");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar documento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function togglePublish() {
    setBusy(true);
    try {
      const next = draft.status === "published" ? "draft" : "published";
      await advancedApi.privacy.publishDocument({
        doc_key: draft.doc_key,
        status: next,
        requires_legal_review: draft.requires_legal_review,
      });
      notify(next === "published" ? "Documento publicado na página pública." : "Documento despublicado.", "good");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao publicar documento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const published = draft.status === "published";

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {DOC_KEYS.map((k) => {
            const saved = documents.find((d) => d.doc_key === k);
            return (
              <button
                key={k}
                type="button"
                onClick={() => setDocKey(k)}
                className={docKey === k ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}
              >
                <FileText className="h-3.5 w-3.5" /> {LEGAL_DOC_LABEL[k] ?? k}
                {saved?.status === "published" ? " •" : ""}
              </button>
            );
          })}
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <input
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="Título do documento"
            className="cf-input px-3 py-2 text-xs sm:col-span-2"
          />
          <input
            value={draft.version}
            onChange={(e) => setDraft({ ...draft, version: e.target.value })}
            placeholder="Versão (ex.: 1.0)"
            className="cf-input px-3 py-2 text-xs"
          />
        </div>

        <textarea
          value={draft.content}
          onChange={(e) => setDraft({ ...draft, content: e.target.value })}
          rows={14}
          className="cf-input px-3 py-2 text-xs w-full font-mono-num"
          placeholder="Conteúdo do documento"
        />

        <label className="flex items-center gap-2 text-xs" style={{ color: "var(--ink-2)" }}>
          <input
            type="checkbox"
            checked={draft.requires_legal_review}
            onChange={(e) => setDraft({ ...draft, requires_legal_review: e.target.checked })}
          />
          Este documento ainda precisa de revisão por profissional jurídico antes de ser publicado.
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy} onClick={() => void save()} className="cf-btn-primary px-3 py-1.5 text-xs">
            <Save className="h-3.5 w-3.5" /> Salvar rascunho
          </button>
          <button type="button" disabled={busy} onClick={() => void togglePublish()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <Send className="h-3.5 w-3.5" /> {published ? "Despublicar" : "Publicar na página pública"}
          </button>
          <span className="text-[11px]" style={{ color: published ? "var(--good)" : "var(--ink-3)" }}>
            {published ? "Publicado" : "Rascunho"}
            {draft.requires_legal_review ? " • pendente de revisão jurídica" : ""}
          </span>
        </div>

        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          O texto abaixo é um modelo inicial de estrutura. Ele não constitui declaração de conformidade
          jurídica e deve ser revisado por profissional habilitado antes da publicação.
        </p>
      </div>
    </div>
  );
};
