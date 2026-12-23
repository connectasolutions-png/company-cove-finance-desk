import { describe, it, expect } from "vitest";
import { PORTAL_RATE_RULES, clientIpFromRequest } from "@/lib/cobra/portal-guard.server";
import { normalizePortalSettings, describePortalRequest, type PortalRequestRow } from "@/lib/cobra/portal-requests.server";
import { computeChargeAmounts } from "@/utils/chargeCalc";

describe("Etapa 21 — Portal do Cliente e operação de cobrança", () => {
  it("define limites de rate limiting para todas as ações sensíveis do portal", () => {
    for (const key of [
      "view",
      "generate-pix",
      "verify-pix",
      "create-request",
      "upload-receipt",
      "upload-request-attachment",
      "request-support",
      "invalid_token",
    ]) {
      const rule = PORTAL_RATE_RULES[key];
      expect(rule).toBeTruthy();
      expect(rule!.limit).toBeGreaterThan(0);
      expect(rule!.windowSeconds).toBeGreaterThan(0);
    }
  });

  it("extrai o IP do cliente do cabeçalho x-forwarded-for", () => {
    const req = new Request("https://app.example/api/public/cf-portal", {
      headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
    });
    expect(clientIpFromRequest(req)).toBe("203.0.113.9");
    expect(clientIpFromRequest(new Request("https://app.example/"))).toBe("unknown");
  });

  it("normaliza as regras de autoatendimento dentro dos limites permitidos", () => {
    const s = normalizePortalSettings({ max_discount_pct: 500, max_installments: 99 });
    expect(s.max_discount_pct).toBe(100);
    expect(s.max_installments).toBe(24);
    const off = normalizePortalSettings({ allow_discount_requests: false, allow_attachment: false });
    expect(off.allow_discount_requests).toBe(false);
    expect(off.allow_attachment).toBe(false);
  });

  it("descreve a solicitação do cliente com os valores pedidos", () => {
    const row = {
      requested_discount_cents: 5000,
      requested_installments: 3,
      requested_due_date: "2026-12-10",
    } as PortalRequestRow;
    const text = describePortalRequest(row);
    expect(text).toContain("desconto");
    expect(text).toContain("3x");
    expect(text).toContain("10/12/2026");
  });

  it("calcula encargos e desconto pontual em centavos inteiros para exibir no portal", () => {
    const r = computeChargeAmounts(
      {
        amount_cents: 10000,
        paid_amount_cents: 0,
        due_date: "2026-01-01",
        status: "pending",
        fine_pct: 2,
        interest_pct_month: 1,
        discount_pct: 5,
        discount_until: "2026-01-10",
      },
      "2026-01-11",
    );
    expect(r.fine_cents).toBe(200);
    expect(r.interest_cents).toBeGreaterThan(0);
    expect(r.discount_applied).toBe(false);
    expect(r.total_due_cents).toBe(10000 + r.fine_cents + r.interest_cents);
  });
});
