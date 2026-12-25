/**
 * Fase 53 — Modelos de e-mail transacional e de cobrança (HTML responsivo).
 * Cada modelo recebe a identidade visual da empresa (nome, cor, assinatura, suporte).
 */

export interface EmailBrand {
  companyName: string;
  primaryColor: string;
  logoUrl?: string;
  supportEmail: string;
  supportPhone?: string;
  signature?: string;
  portalUrl?: string;
}

export interface EmailTemplateDef {
  key: string;
  name: string;
  subject: string;
  /** Texto puro com variáveis {chave}. */
  text: string;
  /** Bloco de destaque (valor/vencimento) exibido no HTML. */
  highlight?: "amount" | "none";
}

export const EMAIL_TEMPLATE_DEFS: EmailTemplateDef[] = [
  {
    key: "new_charge",
    name: "Nova cobrança",
    subject: "Nova cobrança: {descricao} — {valor}",
    text: "Olá, {primeiro_nome}!\n\nUma nova cobrança foi emitida para você.\n\nDescrição: {descricao}\nValor: {valor}\nVencimento: {vencimento}\nCobrança: {codigo_cobranca}\n\nPague com segurança pelo link: {link_pagamento}\nOu acesse seu portal: {link_portal}\n\nQualquer dúvida, fale com nosso suporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "pix_generated",
    name: "PIX gerado",
    subject: "Seu PIX de {valor} está pronto — vence em {vencimento}",
    text: "Olá, {primeiro_nome}!\n\nO PIX da cobrança {codigo_cobranca} ({descricao}) foi gerado.\n\nValor: {valor}\nVencimento: {vencimento}\n\nPIX Copia e Cola:\n{codigo_pix}\n\nOu pague pelo link: {link_pagamento}\nPortal do cliente: {link_portal}\n\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "boleto_generated",
    name: "Boleto gerado",
    subject: "Boleto de {valor} disponível — vencimento {vencimento}",
    text: "Olá, {primeiro_nome}!\n\nO boleto da cobrança {codigo_cobranca} ({descricao}) está disponível.\n\nValor: {valor}\nVencimento: {vencimento}\nLinha digitável: {linha_digitavel}\n\nBaixe o boleto: {link_boleto}\nPortal do cliente: {link_portal}\n\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "due_reminder",
    name: "Lembrete de vencimento",
    subject: "Lembrete: {descricao} vence em {vencimento}",
    text: "Olá, {primeiro_nome}!\n\nPassando para lembrar que a cobrança {codigo_cobranca} ({descricao}) vence em {vencimento}.\n\nValor: {valor}\nPague pelo link: {link_pagamento}\nPortal do cliente: {link_portal}\n\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "overdue_notice",
    name: "Cobrança vencida",
    subject: "Cobrança em aberto: {descricao} — {valor}",
    text: "Olá, {primeiro_nome}!\n\nIdentificamos que a cobrança {codigo_cobranca} ({descricao}) está em aberto há {dias_atraso} dia(s).\n\nValor: {valor}\nVencimento original: {vencimento}\n\nRegularize pelo link: {link_pagamento}\nPortal do cliente: {link_portal}\n\nSe o pagamento já foi realizado, desconsidere esta mensagem.\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "payment_confirmed",
    name: "Pagamento confirmado",
    subject: "Pagamento confirmado — {valor}",
    text: "Olá, {primeiro_nome}!\n\nRecebemos o pagamento da cobrança {codigo_cobranca} ({descricao}).\n\nValor pago: {valor}\nData: {data_pagamento}\n\nComprovante: {comprovante}\nPortal do cliente: {link_portal}\n\nObrigado!\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "payment_failed",
    name: "Pagamento recusado",
    subject: "Não foi possível processar seu pagamento — {valor}",
    text: "Olá, {primeiro_nome}!\n\nO pagamento da cobrança {codigo_cobranca} ({descricao}) não foi aprovado.\n\nValor: {valor}\nMotivo: {motivo_recusa}\n\nTente novamente por outro meio: {link_pagamento}\nPortal do cliente: {link_portal}\n\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "charge_cancelled",
    name: "Cobrança cancelada",
    subject: "Cobrança cancelada — {descricao}",
    text: "Olá, {primeiro_nome}!\n\nA cobrança {codigo_cobranca} ({descricao}) no valor de {valor} foi cancelada.\n\nSe você já efetuou o pagamento, entre em contato com nosso suporte: {suporte}\nPortal do cliente: {link_portal}",
    highlight: "none",
  },
  {
    key: "contract_renewal",
    name: "Renovação de contrato",
    subject: "Renovação do contrato {descricao} — próximo vencimento {proximo_vencimento}",
    text: "Olá, {primeiro_nome}!\n\nSeu contrato {descricao} foi renovado.\n\nPróximo vencimento: {proximo_vencimento}\nValor: {valor}\n\nPague pelo link: {link_pagamento}\nPortal do cliente: {link_portal}\n\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "recurrence_failed",
    name: "Falha na recorrência",
    subject: "Falha ao gerar a próxima cobrança de {descricao}",
    text: "Olá, {primeiro_nome}!\n\nNão conseguimos gerar automaticamente a próxima cobrança do contrato {descricao}.\n\nValor previsto: {valor}\nVencimento previsto: {proximo_vencimento}\n\nRegularize pelo portal: {link_portal}\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "receipt",
    name: "Comprovante",
    subject: "Comprovante de pagamento — {codigo_cobranca}",
    text: "Olá, {primeiro_nome}!\n\nSegue o comprovante do pagamento da cobrança {codigo_cobranca} ({descricao}).\n\nValor: {valor}\nData: {data_pagamento}\nComprovante: {comprovante}\n\nSuporte: {suporte}",
    highlight: "amount",
  },
  {
    key: "recovery",
    name: "Recuperação de cobrança",
    subject: "Vamos regularizar a cobrança {codigo_cobranca}?",
    text: "Olá, {primeiro_nome}!\n\nA cobrança {codigo_cobranca} ({descricao}) está em aberto há {dias_atraso} dia(s), no valor de {valor}.\n\nVocê pode pagar agora pelo link: {link_pagamento}\nOu negociar pelo portal: {link_portal}\n\nSuporte: {suporte}",
    highlight: "amount",
  },
];

