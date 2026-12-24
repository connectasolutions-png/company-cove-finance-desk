import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  HardDrive,
  KeyRound,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { centralApi, type BackupCheckRow, type BackupReadinessPayload } from "@/services/admin";
import { fmtHealthDateTime } from "@/components/ops/HealthStatusBadge";

const OVERALL_META: Record<string, { label: string; color: string }> = {
  ready: { label: "Pronto para recuperação", color: "var(--ok, #16a34a)" },
  attention: { label: "Atenção — pendências de comprovação", color: "var(--warn, #d97706)" },
  blocked: { label: "Bloqueado — falha ou divergência", color: "var(--bad, #dc2626)" },
  unverified: { label: "Não verificado", color: "var(--ink-3)" },
};

const EFFECTIVE_LABEL: Record<string, string> = {
  ok: "Comprovado",
  failed: "Falhou",
  pending: "Pendente",
  not_confirmed: "Não confirmado",
  stale: "Evidência vencida",
};

const EFFECTIVE_COLOR: Record<string, string> = {
  ok: "var(--ok, #16a34a)",
  failed: "var(--bad, #dc2626)",
  pending: "var(--warn, #d97706)",
  not_confirmed: "var(--ink-3)",
  stale: "var(--warn, #d97706)",
};

const CHECK_STATUS_OPTIONS = [
  ["ok", "OK (exige evidência)"],
  ["pending", "Pendente"],
  ["not_confirmed", "Não confirmado"],
  ["failed", "Falhou"],
] as const;

function CheckRow({ c }: { c: BackupCheckRow }) {
  const color = EFFECTIVE_COLOR[c.effective_status] ?? "var(--ink-3)";
  return (
    <div className="rounded-lg border p-3 space-y-1" style={{ borderColor: "var(--line)" }}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold">
          {c.label}
          {c.required ? <span style={{ color: "var(--bad)" }}> *</span> : null}
        </p>
        <span className="text-[10px] font-semibold uppercase tracking-wide shrink-0" style={{ color }}>
          {EFFECTIVE_LABEL[c.effective_status] ?? c.effective_status}
        </span>
      </div>
      <p className="text-[11px]" style={{ color: "var(--ink-2)" }}>
        {c.checked_at
          ? `Conferido em ${fmtHealthDateTime(c.checked_at)}${c.age_days !== null ? ` (${c.age_days} dia(s))` : ""}`
          : "Nenhuma conferência registrada."}
        {c.responsible ? ` · Responsável: ${c.responsible}` : ""}
        {c.frequency ? ` · Frequência: ${c.frequency}` : ""}
        {c.retention_days !== null ? ` · Retenção: ${c.retention_days} dia(s)` : ""}
      </p>
      {c.notes ? (
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          {c.notes}
        </p>
      ) : null}
    </div>
  );
}

function CheckForm({
  onSave,
  pending,
}: {
  onSave: (body: Parameters<typeof centralApi.saveBackupCheck>[0]) => void;
  pending: boolean;
}) {
  const [kind, setKind] = useState("database");
  const [status, setStatus] = useState("pending");
  const [responsible, setResponsible] = useState("");
  const [frequency, setFrequency] = useState("");
  const [retention, setRetention] = useState("");
  const [source, setSource] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [notes, setNotes] = useState("");

  return (
    <form
      className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          check_kind: kind,
          status,
          responsible,
          frequency,
          retention_days: retention ? Number(retention) : null,
          backup_source: source,
          notes,
          evidence: evidenceRef.trim() ? { reference: evidenceRef.trim(), recorded_via: "painel administrativo" } : {},
        });
      }}
    >
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Tipo de conferência</span>
        <select className="cf-input w-full" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="database">Banco de dados</option>
          <option value="pitr">PITR</option>
          <option value="storage">Backup do Storage</option>
          <option value="storage_objects">Cópia dos objetos do Storage</option>
          <option value="secrets">Segredos / chave de criptografia</option>
          <option value="retention">Retenção</option>
          <option value="frequency">Frequência</option>
          <option value="responsible">Responsável</option>
          <option value="rpo_rto">RPO e RTO</option>
        </select>
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Situação</span>
        <select className="cf-input w-full" value={status} onChange={(e) => setStatus(e.target.value)}>
          {CHECK_STATUS_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Responsável</span>
        <input className="cf-input w-full" value={responsible} onChange={(e) => setResponsible(e.target.value)} placeholder="Nome ou função" />
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Frequência</span>
        <input className="cf-input w-full" value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="Ex.: diária, semanal" />
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Retenção (dias)</span>
        <input className="cf-input w-full" type="number" min={0} value={retention} onChange={(e) => setRetention(e.target.value)} placeholder="Ex.: 30" />
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Origem do backup</span>
        <input className="cf-input w-full" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Ex.: Supabase — backup diário" />
      </label>
      <label className="space-y-1 sm:col-span-2">
        <span style={{ color: "var(--ink-3)" }}>Evidência (obrigatória para OK)</span>
        <input className="cf-input w-full" value={evidenceRef} onChange={(e) => setEvidenceRef(e.target.value)} placeholder="Ex.: backup 2026-12-24 03:00 UTC conferido no painel" />
      </label>
      <label className="space-y-1 sm:col-span-2 lg:col-span-4">
        <span style={{ color: "var(--ink-3)" }}>Observações (nunca inclua chaves ou tokens)</span>
        <input className="cf-input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="sm:col-span-2 lg:col-span-4">
        <button type="submit" className="cf-btn-primary px-3 py-1.5 text-xs" disabled={pending}>
          <ShieldCheck className="h-3.5 w-3.5" /> {pending ? "Registrando..." : "Registrar conferência"}
        </button>
      </div>
    </form>
  );
}

