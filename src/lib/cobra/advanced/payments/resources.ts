/**
 * Etapa 59 — Recursos de pagamento homologáveis (módulo puro, seguro para testes e frontend).
 */
import type { PspMeta } from "../../psp/types";

export const PAYMENT_RESOURCES = [
  { key: "pix", label: "PIX (QR Code e Copia e Cola)", op: "pix" },
  { key: "boleto", label: "Boleto bancário", op: "boleto" },
  { key: "card", label: "Cartão de crédito", op: "card" },
  { key: "pix_automatic", label: "PIX Automático", op: "pix_automatic" },
  { key: "split", label: "Split de pagamento", op: "split" },
  { key: "refund", label: "Estorno total/parcial", op: "refund" },
  { key: "webhook", label: "Webhook e validação de assinatura", op: "webhook" },
  { key: "subscription", label: "Recorrência/assinatura", op: "subscription" },
] as const;

export type PaymentResourceKey = (typeof PAYMENT_RESOURCES)[number]["key"];

export function implementedFor(meta: PspMeta, resource: PaymentResourceKey): boolean {
  if (!meta.implemented) return false;
  const def = PAYMENT_RESOURCES.find((r) => r.key === resource);
  if (!def) return false;
  if (resource === "pix" || resource === "boleto" || resource === "card") return meta.methods.includes(resource);
  return meta.operations.includes(def.op as never);
}
