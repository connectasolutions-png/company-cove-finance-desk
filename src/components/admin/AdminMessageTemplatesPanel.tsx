import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Eye, RotateCcw, Save } from "lucide-react";
import {
  centralApi,
  messageTemplatesApi,
  type CentralCompanyRow,
  type PlatformMessageTemplate,
} from "@/services/admin";

const SAMPLE_VARS: Record<string, string> = {
  primeiro_nome: "Mariana",
  nome_completo: "Mariana Alves de Souza",
  descricao: "Consultoria financeira mensal",
  valor: "R$ 1.490,00",
  vencimento: "15/10/2026",
  dias_atraso: "4",
  link_pagamento: "https://pagamento.exemplo.com.br/checkout/123",
  codigo_pix: "00020126580014BR.GOV.BCB.PIX0136exemplo-chave-pix-5204000053039865802BR",
  linha_digitavel: "34191.79001 01043.510047 91020.150008 5 91230000149000",
  link_boleto: "https://pagamento.exemplo.com.br/boleto/123.pdf",
  proximo_vencimento: "15/11/2026",
  comprovante: "https://seu-dominio.com/comprovante/recibo-123.pdf",
  data_pagamento: "14/10/2026",
  motivo_recusa: "Cartão recusado pelo emissor",
  codigo_cobranca: "CF-2026-000123",
  link_portal: "https://seu-dominio.com/portal/token-do-cliente",
  suporte: "suporte@suaempresa.com.br",
};

function renderPreview(text: string): string {
  return text.replace(/\{(\w+)\}/g, (full, key: string) => SAMPLE_VARS[key] ?? full);
}

type Scope = "collection" | "comm";

