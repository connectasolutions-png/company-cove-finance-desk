/**
 * Fase 54 — Camada multi-PSP unificada.
 * Contratos de adaptadores independentes por provedor de pagamento.
 */

export type PspKey = "mercadopago" | "asaas" | "efi" | "pagbank" | "pagarme" | "stripe";

export type PaymentMethod = "pix" | "boleto" | "card" | "pix_automatic";

export interface PspMeta {
  key: PspKey;
  label: string;
  description: string;
  /** Operações realmente suportadas pelo adaptador implementado. */
  operations: Array<
    | "create_charge"
    | "get_payment"
    | "cancel"
    | "refund"
    | "pix"
    | "boleto"
    | "card"
    | "subscription"
    | "pix_automatic"
    | "split"
    | "fees"
    | "webhook"
  >;
  methods: PaymentMethod[];
  credentialFields: Array<{ key: string; label: string; secret?: boolean; placeholder?: string }>;
  configFields: Array<{ key: string; label: string; placeholder?: string }>;
  docsUrl: string;
  /** Indica se o adaptador está implementado neste código (não apenas previsto). */
  implemented: boolean;
}

export interface PspCredentials {
  [key: string]: string;
}

export interface PspChargeInput {
  amountCents: number;
  description: string;
  externalReference: string;
  payer: { name: string; email?: string; document?: string; phone?: string };
  method: PaymentMethod;
  dueDate?: string;
  expiresInMinutes?: number;
  installments?: number;
  cardToken?: string;
  cardPaymentToken?: string;
  split?: Array<{ recipientId: string; amountCents: number }>;
  metadata?: Record<string, unknown>;
}

export interface PspChargeResult {
  ok: boolean;
  pspChargeId: string;
  status: "pending" | "authorized" | "paid" | "failed" | "cancelled" | "refunded" | "expired" | "unknown";
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  barcode?: string;
  digitableLine?: string;
  pdfUrl?: string;
  checkoutUrl?: string;
  cardBrand?: string;
  cardLast4?: string;
  authorizationCode?: string;
  declineReason?: string;
  feeCents?: number;
  netAmountCents?: number;
  expiresAt?: string;
  raw?: Record<string, unknown>;
  error?: string;
}

export interface PspPaymentSnapshot {
  pspChargeId: string;
  status: PspChargeResult["status"];
  amountCents: number;
  feeCents?: number;
  netAmountCents?: number;
  paidAt?: string;
  settledAt?: string;
  method?: PaymentMethod;
  raw?: Record<string, unknown>;
}

