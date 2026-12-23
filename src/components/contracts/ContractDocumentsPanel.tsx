import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSignature, History, RefreshCw, Save } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { collectionApi } from "@/services/collection";
import { advancedApi, type ContractSignature, type ContractVersion } from "@/services/advanced";
import { EmptyState } from "@/components/advanced/PageHeader";
import { downloadPdf } from "@/utils/exportFiles";
import type { Contract } from "@/types";

const SIGNATURE_STATUS_LABEL: Record<string, string> = {
  not_configured: "Provedor não configurado",
  not_requested: "Não solicitada",
  requested: "Enviada para assinatura",
  viewed: "Visualizada",
  signed: "Assinada",
  refused: "Recusada",
  cancelled: "Cancelada",
  error: "Falha na integração",
};

export const ContractDocumentsPanel: React.FC = () => {
  const { notify } = useApp();
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [contractId, setContractId] = useState("");
  const [rendered, setRendered] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [versions, setVersions] = useState<ContractVersion[]>([]);
  const [signatures, setSignatures] = useState<ContractSignature[]>([]);
  const [signatureNote, setSignatureNote] = useState("");
  const [signatureStatus, setSignatureStatus] = useState("requested");
  const [externalId, setExternalId] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [busy, setBusy] = useState(false);

  const loadContracts = useCallback(async () => {
    setLoading(true);
    try {
      setContracts(await collectionApi.listContracts());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar contratos.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadContracts();
  }, [loadContracts]);

  const loadContractData = useCallback(
    async (id: string) => {
      if (!id) {
        setRendered("");
        setVersions([]);
        setSignatures([]);
        return;
      }
      try {
        const [doc, vers, sig] = await Promise.all([
          advancedApi.contracts.document(id),
          advancedApi.contracts.versions(id),
          advancedApi.contracts.signatures(id),
        ]);
        setRendered(doc.rendered);
        setTemplateName(doc.template_name);
        setVersions(vers);
        setSignatures(sig.signatures);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Erro ao carregar documento do contrato.", "bad");
      }
    },
    [notify],
  );

  useEffect(() => {
    void loadContractData(contractId);
  }, [contractId, loadContractData]);

  function exportPdf() {
    if (!rendered) return notify("Selecione um contrato para gerar o PDF.", "warn");
    const contract = contracts.find((c) => c.id === contractId);
    const lines = rendered.split("\n").filter((l) => l.trim().length > 0);
    const rows = lines.map((line, idx) => ({ linha: idx + 1, conteudo: line.slice(0, 120) }));
    downloadPdf(
      `contrato-${(contract?.name ?? "documento").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.pdf`,
      contract?.name ?? "Contrato",
      `Modelo: ${templateName}`,
      rows,
    );
  }

  async function snapshotVersion() {
    if (!contractId) return notify("Selecione um contrato.", "warn");
    setBusy(true);
    try {
      await advancedApi.contracts.snapshotVersion(contractId, changeNote.trim());
      setChangeNote("");
      notify("Versão do contrato registrada.", "good");
      await loadContractData(contractId);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar versão.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function registerSignature() {
    if (!contractId) return notify("Selecione um contrato.", "warn");
    setBusy(true);
    try {
      await advancedApi.contracts.registerSignature({
        contract_id: contractId,
        action: "register",
        status: signatureStatus,
        provider: "manual_evidence",
        external_id: externalId.trim(),
        note: signatureNote.trim(),
      });
      setSignatureNote("");
      setExternalId("");
      notify("Evidência de assinatura registrada.", "good");
      await loadContractData(contractId);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar evidência.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-end gap-3">
        <label className="block text-xs space-y-1 flex-1 min-w-[240px]">
          <span>Contrato</span>
          <select value={contractId} onChange={(e) => setContractId(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
            <option value="">Selecione um contrato</option>
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.cf_clients?.name ?? "Cliente"}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void loadContractData(contractId)} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1">
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
        <button type="button" onClick={exportPdf} className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5">
          <Download className="h-3.5 w-3.5" /> Gerar PDF
        </button>
      </div>

      {!contractId ? (
        <EmptyState title="Selecione um contrato" hint="Escolha um contrato para visualizar o documento, versões e assinaturas." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <section className="cf-card p-4 space-y-2">
            <p className="text-sm font-semibold">Documento gerado ({templateName})</p>
            <pre className="text-xs whitespace-pre-wrap font-sans leading-relaxed max-h-[420px] overflow-y-auto rounded-lg p-3" style={{ backgroundColor: "var(--card-3)" }}>
              {rendered || "Sem conteúdo gerado."}
            </pre>
          </section>

          <div className="space-y-4">
            <section className="cf-card p-4 space-y-3">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <History className="h-4 w-4" /> Histórico de versões
              </p>
              <div className="flex gap-2">
                <input
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Nota da versão (opcional)"
                  className="cf-input flex-1 px-3 py-2 text-xs"
                  maxLength={400}
                />
                <button type="button" onClick={() => void snapshotVersion()} disabled={busy} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1">
                  <Save className="h-3.5 w-3.5" /> Versionar
                </button>
              </div>
              {versions.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Nenhuma versão registrada ainda.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {versions.map((v) => (
                    <li key={v.id} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                      <p className="font-semibold">Versão {v.version}</p>
                      <p style={{ color: "var(--ink-3)" }}>{v.change_note || "Sem nota"}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="cf-card p-4 space-y-3">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <FileSignature className="h-4 w-4" /> Assinatura eletrônica
              </p>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Nenhum provedor de assinatura está contratado neste projeto. O envio externo permanece desabilitado;
                registre evidências manualmente (status, identificador externo e observações).
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs space-y-1">
                  <span>Status</span>
                  <select value={signatureStatus} onChange={(e) => setSignatureStatus(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
                    {Object.entries(SIGNATURE_STATUS_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span>Identificador externo</span>
                  <input value={externalId} onChange={(e) => setExternalId(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" maxLength={160} />
                </label>
              </div>
              <label className="block text-xs space-y-1">
                <span>Observação / evidência</span>
                <textarea value={signatureNote} onChange={(e) => setSignatureNote(e.target.value)} className="cf-input w-full px-3 py-2 text-sm min-h-[70px]" maxLength={500} />
              </label>
              <button type="button" onClick={() => void registerSignature()} disabled={busy} className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5">
                <FileSignature className="h-3.5 w-3.5" /> Registrar evidência
              </button>
              {signatures.length > 0 ? (
                <ul className="space-y-1.5 text-xs">
                  {signatures.map((s) => (
                    <li key={s.id} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                      <p className="font-semibold">{SIGNATURE_STATUS_LABEL[s.status] ?? s.status}</p>
                      <p style={{ color: "var(--ink-3)" }}>
                        {s.provider} {s.external_id ? `· ${s.external_id}` : ""} {s.note ? `— ${s.note}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