function RestoreTestForm({
  onSave,
  pending,
}: {
  onSave: (body: Parameters<typeof centralApi.saveRestoreTest>[0]) => void;
  pending: boolean;
}) {
  const [status, setStatus] = useState("pending");
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [rto, setRto] = useState("");
  const [rpo, setRpo] = useState("");
  const [integrity, setIntegrity] = useState("");
  const [problems, setProblems] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");

  return (
    <form
      className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          environment: "separate",
          status,
          backup_source: source,
          destination_environment: destination,
          rto_minutes: rto ? Number(rto) : null,
          rpo_minutes: rpo ? Number(rpo) : null,
          integrity_result: integrity,
          problems,
          evidence: evidenceRef.trim() ? { reference: evidenceRef.trim(), recorded_via: "painel administrativo" } : {},
        });
      }}
    >
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Resultado</span>
        <select className="cf-input w-full" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Pendente / em andamento</option>
          <option value="passed">Aprovado (exige evidência)</option>
          <option value="failed">Falhou</option>
        </select>
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Origem do backup</span>
        <input className="cf-input w-full" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Ex.: backup diário 2026-12-23" />
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Ambiente de destino (separado)</span>
        <input className="cf-input w-full" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Ex.: projeto de homologação" />
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>Integridade</span>
        <input className="cf-input w-full" value={integrity} onChange={(e) => setIntegrity(e.target.value)} placeholder="Ex.: contagens conferidas" />
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>RTO (min)</span>
        <input className="cf-input w-full" type="number" min={0} value={rto} onChange={(e) => setRto(e.target.value)} />
      </label>
      <label className="space-y-1">
        <span style={{ color: "var(--ink-3)" }}>RPO (min)</span>
        <input className="cf-input w-full" type="number" min={0} value={rpo} onChange={(e) => setRpo(e.target.value)} />
      </label>
      <label className="space-y-1 sm:col-span-2">
        <span style={{ color: "var(--ink-3)" }}>Evidência (obrigatória para aprovado)</span>
        <input className="cf-input w-full" value={evidenceRef} onChange={(e) => setEvidenceRef(e.target.value)} placeholder="Ex.: restauração concluída em 18 min, contagens conferidas" />
      </label>
      <label className="space-y-1 sm:col-span-2 lg:col-span-4">
        <span style={{ color: "var(--ink-3)" }}>Problemas encontrados</span>
        <input className="cf-input w-full" value={problems} onChange={(e) => setProblems(e.target.value)} />
      </label>
      <div className="sm:col-span-2 lg:col-span-4">
        <button type="submit" className="cf-btn-primary px-3 py-1.5 text-xs" disabled={pending}>
          <RotateCcw className="h-3.5 w-3.5" /> {pending ? "Registrando..." : "Registrar teste em ambiente separado"}
        </button>
      </div>
    </form>
  );
}

