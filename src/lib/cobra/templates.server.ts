import type { SupabaseClient } from "@supabase/supabase-js";

export const TEMPLATE_VARIABLES = [
  "{primeiro_nome}",
  "{nome_completo}",
  "{descricao}",
  "{valor}",
  "{vencimento}",
  "{dias_atraso}",
  "{link_pagamento}",
  "{qr_code_pix}",
  "{codigo_pix}",
  "{proximo_vencimento}",
  "{comprovante}",
  "{link_portal}",
] as const;

export interface TemplateDefinition {
  key: string;
  name: string;
  eventType: string;
  isCollection: boolean;
  content: string;
}

export const DEFAULT_TEMPLATES: TemplateDefinition[] = [
  {
    key: "before_due",
    name: "Antes do vencimento",
    eventType: "due_reminder",
    isCollection: true,
    content:
      "Olá {primeiro_nome}! Lembrete: a cobrança \"{descricao}\" de {valor} vence em {vencimento}.\n\nPague pelo link: {link_pagamento}\nPIX copia e cola: {codigo_pix}\n\nAcompanhe tudo no seu portal: {link_portal}",
  },
  {
    key: "on_due",
    name: "No dia do vencimento",
    eventType: "due_reminder",
    isCollection: true,
    content:
      "Olá {primeiro_nome}! Hoje ({vencimento}) é o vencimento da cobrança \"{descricao}\" no valor de {valor}.\n\nPague pelo link: {link_pagamento}\nPIX copia e cola: {codigo_pix}\n\nSeu portal: {link_portal}",
  },
  {
    key: "after_due",
    name: "Depois do vencimento",
    eventType: "overdue_notice",
    isCollection: true,
    content:
      "Olá {primeiro_nome}! Identificamos que a cobrança \"{descricao}\" de {valor} venceu em {vencimento} ({dias_atraso} dias em atraso).\n\nRegularize pelo link: {link_pagamento}\nPIX copia e cola: {codigo_pix}\n\nSeu portal: {link_portal}",
  },
  {
    key: "second_overdue",
    name: "Segundo aviso de atraso",
    eventType: "overdue_notice",
    isCollection: true,
    content:
      "Olá {primeiro_nome}! Este é o segundo aviso da cobrança \"{descricao}\" de {valor}, vencida em {vencimento} ({dias_atraso} dias em atraso).\n\nPague pelo link: {link_pagamento}\nPIX copia e cola: {codigo_pix}\n\nSeu portal: {link_portal}",
  },
  {
    key: "payment_confirmed",
    name: "Confirmação de pagamento",
    eventType: "payment_confirmed",
    isCollection: false,
    content:
      "Olá {primeiro_nome}! Confirmamos o recebimento de {valor} referente a \"{descricao}\".\n\nComprovante: {comprovante}\nPróximo vencimento: {proximo_vencimento}\n\nSeu portal: {link_portal}",
  },
  {
    key: "charge_with_link",
    name: "Cobrança com link de pagamento",
    eventType: "charge_pix",
    isCollection: true,
    content:
      "Olá {primeiro_nome}! Sua cobrança \"{descricao}\" de {valor} com vencimento em {vencimento} está disponível.\n\nPague pelo link: {link_pagamento}\nPIX copia e cola: {codigo_pix}\n\nSeu portal: {link_portal}",
  },
  {
    key: "charge_with_pix",
    name: "Cobrança com QR Code Pix",
    eventType: "charge_pix",
    isCollection: true,
    content:
      "Olá {primeiro_nome}! Sua cobrança \"{descricao}\" de {valor} com vencimento em {vencimento} está disponível.\n\nPIX copia e cola: {codigo_pix}\nLink de pagamento: {link_pagamento}\n\nSeu portal: {link_portal}",
  },
  {
    key: "receipt",
    name: "Envio de recibo ou comprovante",
    eventType: "payment_confirmed",
    isCollection: false,
    content:
      "Olá {primeiro_nome}! Segue o comprovante da cobrança \"{descricao}\" no valor de {valor}.\n\nComprovante: {comprovante}\n\nSeu portal: {link_portal}",
  },
];

export function templateHasPortalLink(content: string): boolean {
  return /\{link_portal\}/.test(content ?? "");
}

export function validateTemplateContent(content: string, isCollection: boolean): string | null {
  const text = (content ?? "").trim();
  if (text.length < 10) return "O conteúdo do modelo é muito curto.";
  if (text.length > 1500) return "O conteúdo do modelo excede 1500 caracteres.";
  // Auditoria Etapa 5: todo modelo (cobrança, avisos e confirmação) deve levar o link individual do portal.
  if (!templateHasPortalLink(text)) {
    return isCollection
      ? "Modelos de cobrança devem conter obrigatoriamente a variável {link_portal}."
      : "Todos os modelos devem conter a variável {link_portal} com o link individual do portal do cliente.";
  }
  return null;
}

export async function ensureDefaultTemplates(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<void> {
  const { data: existing } = await admin
    .from("cf_message_templates")
    .select("template_key")
    .eq("workspace_id", workspaceId);
  const have = new Set((existing ?? []).map((r) => String(r.template_key)));
  const missing = DEFAULT_TEMPLATES.filter((t) => !have.has(t.key));
  if (!missing.length) return;
  await admin.from("cf_message_templates").insert(
    missing.map((t) => ({
      workspace_id: workspaceId,
      template_key: t.key,
      name: t.name,
      event_type: t.eventType,
      content: t.content,
      is_active: true,
      is_default: true,
    })),
  );
}

export async function loadTemplate(
  admin: SupabaseClient,
  workspaceId: string,
  templateKey: string,
): Promise<{ key: string; content: string; isActive: boolean; isCollection: boolean }> {
  const def = DEFAULT_TEMPLATES.find((t) => t.key === templateKey) ?? DEFAULT_TEMPLATES[0];
  const { data } = await admin
    .from("cf_message_templates")
    .select("content, is_active")
    .eq("workspace_id", workspaceId)
    .eq("template_key", def.key)
    .maybeSingle();
  let rawContent = String(data?.content ?? def.content);
  let isActive = data ? data.is_active !== false : true;
  // Fase 55 — padrão da plataforma definido pela Central Administrativa vale para empresas
  // que ainda não personalizaram o próprio modelo.
  const customized =
    Boolean(data) && rawContent.trim().length > 0 && rawContent.trim() !== def.content.trim();
  if (!customized) {
    const { data: platform } = await admin
      .from("cf_platform_message_templates")
      .select("body, is_active")
      .eq("scope", "collection")
      .eq("template_key", def.key)
      .eq("channel", "whatsapp")
      .maybeSingle();
    if (platform) {
      if (platform.is_active === false) isActive = false;
      else if (String(platform.body ?? "").trim().length > 0) rawContent = String(platform.body);
    }
  }
  // Auditoria Etapa 5: modelos antigos salvos sem {link_portal} recebem o link individual automaticamente.
  const content = templateHasPortalLink(rawContent)
    ? rawContent
    : `${rawContent}\n\nAcompanhe sua cobrança no portal: {link_portal}`;
  return {
    key: def.key,
    content,
    isActive,
    isCollection: def.isCollection,
  };
}

export function renderMessageTemplate(template: string, vars: Record<string, string>): string {
  return (template ?? "")
    .replace(/\\r\\n|\\n/g, "\n")
    .replace(/\{(\w+)\}/g, (full, key: string) => {
      if (key in vars) return vars[key] ?? "";
      return full;
    });
}