export function AdminMessageTemplatesPanel() {
  const qc = useQueryClient();
  const [scope, setScope] = useState<Scope>("collection");
  const [selectedKey, setSelectedKey] = useState("before_due");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [active, setActive] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState("");
  const [companySearch, setCompanySearch] = useState("");

  const list = useQuery({
    queryKey: ["admin", "message-templates"],
    queryFn: () => messageTemplatesApi.list(),
    retry: false,
  });

  const companies = useQuery({
    queryKey: ["admin", "central-companies", companySearch],
    queryFn: () => centralApi.companies(companySearch),
    retry: false,
  });

  const companyTemplates = useQuery({
    queryKey: ["admin", "company-templates", companyId],
    queryFn: () => messageTemplatesApi.companyTemplates(companyId),
    enabled: Boolean(companyId),
    retry: false,
  });

  const items: PlatformMessageTemplate[] = useMemo(() => {
    if (!list.data) return [];
    return scope === "collection" ? list.data.collection : list.data.comm;
  }, [list.data, scope]);

  const selected = useMemo(
    () => items.find((t) => t.template_key === selectedKey) ?? items[0] ?? null,
    [items, selectedKey],
  );

  useEffect(() => {
    if (!selected) return;
    setSelectedKey(selected.template_key);
    setSubject(selected.subject ?? "");
    setBody(selected.body ?? "");
    setActive(selected.is_active);
  }, [selected]);

  const save = useMutation({
    mutationFn: () =>
      messageTemplatesApi.save({
        scope,
        template_key: selectedKey,
        channel: selected?.channel ?? (scope === "collection" ? "whatsapp" : "email"),
        name: selected?.name ?? selectedKey,
        subject,
        body,
        is_active: active,
      }),
    onSuccess: async () => {
      setMessage("Modelo padrão salvo. Empresas sem personalização própria passam a usar este texto.");
      await qc.invalidateQueries({ queryKey: ["admin", "message-templates"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const reset = useMutation({
    mutationFn: () =>
      messageTemplatesApi.reset({
        scope,
        template_key: selectedKey,
        channel: selected?.channel ?? (scope === "collection" ? "whatsapp" : "email"),
      }),
    onSuccess: async () => {
      setMessage("Modelo restaurado para o texto original do sistema.");
      await qc.invalidateQueries({ queryKey: ["admin", "message-templates"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const saveCompany = useMutation({
    mutationFn: (input: { template_key: string; channel: string; body: string; subject?: string }) =>
      messageTemplatesApi.saveCompanyTemplate(companyId, {
        scope,
        template_key: input.template_key,
        channel: input.channel,
        body: input.body,
        subject: input.subject ?? "",
        is_active: true,
      }),
    onSuccess: async () => {
      setMessage("Modelo personalizado salvo para a empresa selecionada.");
      await qc.invalidateQueries({ queryKey: ["admin", "company-templates", companyId] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const companyRows = scope === "collection" ? companyTemplates.data?.collection ?? [] : companyTemplates.data?.comm ?? [];

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Mensagens de envio — visão e edição</p>
        <p className="text-xs text-muted-foreground mt-1">
          Edite aqui os textos padrão usados nos envios automáticos e manuais: régua de cobrança
          (WhatsApp) e Central Multicanal (e-mail, SMS e WhatsApp). Empresas que já personalizaram o
          próprio modelo continuam com o texto delas; as demais usam o padrão definido nesta tela.
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          <button
            type="button"
            onClick={() => {
              setScope("collection");
              setSelectedKey("before_due");
              setMessage(null);
            }}
            className={`${scope === "collection" ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
          >
            Régua de cobrança (WhatsApp)
          </button>
          <button
            type="button"
            onClick={() => {
              setScope("comm");
              setSelectedKey("new_charge");
              setMessage(null);
            }}
            className={`${scope === "comm" ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
          >
            Central Multicanal (e-mail, SMS, WhatsApp)
          </button>
        </div>
        {message ? (
          <p role="status" className="text-xs mt-3">
            {message}
          </p>
        ) : null}
      </div>

      {list.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {list.error instanceof Error ? list.error.message : "Erro ao carregar os modelos."}
        </p>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="cf-card p-4 space-y-1 max-h-[520px] overflow-y-auto">
          <p className="text-xs font-semibold uppercase text-muted-foreground mb-2">
            Modelos disponíveis
          </p>
          {list.isPending ? (
            <p className="text-xs text-muted-foreground">Carregando...</p>
          ) : (
            items.map((t) => {
              const isActive = t.template_key === selectedKey;
              return (
                <button
                  key={t.template_key}
                  type="button"
                  onClick={() => {
                    setSelectedKey(t.template_key);
                    setMessage(null);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs transition-colors"
                  style={{
                    backgroundColor: isActive ? "var(--card-3)" : "transparent",
                    color: isActive ? "var(--ink)" : "var(--ink-2)",
                  }}
                >
                  <span className="font-semibold">{t.name}</span>
                  <span className="block text-[10px] mt-0.5" style={{ color: "var(--ink-3)" }}>
                    {t.template_key} · {t.channel}
                    {t.customized ? " · editado" : ""}
                    {t.is_active ? "" : " · inativo"}
                  </span>
                </button>
              );
            })
          )}
        </section>

        <section className="cf-card p-5 lg:col-span-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-base">{selected?.name ?? "Modelo"}</h3>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                {selected?.template_key} · canal {selected?.channel}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              Modelo ativo
            </label>
          </div>

          {scope === "comm" ? (
            <label className="text-xs space-y-1 block">
              <span style={{ color: "var(--ink-2)" }}>Assunto</span>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="cf-input w-full px-3 py-2 text-sm"
              />
            </label>
          ) : null}

          <label className="text-xs space-y-1 block">
            <span style={{ color: "var(--ink-2)" }}>Corpo da mensagem</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={12}
              className="cf-input w-full px-3 py-2 text-sm font-mono"
            />
          </label>

          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Variáveis: {"{primeiro_nome}"}, {"{nome_completo}"}, {"{descricao}"}, {"{valor}"},{" "}
            {"{vencimento}"}, {"{dias_atraso}"}, {"{codigo_cobranca}"}, {"{link_pagamento}"},{" "}
            {"{link_portal}"}, {"{codigo_pix}"}, {"{linha_digitavel}"}, {"{link_boleto}"},{" "}
            {"{comprovante}"}, {"{suporte}"}.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => save.mutate()}
              className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Save className="w-4 h-4" /> Salvar modelo padrão
            </button>
            <button
              type="button"
              disabled={reset.isPending || !selected?.customized}
              onClick={() => reset.mutate()}
              className="cf-btn-secondary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RotateCcw className="w-4 h-4" /> Restaurar original
            </button>
          </div>

          <div className="rounded-lg p-4" style={{ backgroundColor: "var(--card-3)" }}>
            <p className="cf-eyebrow flex items-center gap-1.5 mb-2">
              <Eye className="w-3.5 h-3.5" /> Prévia com dados de exemplo
            </p>
            {scope === "comm" && subject ? (
              <p className="text-xs font-semibold mb-1">{renderPreview(subject)}</p>
            ) : null}
            <pre className="text-sm whitespace-pre-wrap font-sans" style={{ color: "var(--ink)" }}>
              {renderPreview(body)}
            </pre>
          </div>
        </section>
      </div>

      <section className="cf-card p-5 space-y-3">
        <div>
          <h3 className="font-display font-bold text-base">Personalizar para uma empresa</h3>
          <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
            Selecione uma empresa para ver e ajustar os modelos personalizados dela. A alteração fica
            registrada no histórico administrativo.
          </p>
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setCompanySearch(companySearch.trim());
          }}
        >
          <input
            className="cf-input flex-1 min-w-[220px] px-3 py-2 text-sm"
            placeholder="Buscar empresa por nome, e-mail ou slug"
            value={companySearch}
            onChange={(e) => setCompanySearch(e.target.value)}
          />
          <button className="cf-btn-secondary px-4 py-2 text-sm">Buscar</button>
        </form>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(companies.data?.items ?? []).slice(0, 12).map((row: CentralCompanyRow) => (
            <button
              key={row.id}
              type="button"
              onClick={() => {
                setCompanyId(row.id);
                setMessage(null);
              }}
              className={`${companyId === row.id ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-2 text-xs text-left`}
            >
              {row.name}
              <span className="block text-[10px] opacity-70">{row.slug}</span>
            </button>
          ))}
        </div>

        {companyId ? (
          <div className="space-y-2 border-t pt-3" style={{ borderColor: "var(--line)" }}>
            <p className="text-xs font-semibold">
              Modelos personalizados da empresa ({companyRows.length})
            </p>
            {companyTemplates.isPending ? (
              <p className="text-xs text-muted-foreground">Carregando...</p>
            ) : companyRows.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Esta empresa ainda não personalizou modelos — está usando o padrão da plataforma.
              </p>
            ) : (
              companyRows.map((row, idx) => {
                const key = String(row["template_key"] ?? "");
                const channel = String(row["channel"] ?? "whatsapp");
                const text = String(row["body"] ?? row["content"] ?? "");
                return (
                  <div
                    key={`${key}-${channel}-${idx}`}
                    className="rounded-lg p-3 space-y-2"
                    style={{ backgroundColor: "var(--card-3)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        {key} · {channel}
                      </span>
                      <button
                        type="button"
                        disabled={saveCompany.isPending}
                        onClick={() =>
                          saveCompany.mutate({
                            template_key: key,
                            channel,
                            body: text,
                            subject: String(row["subject"] ?? ""),
                          })
                        }
                        className="cf-btn-secondary px-2 py-1 text-[11px]"
                      >
                        Salvar personalização
                      </button>
                    </div>
                    <textarea
                      defaultValue={text}
                      rows={4}
                      onChange={(e) => {
                        row["body"] = e.target.value;
                        row["content"] = e.target.value;
                      }}
                      className="cf-input w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                );
              })
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