export function emailTemplateDef(key: string): EmailTemplateDef {
  return EMAIL_TEMPLATE_DEFS.find((t) => t.key === key) ?? EMAIL_TEMPLATE_DEFS[3]!;
}

export function renderVars(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (full, key: string) => vars[key] ?? full);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function nl2br(value: string): string {
  return escapeHtml(value).replace(/\n/g, "<br />");
}

export interface EmailRenderContext {
  brand: EmailBrand;
  vars: Record<string, string>;
  subject: string;
  text: string;
  highlight?: "amount" | "none";
  qrCodeBase64?: string;
  paymentUrl?: string;
  boletoUrl?: string;
  digitableLine?: string;
  pixCode?: string;
  trackingPixelUrl?: string;
  clickTrackingUrl?: string;
}

/** Gera o HTML responsivo do e-mail com a identidade visual da empresa. */
export function renderEmailHtml(ctx: EmailRenderContext): string {
  const { brand, vars } = ctx;
  const color = brand.primaryColor || "#0b0f14";
  const amount = vars["valor"] ?? "";
  const due = vars["vencimento"] ?? "";
  const code = vars["codigo_cobranca"] ?? "";
  const clientName = vars["nome_completo"] ?? vars["primeiro_nome"] ?? "Cliente";
  const support = brand.supportEmail || vars["suporte"] || "";
  const portal = brand.portalUrl || vars["link_portal"] || "";
  const payUrl = ctx.paymentUrl || vars["link_pagamento"] || "";

  const highlightBlock =
    ctx.highlight !== "none" && amount
      ? `<tr><td style="padding:0 24px 16px 24px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;border-radius:12px;border:1px solid #e6e8ec;">
            <tr>
              <td style="padding:16px 20px;">
                <p style="margin:0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7280;">Valor</p>
                <p style="margin:4px 0 0 0;font-size:26px;font-weight:700;color:${color};">${escapeHtml(amount)}</p>
                ${due ? `<p style="margin:6px 0 0 0;font-size:13px;color:#374151;">Vencimento: <strong>${escapeHtml(due)}</strong></p>` : ""}
                ${code ? `<p style="margin:2px 0 0 0;font-size:12px;color:#6b7280;">Cobrança ${escapeHtml(code)}</p>` : ""}
              </td>
            </tr>
          </table>
        </td></tr>`
      : "";

  const qrBlock = ctx.qrCodeBase64
    ? `<tr><td style="padding:0 24px 16px 24px;text-align:center;">
        <p style="margin:0 0 8px 0;font-size:13px;color:#374151;">Escaneie o QR Code PIX:</p>
        <img src="${escapeHtml(ctx.qrCodeBase64)}" alt="QR Code PIX" width="200" height="200" style="border:1px solid #e6e8ec;border-radius:12px;padding:8px;background:#ffffff;" />
      </td></tr>`
    : "";

  const pixCodeBlock = ctx.pixCode
    ? `<tr><td style="padding:0 24px 16px 24px;">
        <p style="margin:0 0 6px 0;font-size:13px;color:#374151;">PIX Copia e Cola:</p>
        <div style="background:#f6f7f9;border:1px solid #e6e8ec;border-radius:8px;padding:10px;font-family:monospace;font-size:11px;word-break:break-all;color:#111827;">${escapeHtml(ctx.pixCode)}</div>
      </td></tr>`
    : "";

  const boletoBlock = ctx.digitableLine
    ? `<tr><td style="padding:0 24px 16px 24px;">
        <p style="margin:0 0 6px 0;font-size:13px;color:#374151;">Linha digitável:</p>
        <div style="background:#f6f7f9;border:1px solid #e6e8ec;border-radius:8px;padding:10px;font-family:monospace;font-size:12px;word-break:break-all;color:#111827;">${escapeHtml(ctx.digitableLine)}</div>
      </td></tr>`
    : "";

  const buttons: string[] = [];
  if (payUrl) {
    const href = ctx.clickTrackingUrl
      ? `${ctx.clickTrackingUrl}?url=${encodeURIComponent(payUrl)}`
      : payUrl;
    buttons.push(
      `<a href="${escapeHtml(href)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;margin:0 6px 8px 0;">Pagar agora</a>`,
    );
  }
  if (ctx.boletoUrl) {
    buttons.push(
      `<a href="${escapeHtml(ctx.boletoUrl)}" style="display:inline-block;background:#ffffff;color:${color};border:1px solid ${color};text-decoration:none;font-weight:600;font-size:14px;padding:11px 20px;border-radius:10px;margin:0 6px 8px 0;">Abrir boleto</a>`,
    );
  }
  if (portal) {
    buttons.push(
      `<a href="${escapeHtml(portal)}" style="display:inline-block;background:#ffffff;color:#374151;border:1px solid #d1d5db;text-decoration:none;font-weight:600;font-size:14px;padding:11px 20px;border-radius:10px;margin:0 6px 8px 0;">Portal do cliente</a>`,
    );
  }

  const pixel = ctx.trackingPixelUrl
    ? `<img src="${escapeHtml(ctx.trackingPixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />`
    : "";

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(ctx.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#eef0f3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f3;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 18px rgba(15,23,42,.08);">
        <tr><td style="background:${color};padding:20px 24px;">
          ${brand.logoUrl ? `<img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.companyName)}" height="32" style="height:32px;display:block;margin-bottom:8px;" />` : ""}
          <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff;">${escapeHtml(brand.companyName)}</p>
          <p style="margin:2px 0 0 0;font-size:12px;color:rgba(255,255,255,.8);">Cobrança e atendimento</p>
        </td></tr>
        <tr><td style="padding:24px 24px 8px 24px;">
          <p style="margin:0 0 12px 0;font-size:15px;color:#111827;">Olá, <strong>${escapeHtml(clientName)}</strong>!</p>
          <div style="font-size:14px;line-height:1.6;color:#374151;">${nl2br(ctx.text)}</div>
        </td></tr>
        ${highlightBlock}
        ${qrBlock}
        ${pixCodeBlock}
        ${boletoBlock}
        ${buttons.length ? `<tr><td style="padding:4px 24px 20px 24px;">${buttons.join("")}</td></tr>` : ""}
        <tr><td style="padding:16px 24px;background:#f6f7f9;border-top:1px solid #e6e8ec;">
          <p style="margin:0;font-size:12px;color:#6b7280;line-height:1.5;">
            ${brand.signature ? `${escapeHtml(brand.signature)}<br />` : ""}
            Precisa de ajuda? Fale com nosso suporte${support ? `: <a href="mailto:${escapeHtml(support)}" style="color:${color};">${escapeHtml(support)}</a>` : ""}${brand.supportPhone ? ` · ${escapeHtml(brand.supportPhone)}` : ""}.
          </p>
          <p style="margin:8px 0 0 0;font-size:11px;color:#9ca3af;">Mensagem automática enviada por ${escapeHtml(brand.companyName)}. Se você não reconhece esta cobrança, entre em contato com o suporte.</p>
        </td></tr>
      </table>
      ${pixel}
    </td></tr>
  </table>
</body>
</html>`;
}