export interface PspAdapter {
  key: PspKey;
  createCharge(input: PspChargeInput, creds: PspCredentials, config: Record<string, unknown>): Promise<PspChargeResult>;
  getPayment(pspChargeId: string, creds: PspCredentials, config: Record<string, unknown>): Promise<PspPaymentSnapshot | null>;
  cancel?(pspChargeId: string, creds: PspCredentials, config: Record<string, unknown>): Promise<{ ok: boolean; error?: string }>;
  refund?(pspChargeId: string, amountCents: number | null, creds: PspCredentials, config: Record<string, unknown>): Promise<{ ok: boolean; refundId?: string; error?: string }>;
  verify?(creds: PspCredentials, config: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
}

export const PSP_PROVIDERS: PspMeta[] = [
  {
    key: "mercadopago",
    label: "Mercado Pago",
    description:
      "Provedor já utilizado pelo Connect Finance. PIX, boleto, cartão (Checkout Pro/Bricks), assinatura e estorno. Credenciais atuais continuam valendo.",
    operations: ["create_charge", "get_payment", "cancel", "refund", "pix", "boleto", "card", "subscription", "fees", "webhook"],
    methods: ["pix", "boleto", "card"],
    credentialFields: [{ key: "access_token", label: "Access Token", secret: true }, { key: "webhook_secret", label: "Segredo de assinatura do webhook", secret: true }],
    configFields: [{ key: "collector_id", label: "Collector ID (opcional)", placeholder: "123456789" }],
    docsUrl: "https://www.mercadopago.com.br/developers/pt/reference",
    implemented: true,
  },
  {
    key: "asaas",
    label: "Asaas",
    description: "PIX, boleto, cartão, assinaturas, PIX Automático (quando habilitado na conta) e split nativo.",
    operations: ["create_charge", "get_payment", "cancel", "refund", "pix", "boleto", "card", "subscription", "pix_automatic", "split", "fees", "webhook"],
    methods: ["pix", "boleto", "card", "pix_automatic"],
    credentialFields: [{ key: "api_key", label: "API Key (chave de acesso)", secret: true }, { key: "webhook_secret", label: "Token de autenticação do webhook Asaas", secret: true }],
    configFields: [{ key: "wallet_id", label: "Wallet ID (split, opcional)", placeholder: "" }],
    docsUrl: "https://docs.asaas.com/",
    implemented: true,
  },
  {
    key: "efi",
    label: "Efí Bank (Gerencianet)",
    description: "PIX (cobrança imediata e recorrente), boleto e cartão via API Efí. Requer certificado P12 ou chave Pix.",
    operations: ["create_charge", "get_payment", "cancel", "refund", "pix", "boleto", "card", "pix_automatic", "webhook"],
    methods: ["pix", "boleto", "card", "pix_automatic"],
    credentialFields: [
      { key: "client_id", label: "Client ID", secret: true },
      { key: "client_secret", label: "Client Secret", secret: true },
      { key: "pix_key", label: "Chave Pix (opcional)", secret: false },
      { key: "webhook_secret", label: "Segredo do encaminhador autenticado de notificações", secret: true },
    ],
    configFields: [{ key: "certificate_pem", label: "Certificado P12 em base64 (opcional)", placeholder: "" }],
    docsUrl: "https://dev.efipay.com.br/",
    implemented: true,
  },
  {
    key: "pagbank",
    label: "PagBank",
    description: "PIX, boleto e cartão via API PagBank. Split nativo disponível para contas habilitadas.",
    operations: ["create_charge", "get_payment", "cancel", "refund", "pix", "boleto", "card", "split", "webhook"],
    methods: ["pix", "boleto", "card"],
    credentialFields: [{ key: "token", label: "Token da conta", secret: true }, { key: "webhook_public_key", label: "Chave pública de assinatura do webhook (para x-payload-signature)", secret: false }],
    configFields: [{ key: "public_key", label: "Public Key (checkout, opcional)", placeholder: "" }],
    docsUrl: "https://dev.pagbank.uol.com.br/",
    implemented: true,
  },
  {
    key: "pagarme",
    label: "Pagar.me",
    description:
      "PIX, boleto e cartão via API Pagar.me v5 (Orders). Consulta de status, cancelamento, estorno e verificação de credencial implementados.",
    operations: ["create_charge", "get_payment", "cancel", "refund", "pix", "boleto", "card", "webhook"],
    methods: ["pix", "boleto", "card"],
    credentialFields: [
      { key: "secret_key", label: "Secret Key", secret: true },
      { key: "webhook_secret", label: "Chave de assinatura do webhook (usa Secret Key se vazio)", secret: true },
    ],
    configFields: [],
    docsUrl: "https://docs.pagar.me/",
    implemented: true,
  },
  {
    key: "stripe",
    label: "Stripe",
    description:
      "PIX, boleto e cartão via Payment Intents da Stripe (BRL). Consulta de status, cancelamento, estorno e verificação de credencial implementados.",
    operations: ["create_charge", "get_payment", "cancel", "refund", "pix", "boleto", "card", "webhook"],
    methods: ["pix", "boleto", "card"],
    credentialFields: [
      { key: "secret_key", label: "Secret Key (sk_live_… ou sk_test_…)", secret: true },
      { key: "webhook_secret", label: "Webhook Secret (whsec_…)", secret: true },
    ],
    configFields: [],
    docsUrl: "https://stripe.com/docs/api",
    implemented: true,
  },
];

export function pspMeta(key: string): PspMeta | null {
  return PSP_PROVIDERS.find((p) => p.key === key) ?? null;
}

export function pspSupports(key: string, method: PaymentMethod): boolean {
  const meta = pspMeta(key);
  return Boolean(meta?.implemented && meta.methods.includes(method));
}
