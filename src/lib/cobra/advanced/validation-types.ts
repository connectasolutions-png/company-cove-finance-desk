/**
 * Etapa 39 — Validação de produção e testes controlados.
 * Tipos e utilitários puros compartilhados entre servidor e interface.
 */

export type ValidationStatus =
  | "approved"
  | "reproved"
  | "partial"
  | "external_pending"
  | "not_tested";

export interface ValidationItem {
  key: string;
  area: string;
  label: string;
  status: ValidationStatus;
  blocking: boolean;
  detail: string;
  evidence: Record<string, unknown>;
}

export const VALIDATION_STATUS_LABEL: Record<ValidationStatus, string> = {
  approved: "Aprovado",
  reproved: "Reprovado",
  partial: "Parcial",
  external_pending: "Pendente externo",
  not_tested: "Não testado",
};

const WEIGHT: Record<ValidationStatus, number> = {
  approved: 0,
  not_tested: 1,
  external_pending: 2,
  partial: 3,
  reproved: 4,
};

/** Estado mais grave de uma lista (reprovado > parcial > pendente externo > não testado > aprovado). */
export function worstValidationStatus(list: ValidationStatus[]): ValidationStatus {
  let worst: ValidationStatus = "approved";
  for (const s of list) {
    if (WEIGHT[s] > WEIGHT[worst]) worst = s;
  }
  return worst;
}

export function isValidationStatus(value: unknown): value is ValidationStatus {
  return (
    value === "approved" ||
    value === "reproved" ||
    value === "partial" ||
    value === "external_pending" ||
    value === "not_tested"
  );
}
