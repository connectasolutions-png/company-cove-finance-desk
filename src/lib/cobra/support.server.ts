export const SUPPORT_ADMIN_EMAIL = "suporteconnectasolutions@gmail.com";

export interface EmailSendResult {
  sent: boolean;
  provider: string;
  error?: string;
}

/**
 * Envia notificação por e-mail usando o provedor disponível no ambiente.
 * Não simula envio: se não houver provedor configurado, retorna sent=false com o motivo.
 */
export async function sendSupportEmail(params: {
  to: string;
  subject: string;
  text: string;
}): Promise<EmailSendResult> {
  const resendKey = process.env["RESEND_API_KEY"] ?? "";
  const from = process.env["SUPPORT_EMAIL_FROM"] ?? "Connect Finance <onboarding@resend.dev>";

  if (resendKey) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [params.to], subject: params.subject, text: params.text }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        return {
          sent: false,
          provider: "resend",
          error: `Provedor de e-mail retornou HTTP ${resp.status}: ${body.slice(0, 200)}`,
        };
      }
      return { sent: true, provider: "resend" };
    } catch (err) {
      return {
        sent: false,
        provider: "resend",
        error: err instanceof Error ? err.message : "Falha de rede ao enviar e-mail.",
      };
    }
  }

  const smtpUrl = process.env["SMTP_URL"] ?? "";
  if (smtpUrl) {
    return {
      sent: false,
      provider: "smtp",
      error: "SMTP_URL configurado, mas o envio SMTP direto não está habilitado neste ambiente.",
    };
  }

  return {
    sent: false,
    provider: "none",
    error: "Serviço de e-mail não configurado (RESEND_API_KEY ausente).",
  };
}

export function generateProtocol(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const seq = Math.floor(100000 + Math.random() * 899999);
  return `CF-${y}-${seq}`;
}
