import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Plug,
  QrCode,
  RefreshCw,
  Save,
  Trash2,
  Unplug,
  Wifi,
} from "lucide-react";
import { EvolutionPairingQR } from "@/components/EvolutionPairingQR";
import { partnerApi, type PartnerEvolutionInstance } from "@/services/partner";

const STATUS_LABEL: Record<string, string> = {
  not_connected: "Não conectado",
  creating: "Criando instância",
  qr_pending: "Gerando QR Code",
  awaiting_scan: "Aguardando leitura",
  connecting: "Conectando",
  connected: "Conectado",
  disconnected: "Desconectado",
  session_expired: "Sessão expirada",
  error: "Erro de conexão",
};

function statusTone(status: string): { bg: string; fg: string } {
  if (status === "connected") return { bg: "var(--good-soft)", fg: "var(--good)" };
  if (status === "error" || status === "session_expired") return { bg: "var(--bad-soft)", fg: "var(--bad)" };
  if (status === "awaiting_scan" || status === "connecting" || status === "creating")
    return { bg: "var(--warn-soft)", fg: "var(--warn)" };
  return { bg: "var(--noir-2)", fg: "var(--ink-2)" };
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function PartnerEvolutionPanel({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["partner", "evolution"],
    queryFn: () => partnerApi.evolutionOverview(),
    retry: false,
  });

  const [mode, setMode] = useState<"platform" | "own">("platform");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [maxInstances, setMaxInstances] = useState("0");
  const [maxMessages, setMaxMessages] = useState("0");
  const [allowOwnNumber, setAllowOwnNumber] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [qr, setQr] = useState<{ workspaceId: string; code: string } | null>(null);
  const [busyWorkspace, setBusyWorkspace] = useState<string | null>(null);

  useEffect(() => {
    const cfg = q.data?.config;
    if (!cfg) return;
    setMode(cfg.mode);
    setBaseUrl(cfg.base_url);
    setMaxInstances(String(cfg.max_instances));
    setMaxMessages(String(cfg.max_messages_month));
    setAllowOwnNumber(cfg.allow_client_own_number);
  }, [q.data?.config]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["partner", "evolution"] });

  const save = useMutation({
    mutationFn: () =>
      partnerApi.saveEvolutionConfig({
        mode,
        base_url: baseUrl,
        api_key: apiKey,
        max_instances: Number(maxInstances) || 0,
        max_messages_month: Number(maxMessages) || 0,
        allow_client_own_number: allowOwnNumber,
        revision: q.data?.config.revision ?? 0,
      }),
    onSuccess: () => {
      setApiKey("");
      setFeedback({ tone: "good", text: "Configuração Evolution API salva com segurança." });
      void refresh();
    },
    onError: (err) => setFeedback({ tone: "bad", text: err instanceof Error ? err.message : "Erro ao salvar." }),
  });

  const test = useMutation({
    mutationFn: () => partnerApi.testEvolutionConnection(),
    onSuccess: (res) => {
      setFeedback(
        res.ok
          ? { tone: "good", text: `Conexão validada. ${res.instances} instância(s) encontrada(s) na sua Evolution API.` }
          : { tone: "bad", text: res.error ?? "Não foi possível conectar à Evolution API." },
      );
      void refresh();
    },
    onError: (err) => setFeedback({ tone: "bad", text: err instanceof Error ? err.message : "Erro no teste." }),
  });

  const runInstanceAction = async (
    workspaceId: string,
    action: "qr" | "status" | "disconnect" | "reconnect" | "delete",
  ) => {
    setBusyWorkspace(workspaceId);
    setFeedback(null);
    try {
      if (action === "qr" || action === "reconnect") {
        const res = action === "qr" ? await partnerApi.evolutionQr(workspaceId) : await partnerApi.evolutionReconnect(workspaceId);
        if (res.qr_code) setQr({ workspaceId, code: res.qr_code });
        else setFeedback({ tone: "bad", text: "A Evolution API não retornou QR Code. Tente atualizar." });
      } else if (action === "status") {
        const res = await partnerApi.evolutionStatus(workspaceId);
        setFeedback({ tone: "good", text: `Status atualizado: ${STATUS_LABEL[res.instance.status] ?? res.instance.status}.` });
      } else if (action === "disconnect") {
        await partnerApi.evolutionDisconnect(workspaceId);
        setQr(null);
        setFeedback({ tone: "good", text: "WhatsApp desconectado." });
      } else if (action === "delete") {
        await partnerApi.evolutionDelete(workspaceId);
        setQr(null);
        setFeedback({ tone: "good", text: "Instância removida com segurança." });
      }
      await refresh();
    } catch (err) {
      setFeedback({ tone: "bad", text: err instanceof Error ? err.message : "Falha na operação." });
    } finally {
      setBusyWorkspace(null);
    }
  };

  if (q.isPending) return <p role="status" className="cf-card p-6 text-sm">Carregando integração WhatsApp...</p>;
  if (q.isError || !q.data) {
    return (
      <section className="cf-card p-6 text-sm">
        Não foi possível carregar a integração WhatsApp do parceiro.
      </section>
    );
  }

  const { config, instances, events, companies } = q.data;
  const instanceByWorkspace = new Map(instances.map((i) => [i.workspace_id, i]));

  return (
    <div className="space-y-4">
      {feedback ? (
        <div
          role="status"
          className="cf-card-subtle p-3 text-sm flex items-start gap-2"
          style={{
            backgroundColor: feedback.tone === "good" ? "var(--good-soft)" : "var(--bad-soft)",
            color: feedback.tone === "good" ? "var(--good)" : "var(--bad)",
          }}
        >
          {feedback.tone === "good" ? <CheckCircle2 className="size-4 mt-0.5 shrink-0" /> : <AlertTriangle className="size-4 mt-0.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <section className="cf-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}>
            <Plug className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
              Minha Evolution API
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
              Cada comprador White Label utiliza a sua própria infraestrutura Evolution API. As credenciais ficam cifradas no servidor e nunca são exibidas aos clientes finais.
            </p>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={!canManage}
            onClick={() => setMode("own")}
            className={mode === "own" ? "cf-btn-primary px-4 py-2.5 text-sm text-left" : "cf-btn-secondary px-4 py-2.5 text-sm text-left"}
          >
            <strong>Minha própria Evolution API</strong>
            <span className="block text-xs opacity-80 mt-0.5">Informe URL e API Key da sua infraestrutura.</span>
          </button>
          <button
            type="button"
            disabled={!canManage}
            onClick={() => setMode("platform")}
            className={mode === "platform" ? "cf-btn-primary px-4 py-2.5 text-sm text-left" : "cf-btn-secondary px-4 py-2.5 text-sm text-left"}
          >
            <strong>Infraestrutura da plataforma</strong>
            <span className="block text-xs opacity-80 mt-0.5">Usa a Evolution API central administrada pela plataforma.</span>
          </button>
        </div>

        {mode === "own" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium space-y-1 sm:col-span-2">
              <span>URL da Evolution API (HTTPS)</span>
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://evolution.suaempresa.com.br"
                disabled={!canManage}
                className="cf-input w-full"
              />
            </label>
            <label className="text-xs font-medium space-y-1 sm:col-span-2">
              <span>API Key {config.has_api_key ? "(deixe em branco para manter a atual)" : ""}</span>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={config.has_api_key ? "••••••••••••" : "Sua API Key da Evolution API"}
                disabled={!canManage}
                autoComplete="off"
                className="cf-input w-full"
              />
            </label>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium space-y-1">
            <span>Limite de instâncias (0 = sem teto artificial)</span>
            <input
              type="number"
              min={0}
              value={maxInstances}
              onChange={(e) => setMaxInstances(e.target.value)}
              disabled={!canManage}
              className="cf-input w-full"
            />
          </label>
          <label className="text-xs font-medium space-y-1">
            <span>Limite de mensagens/mês (0 = sem teto)</span>
            <input
              type="number"
              min={0}
              value={maxMessages}
              onChange={(e) => setMaxMessages(e.target.value)}
              disabled={!canManage}
              className="cf-input w-full"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-xs" style={{ color: "var(--ink-2)" }}>
          <input
            type="checkbox"
            checked={allowOwnNumber}
            onChange={(e) => setAllowOwnNumber(e.target.checked)}
            disabled={!canManage}
          />
          Permitir que empresas clientes autorizadas tenham o próprio número (permissão comercial específica)
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canManage || save.isPending}
            onClick={() => save.mutate()}
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Salvar configuração
          </button>
          <button
            type="button"
            disabled={!canManage || test.isPending}
            onClick={() => test.mutate()}
            className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-2"
          >
            {test.isPending ? <Loader2 className="size-4 animate-spin" /> : <Wifi className="size-4" />}
            Testar conexão
          </button>
          <span
            className="text-xs px-2 py-1 rounded-full inline-flex items-center gap-1"
            style={{
              backgroundColor: config.connection_status === "connected" ? "var(--good-soft)" : config.connection_status === "error" ? "var(--bad-soft)" : "var(--noir-2)",
              color: config.connection_status === "connected" ? "var(--good)" : config.connection_status === "error" ? "var(--bad)" : "var(--ink-2)",
            }}
          >
            {config.connection_status === "connected" ? "API disponível" : config.connection_status === "error" ? "API indisponível" : "Não verificada"}
          </span>
        </div>
        {config.last_error ? (
          <p className="text-xs" style={{ color: "var(--bad)" }}>{config.last_error}</p>
        ) : null}
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          Última verificação: {formatDateTime(config.last_checked_at)}
        </p>
      </section>

      <section className="cf-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <MessageCircle className="size-4" /> WhatsApp por empresa cliente
          </h3>
          <button type="button" onClick={() => void refresh()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <RefreshCw className="size-3.5" /> Atualizar
          </button>
        </div>
        {companies.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            Nenhuma empresa cliente vinculada à sua carteira ainda.
          </p>
        ) : (
          <div className="space-y-2">
            {companies.map((company) => {
              const inst: PartnerEvolutionInstance | undefined = instanceByWorkspace.get(company.workspace_id);
              const status = inst?.status ?? "not_connected";
              const tone = statusTone(status);
              const busy = busyWorkspace === company.workspace_id;
              return (
                <div key={company.workspace_id} className="cf-card-subtle p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{company.company_name}</p>
                      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                        {inst ? `Instância: ${inst.instance_name}` : "Sem instância criada"}
                        {inst?.phone_number ? ` · Número: ${inst.phone_number}` : ""}
                      </p>
                    </div>
                    <span className="text-xs px-2 py-1 rounded-full" style={{ backgroundColor: tone.bg, color: tone.fg }}>
                      {STATUS_LABEL[status] ?? status}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={!canManage || busy}
                      onClick={() => void runInstanceAction(company.workspace_id, "qr")}
                      className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <QrCode className="size-3.5" />}
                      Gerar QR Code
                    </button>
                    <button
                      type="button"
                      disabled={!canManage || busy || !inst}
                      onClick={() => void runInstanceAction(company.workspace_id, "status")}
                      className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="size-3.5" /> Atualizar status
                    </button>
                    <button
                      type="button"
                      disabled={!canManage || busy || !inst}
                      onClick={() => void runInstanceAction(company.workspace_id, "reconnect")}
                      className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <Plug className="size-3.5" /> Reconectar
                    </button>
                    <button
                      type="button"
                      disabled={!canManage || busy || !inst}
                      onClick={() => void runInstanceAction(company.workspace_id, "disconnect")}
                      className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <Unplug className="size-3.5" /> Desconectar
                    </button>
                    <button
                      type="button"
                      disabled={!canManage || busy || !inst}
                      onClick={() => void runInstanceAction(company.workspace_id, "delete")}
                      className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                      style={{ color: "var(--bad)" }}
                    >
                      <Trash2 className="size-3.5" /> Excluir
                    </button>
                  </div>
                  {inst?.last_error ? (
                    <p className="text-[11px]" style={{ color: "var(--bad)" }}>{inst.last_error}</p>
                  ) : null}
                  {inst?.connected_at ? (
                    <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                      Última conexão: {formatDateTime(inst.connected_at)}
                    </p>
                  ) : null}
                  {qr && qr.workspaceId === company.workspace_id ? (
                    <div className="pt-2">
                      <EvolutionPairingQR code={qr.code} />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {events.length > 0 ? (
        <section className="cf-card p-5 space-y-2">
          <h3 className="font-display font-bold text-base">Histórico de conexão</h3>
          <ul className="space-y-1 text-xs" style={{ color: "var(--ink-2)" }}>
            {events.slice(0, 12).map((ev) => (
              <li key={ev.id} className="flex flex-wrap gap-2">
                <span style={{ color: "var(--ink-3)" }}>{formatDateTime(ev.created_at)}</span>
                <span className="font-medium">{ev.event_type}</span>
                <span>{STATUS_LABEL[ev.status] ?? ev.status}</span>
                {ev.instance_name ? <span style={{ color: "var(--ink-3)" }}>· {ev.instance_name}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