export function AdminBackupPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "central-backup"],
    queryFn: () => centralApi.backup(),
    retry: false,
  });

  const apply = (data: BackupReadinessPayload, msg: string) => {
    qc.setQueryData(["admin", "central-backup"], data);
    setMessage(msg);
  };
  const onError = (e: Error) => setMessage(e.message);

  const saveCheck = useMutation({
    mutationFn: (body: Parameters<typeof centralApi.saveBackupCheck>[0]) => centralApi.saveBackupCheck(body),
    onSuccess: (d) => apply(d, "Conferência de backup registrada."),
    onError,
  });
  const saveRestore = useMutation({
    mutationFn: (body: Parameters<typeof centralApi.saveRestoreTest>[0]) => centralApi.saveRestoreTest(body),
    onSuccess: (d) => apply(d, "Teste de restauração registrado em ambiente separado."),
    onError,
  });
  const verifySecret = useMutation({
    mutationFn: (body: Parameters<typeof centralApi.verifyBackupSecret>[0]) => centralApi.verifyBackupSecret(body),
    onSuccess: (d) => apply(d, "Verificação do segredo atualizada (nenhum valor foi exibido ou gravado)."),
    onError,
  });
  const runIntegrity = useMutation({
    mutationFn: () => centralApi.runBackupIntegrity(),
    onSuccess: (d) => apply(d, "Verificação de integridade e referências do Storage executada."),
    onError,
  });
  const runInventory = useMutation({
    mutationFn: () => centralApi.runBackupInventory(),
    onSuccess: () => {
      setMessage("Inventário do Storage e do banco gerado (somente leitura).");
      void q.refetch();
    },
    onError,
  });

  const data = q.data;
  const meta = OVERALL_META[data?.overall ?? "unverified"] ?? OVERALL_META["unverified"]!;
  const restore = data?.restore_test ?? null;
  const storage = data?.storage ?? {};
  const buckets = Array.isArray(storage["buckets"]) ? (storage["buckets"] as Array<Record<string, unknown>>) : [];

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Database className="h-5 w-5" style={{ color: meta.color }} />
          <div>
            <p className="text-sm font-semibold" style={{ color: meta.color }}>
              Backup e recuperação: {meta.label}
            </p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {data
                ? `Leitura em ${fmtHealthDateTime(data.generated_at)} · conferência só conta como comprovada com evidência recente. Nenhuma restauração é executada por este painel.`
                : "Carregando prontidão de backup..."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void q.refetch()} className="cf-btn-secondary px-3 py-1.5 text-xs" disabled={q.isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Atualizar
          </button>
          <button type="button" onClick={() => runIntegrity.mutate()} className="cf-btn-secondary px-3 py-1.5 text-xs" disabled={runIntegrity.isPending}>
            <ShieldCheck className="h-3.5 w-3.5" /> Verificar integridade
          </button>
          <button type="button" onClick={() => runInventory.mutate()} className="cf-btn-secondary px-3 py-1.5 text-xs" disabled={runInventory.isPending}>
            <Play className="h-3.5 w-3.5" /> Inventariar Storage
          </button>
        </div>
      </div>

      {message ? (
        <p role="status" className="cf-card p-3 text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}
      {q.isError ? (
        <p role="alert" className="cf-card p-3 text-xs" style={{ color: "var(--bad)" }}>
          {(q.error as Error).message}
        </p>
      ) : null}

      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="cf-card p-3">
              <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>Conferências comprovadas</p>
              <p className="text-lg font-semibold">{data.summary.ok}/{data.summary.total}</p>
            </div>
            <div className="cf-card p-3">
              <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>Pendentes / falhas</p>
              <p className="text-lg font-semibold">{data.summary.pending} / {data.summary.failed}</p>
            </div>
            <div className="cf-card p-3">
              <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>Teste de restauração</p>
              <p className="text-lg font-semibold">{restore?.["valid"] === true ? "Válido" : "Pendente"}</p>
            </div>
            <div className="cf-card p-3">
              <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>Segredos verificados</p>
              <p className="text-lg font-semibold">{data.secrets.verified}/{data.secrets.total}</p>
            </div>
          </div>

          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Conferências de backup (banco, Storage, segredos, retenção, frequência e responsável)</p>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {data.checks.map((c) => (
                <CheckRow key={c.kind} c={c} />
              ))}
            </div>
            <CheckForm onSave={(b) => saveCheck.mutate(b)} pending={saveCheck.isPending} />
          </section>

          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Teste de restauração em ambiente separado</p>
            </div>
            <p className="text-[11px]" style={{ color: "var(--ink-2)" }}>
              Nunca restaurar sobre o banco de produção. Registre data, origem do backup, ambiente de destino, integridade, tempo de recuperação, problemas e resultado.
            </p>
            {restore && restore["id"] ? (
              <div className="rounded-lg border p-3 text-[11px] space-y-1" style={{ borderColor: "var(--line)" }}>
                <p className="font-semibold">
                  Último teste: {String(restore["status"] ?? "")} · ambiente {String(restore["environment"] ?? "")} · {fmtHealthDateTime(restore["executed_at"])}
                </p>
                <p style={{ color: "var(--ink-2)" }}>
                  Origem: {String(restore["backup_source"] || "não informada")} · Integridade: {String(restore["integrity_result"] || "não informada")} · RTO: {String(restore["rto_minutes"] ?? "—")} min · RPO: {String(restore["rpo_minutes"] ?? "—")} min
                </p>
                {restore["problems"] ? <p style={{ color: "var(--warn)" }}>Problemas: {String(restore["problems"])}</p> : null}
              </div>
            ) : (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>Nenhum teste de restauração registrado.</p>
            )}
            <RestoreTestForm onSave={(b) => saveRestore.mutate(b)} pending={saveRestore.isPending} />
          </section>

          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Segredos e recuperação (somente metadados — nenhum valor é exibido)</p>
            </div>
            <div className="space-y-2">
              {data.secrets.items.map((s) => (
                <div key={s.secret_name} className="rounded-lg border p-3 text-[11px] space-y-1" style={{ borderColor: "var(--line)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{s.secret_name}</p>
                    <div className="flex items-center gap-2">
                      <span style={{ color: s.status === "verified" ? "var(--ok, #16a34a)" : "var(--warn, #d97706)" }}>
                        {s.status === "verified" ? "Verificado" : s.status === "attention" ? "Atenção" : "Não verificado"}
                      </span>
                      <button
                        type="button"
                        className="cf-btn-secondary px-2 py-1 text-[10px]"
                        disabled={verifySecret.isPending}
                        onClick={() => verifySecret.mutate({ secret_name: s.secret_name, status: "verified", notes: s.notes })}
                      >
                        Marcar verificado
                      </button>
                    </div>
                  </div>
                  <p style={{ color: "var(--ink-2)" }}>{s.purpose}</p>
                  <p style={{ color: "var(--ink-3)" }}>Onde fica: {s.storage_location}</p>
                  <p style={{ color: "var(--ink-3)" }}>Recuperação: {s.recovery_procedure}</p>
                  <p style={{ color: "var(--ink-3)" }}>
                    Responsável: {s.rotation_owner}
                    {s.last_verified_at ? ` · Verificado em ${fmtHealthDateTime(s.last_verified_at)}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" style={{ color: "var(--warn)" }} />
              <p className="text-sm font-semibold">Integridade e arquivos do Storage (separado do backup do banco)</p>
            </div>
            <div className="grid gap-2 md:grid-cols-2 text-[11px]">
              <div className="rounded-lg border p-3" style={{ borderColor: "var(--line)" }}>
                <p className="font-semibold mb-1">Vínculos entre empresas (cf_backup_integrity_checks)</p>
                {data.integrity.length === 0 ? (
                  <p style={{ color: "var(--ink-3)" }}>Sem resultado registrado.</p>
                ) : (
                  data.integrity.map((i) => (
                    <p key={i.check_name} style={{ color: i.mismatch_count > 0 ? "var(--bad)" : "var(--ok, #16a34a)" }}>
                      {i.check_name}: {i.mismatch_count} divergência(s)
                    </p>
                  ))
                )}
              </div>
              <div className="rounded-lg border p-3" style={{ borderColor: "var(--line)" }}>
                <p className="font-semibold mb-1">Referências de arquivos (banco x bucket cf-media)</p>
                {data.storage_references.length === 0 ? (
                  <p style={{ color: "var(--ink-3)" }}>Sem resultado registrado.</p>
                ) : (
                  data.storage_references.map((r) => (
                    <p key={r.check_name} style={{ color: r.missing_count > 0 ? "var(--bad)" : "var(--ok, #16a34a)" }}>
                      {r.check_name}: {r.missing_count} ausente(s)
                    </p>
                  ))
                )}
              </div>
            </div>
            <div className="text-[11px]" style={{ color: "var(--ink-2)" }}>
              <p className="font-semibold mb-1">Inventário do Storage</p>
              {buckets.length === 0 ? (
                <p style={{ color: "var(--ink-3)" }}>Nenhum bucket retornado.</p>
              ) : (
                buckets.map((b) => (
                  <p key={String(b["bucket_id"])}>
                    {String(b["bucket_id"])}: {String(b["objects"] ?? 0)} objeto(s) · {String(b["bytes"] ?? 0)} byte(s) · {b["public"] ? "público" : "privado"}
                  </p>
                ))
              )}
              <p style={{ color: "var(--ink-3)" }}>
                Objetos em cf-media: {String(storage["cf_media_objects"] ?? 0)}. O backup do banco não inclui os arquivos do Storage — a cópia dos objetos precisa ser comprovada separadamente.
              </p>
            </div>
          </section>

          <section className="cf-card p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Histórico de conferências</p>
            </div>
            {data.history.length === 0 ? (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>Nenhuma conferência registrada.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr style={{ color: "var(--ink-3)" }}>
                      <th className="text-left py-1 pr-3">Data</th>
                      <th className="text-left py-1 pr-3">Tipo</th>
                      <th className="text-left py-1 pr-3">Situação</th>
                      <th className="text-left py-1 pr-3">Responsável</th>
                      <th className="text-left py-1">Observações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.slice(0, 20).map((h) => (
                      <tr key={h.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1 pr-3">{fmtHealthDateTime(h.checked_at)}</td>
                        <td className="py-1 pr-3">{h.label}</td>
                        <td className="py-1 pr-3">{h.status}</td>
                        <td className="py-1 pr-3">{h.responsible || "—"}</td>
                        <td className="py-1">{h.notes || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
