import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminRequest, type EvolutionAdminConfig, type AdminList } from "@/services/admin";
import { EvolutionPairingQR } from "@/components/EvolutionPairingQR";
import { AdminPartnerEvolutionPanel } from "@/components/admin/AdminPartnerEvolutionPanel";
import { useApp } from "@/context/AppContext";
export const Route = createFileRoute("/administracao/integracoes/evolution")({
  validateSearch: (s: Record<string, unknown>): { workspace_id?: string; page?: number } => ({
    workspace_id: typeof s.workspace_id === "string" ? s.workspace_id : undefined,
    page: Math.max(1, Math.floor(Number(s.page) || 1)),
  }),
  head: () => ({
    meta: [
      { title: "Evolution API | Administração Connect Finance" },
      {
        name: "description",
        content: "Configuração segura de integrações Evolution API da plataforma e empresas.",
      },
      { property: "og:title", content: "Evolution API | Connect Finance" },
      { property: "og:description", content: "Controle administrativo das instâncias Evolution." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EvolutionPage,
});
function EvolutionPage() {
  const { workspace_id, page = 1 } = Route.useSearch();
  const { workspace } = useApp();
  const companies = useQuery({
    queryKey: ["admin", "companies", page],
    queryFn: () => adminRequest<AdminList>("companies", { page }),
    retry: false,
  });
  return (
    <div className="space-y-5">
      <Link to="/administracao" search={{ section: "integrations" }} className="text-sm underline">
        Administração → Integrações
      </Link>
      <h1 className="text-3xl font-bold">Evolution API</h1>
      <p className="text-muted-foreground">
        Evolution 2.x · Credenciais protegidas no servidor · Nenhuma mensagem é enviada nesta área.
      </p>
      {!workspace_id && (
        <div role="status" className="cf-card-subtle p-4 space-y-2">
          <p>
            <strong>Você está no ambiente global.</strong> Salvar aqui não configura o WhatsApp da
            sua empresa. Para enviar mensagens, configure o ambiente da empresa.
          </p>
          {workspace && (
            <Link
              to="/administracao/integracoes/evolution"
              search={{ workspace_id: workspace.id }}
              className="cf-btn-primary inline-flex px-4 py-2"
            >
              Configurar minha empresa
            </Link>
          )}
        </div>
      )}
      <section className="cf-card p-5 space-y-3">
        <h2 className="font-bold">Escolha o ambiente</h2>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/administracao/integracoes/evolution"
            className={`${!workspace_id ? "cf-btn-primary" : "cf-btn-secondary"} px-4 py-2`}
          >
            Plataforma global
          </Link>
          {companies.data?.items.map((c) => (
            <Link
              key={c.id}
              to="/administracao/integracoes/evolution"
              search={{ workspace_id: c.id, page }}
              className={`${workspace_id === c.id ? "cf-btn-primary" : "cf-btn-secondary"} px-4 py-2`}
            >
              {String(c.name)}
            </Link>
          ))}
        </div>
        {companies.error && <p role="alert">{companies.error.message}</p>}
        <div className="flex gap-3">
          {page > 1 && (
            <Link
              to="/administracao/integracoes/evolution"
              search={{ workspace_id, page: page - 1 }}
            >
              Empresas anteriores
            </Link>
          )}
          {page * 25 < (companies.data?.total ?? 0) && (
            <Link
              to="/administracao/integracoes/evolution"
              search={{ workspace_id, page: page + 1 }}
            >
              Próximas empresas
            </Link>
          )}
        </div>
      </section>
      {!workspace_id && <AdminPartnerEvolutionPanel />}
      <EvolutionForm key={workspace_id ?? "global"} workspaceId={workspace_id} />
    </div>
  );
}
const stateLabels: Record<string, string> = {
  not_configured: "Não configurada",
  not_verified: "Aguardando verificação",
  open: "Conectada",
  close: "Desconectada",
  connecting: "Aguardando conexão",
  error: "Erro de conexão",
};
function EvolutionForm({ workspaceId }: { workspaceId?: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "evolution", workspaceId],
    queryFn: () => adminRequest<EvolutionAdminConfig>("evolution", { workspaceId }),
    retry: false,
  });
  const [draft, setDraft] = useState<{
    base_url: string;
    selected_instance: string;
    webhook_url: string;
  } | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [token, setToken] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const values = draft ?? q.data ?? { base_url: "", selected_instance: "", webhook_url: "" };
  const save = useMutation({
    mutationFn: () =>
      adminRequest<EvolutionAdminConfig>("evolution", {
        method: "PUT",
        workspaceId,
        body: {
          base_url: values.base_url,
          selected_instance: values.selected_instance,
          webhook_url: values.webhook_url,
          api_key: apiKey,
          auth_token: token,
          revision: q.data?.revision ?? 0,
        },
      }),
    onSuccess: (saved) => {
      qc.setQueryData(["admin", "evolution", workspaceId], saved);
      setApiKey("");
      setToken("");
      setDraft(null);
      setQr(null);
      setResult("Configuração salva. Verifique a conexão para obter o estado real.");
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onMutate: () => {
      setResult("");
      setQr(null);
    },
    onError: () => setResult(""),
  });
  const control = useMutation({
    onMutate: () => {
      setResult("");
      setQr(null);
    },
    mutationFn: (action: string) =>
      adminRequest<{ state: string; qr_code: string | null }>(action, {
        method: "POST",
        workspaceId,
      }),
    onSuccess: (data) => {
      if ("configured" in data) {
        setResult(
          "Webhook confirmado pelo servidor Evolution. A recepção depende da publicação do aplicativo.",
        );
        return;
      }
      setQr(data.qr_code);
      setResult(
        data.state === "open"
          ? "Conexão confirmada pelo servidor."
          : data.state === "close"
            ? "Instância desconectada."
            : "Aguardando conexão da instância.",
      );
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
  });
  const pending = save.isPending || control.isPending;
  const dirty = Boolean(draft || apiKey || token);
  const canControl = Boolean(
    q.data?.base_url &&
    (workspaceId ? q.data?.selected_instance : true) &&
    (q.data.has_api_key || q.data.has_auth_token) &&
    !dirty &&
    !q.isFetching &&
    !pending,
  );
  const field = (label: string, key: "base_url" | "selected_instance" | "webhook_url") => (
    <label className="block text-sm space-y-1">
      <span>{label}</span>
      <input
        className="cf-input w-full px-3 py-2.5"
        value={values[key]}
        maxLength={key === "selected_instance" ? 80 : 500}
        disabled={pending}
        onChange={(e) => {
          setDraft({ ...values, [key]: e.target.value });
          setQr(null);
          setResult("");
        }}
      />
    </label>
  );
  return (
    <section className="cf-card p-6 space-y-5">
      <h2 className="text-xl font-bold">
        {workspaceId ? "Configuração da empresa" : "Evolution API central da plataforma"}
      </h2>
      <p className="text-sm">
        {workspaceId
          ? "Cada ambiente mantém seus próprios dados e estado. A configuração global não é herdada pelas empresas."
          : "Infraestrutura central usada no modo padrão White Label: os compradores não informam URL nem API Key. Cada empresa cliente recebe uma instância lógica exclusiva criada automaticamente nesta infraestrutura. As credenciais ficam cifradas no servidor e nunca são exibidas aos compradores."}
      </p>
      {!workspaceId && (
        <p className="text-sm" style={{ color: "var(--ink-2)" }}>
          A infraestrutura central já vem pré-cadastrada no servidor. Clique em{" "}
          <strong>Verificar infraestrutura central</strong> para confirmar o estado real; os campos
          abaixo só precisam ser preenchidos para trocar a URL ou a API Key.
        </p>
      )}
      {q.isPending ? (
        <p role="status">Carregando configuração...</p>
      ) : q.error ? (
        <p role="alert">{q.error.message}</p>
      ) : (
        <>
          <div className="cf-card-subtle p-4 grid sm:grid-cols-3 gap-4">
            <div>
              <p className="text-sm">Estado da integração</p>
              <strong>
                {stateLabels[q.data?.connection_status ?? ""] ?? "Estado desconhecido"}
              </strong>
            </div>
            <div>
              <p className="text-sm">Última verificação</p>
              <strong>
                {q.data?.last_checked_at
                  ? new Date(q.data.last_checked_at).toLocaleString("pt-BR")
                  : "Ainda não verificada"}
              </strong>
            </div>
            <div>
              <p className="text-sm">Último erro</p>
              <strong className="break-words">
                {q.data?.last_error ?? "Nenhum erro registrado"}
              </strong>
            </div>
          </div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid sm:grid-cols-2 gap-4">
              {field("URL base da API (HTTPS)", "base_url")}
              {workspaceId && field("Nome da instância", "selected_instance")}
              <label className="block text-sm space-y-1">
                <span>Token de autenticação da instância</span>
                <input
                  aria-label="Token de autenticação da instância"
                  type="password"
                  autoComplete="new-password"
                  className="cf-input w-full px-3 py-2.5"
                  value={token}
                  disabled={pending}
                  maxLength={4096}
                  onChange={(e) => setToken(e.target.value)}
                />
                <span className="text-muted-foreground">
                  {q.data?.has_auth_token
                    ? "Token salvo. Deixe vazio para manter."
                    : "Nenhum token salvo."}
                </span>
              </label>
              <label className="block text-sm space-y-1">
                <span>API Key global (quando exigida)</span>
                <input
                  aria-label="API Key global (quando exigida)"
                  type="password"
                  autoComplete="new-password"
                  className="cf-input w-full px-3 py-2.5"
                  value={apiKey}
                  disabled={pending}
                  maxLength={4096}
                  onChange={(e) => setApiKey(e.target.value)}
                />
                <span className="text-muted-foreground">
                  {q.data?.has_api_key
                    ? "API Key salva. Deixe vazio para manter."
                    : "Nenhuma API Key salva."}
                </span>
              </label>
            </div>
            {field("URL de webhook (opcional, sem segredos)", "webhook_url")}
            <p className="text-sm text-muted-foreground">
              A URL é um registro de configuração; não instala o webhook no servidor Evolution. O
              token da instância é usado quando informado; caso contrário, a API Key global.
            </p>
            <button disabled={pending} className="cf-btn-primary px-5 py-2.5">
              {save.isPending ? "Salvando..." : "Salvar configuração"}
            </button>
          </form>
          <div className="flex flex-wrap gap-2">
            {(workspaceId
              ? [
                  ["verify", "Verificar conexão"],
                  ["status", "Atualizar status"],
                  ["qr", "Exibir QR Code"],
                ]
              : [
                  ["verify", "Verificar infraestrutura central"],
                  ["status", "Atualizar status"],
                ]
            ).map(([action, label]) => (
              <button
                key={label}
                className="cf-btn-secondary px-4 py-2"
                disabled={!canControl}
                onClick={() => {
                  setQr(null);
                  setResult("");
                  control.mutate(action);
                }}
              >
                {label}
              </button>
            ))}
            {workspaceId && (
              <button
                className="cf-btn-secondary px-4 py-2"
                disabled={!canControl}
                onClick={() => {
                  if (
                    window.confirm(
                      "Configurar o webhook desta empresa no servidor Evolution? A recepção requer o aplicativo publicado.",
                    )
                  )
                    control.mutate("configure_webhook");
                }}
              >
                Configurar webhook no servidor
              </button>
            )}
            {workspaceId && (
              <button
                className="cf-btn-secondary px-4 py-2"
                disabled={!canControl}
                onClick={() => {
                  if (
                    window.confirm(
                      "Desconectar esta instância do WhatsApp? Nenhuma mensagem será enviada.",
                    )
                  ) {
                    setQr(null);
                    setResult("");
                    control.mutate("disconnect");
                  }
                }}
              >
                Desconectar
              </button>
            )}
          </div>
          {dirty && <p className="text-sm">Salve as alterações antes de consultar a instância.</p>}
          {pending && <p role="status">Aguardando confirmação...</p>}
          {(save.error || control.error) && (
            <p role="alert">{save.error?.message ?? control.error?.message}</p>
          )}
          {result && <p role="status">{result}</p>}
          <Link to="/administracao" search={{ section: "audit" }} className="text-sm underline">
            Ver histórico de tentativas e alterações
          </Link>
          {qr && <EvolutionPairingQR code={qr} />}
        </>
      )}
    </section>
  );
}
