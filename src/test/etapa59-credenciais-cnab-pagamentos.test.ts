import { describe, expect, it } from "vitest";
import { extractIdentifiers, parseCnab } from "@/lib/cobra/advanced/bank/parsers";
import { matchKind, suggestMatches, summarizeDivergences } from "@/lib/cobra/advanced/bank/reconcile";
import { CATEGORY_LABEL, INTEGRATION_SPECS, specByKey } from "@/lib/cobra/advanced/integrations/catalog";
import { fieldsForProvider } from "@/lib/cobra/advanced/integrations/credential-fields";
import { PAYMENT_RESOURCES } from "@/lib/cobra/advanced/payments/resources";

describe("Etapa 59 — identificadores de lançamentos bancários", () => {
  it("extrai end-to-end PIX, nosso número, código de barras e referência", () => {
    const ids = extractIdentifiers(
      "PIX RECEBIDO E2E:E1234567820260305123456789012345 NOSSO NUMERO:00012345 COBRANCA:CF-001 34191090080000000000000000000000000000000000000",
    );
    expect(ids.end_to_end_id).toContain("E12345678");
    expect(ids.nosso_numero).toBe("00012345");
    expect(ids.charge_reference).toBe("CF-001");
    expect(ids.barcode.length).toBeGreaterThanOrEqual(44);
  });

  it("não inventa identificadores quando o texto não os contém", () => {
    const ids = extractIdentifiers("TARIFA BANCARIA");
    expect(ids.end_to_end_id).toBe("");
    expect(ids.nosso_numero).toBe("");
    expect(ids.barcode).toBe("");
  });

  it("CNAB 240 com identificador da cobrança pontua como correspondência exata", () => {
    const line = Array(240).fill(" ");
    line[0] = "0";
    line[13] = "E";
    const put = (start: number, value: string) => {
      for (let i = 0; i < value.length; i++) line[start + i] = value[i]!;
    };
    put(143, "05032026");
    put(151, "C");
    put(152, "000000000125000");
    put(167, "00012345");
    put(187, "PIX RECEBIDO COBRANCA CF-001");
    const res = parseCnab(line.join(""));
    expect(res.movements).toHaveLength(1);
    expect(res.movements[0]!.charge_reference).toBe("CF-001");
    const charge = {
      id: "c1",
      charge_code: "CF-001",
      title: "Mensalidade",
      amount_cents: 125000,
      paid_amount_cents: 0,
      due_date: "2026-03-05",
      status: "pending",
      client_name: "Joao da Silva",
      client_document: "",
    };
    const m = {
      id: "m1",
      movement_date: res.movements[0]!.date,
      amount_cents: res.movements[0]!.amount_cents,
      direction: res.movements[0]!.direction,
      description: res.movements[0]!.description,
      document: "",
      kind: res.movements[0]!.kind,
      charge_reference: res.movements[0]!.charge_reference,
    };
    expect(matchKind(m, charge)).toBe("exact");
  });
});

describe("Etapa 59 — ambiguidade e divergências na conciliação", () => {
  const base = {
    movement_date: "2026-03-05",
    amount_cents: 125000,
    direction: "credit" as const,
    description: "PIX RECEBIDO",
    document: "",
    kind: "pix",
  };
  const chargeA = {
    id: "a",
    charge_code: "CF-100",
    title: "A",
    amount_cents: 125000,
    paid_amount_cents: 0,
    due_date: "2026-03-05",
    status: "pending",
    client_name: "Cliente Um",
    client_document: "",
  };
  const chargeB = { ...chargeA, id: "b", charge_code: "CF-200", title: "B" };

  it("não concilia automaticamente quando duas cobranças empatam", () => {
    const suggestions = suggestMatches([{ ...base, id: "m1" }], [chargeA, chargeB]);
    expect(suggestions).toHaveLength(0);
  });

  it("concilia quando há apenas uma cobrança compatível", () => {
    const suggestions = suggestMatches([{ ...base, id: "m1" }], [chargeA]);
    expect(suggestions).toHaveLength(1);
  });

  it("resume divergências por tipo", () => {
    const summary = summarizeDivergences(
      [
        { id: "1", status: "duplicate", direction: "credit", kind: "pix", amount_cents: 100 },
        { id: "2", status: "divergent", direction: "credit", kind: "pix", amount_cents: 100 },
        { id: "3", status: "unidentified", direction: "credit", kind: "pix", amount_cents: 100 },
        { id: "4", status: "pending", direction: "credit", kind: "pix", amount_cents: 100 },
        { id: "5", status: "pending", direction: "debit", kind: "fee", amount_cents: 10 },
        { id: "6", status: "pending", direction: "debit", kind: "refund", amount_cents: 50 },
        { id: "7", status: "auto_matched", direction: "credit", kind: "pix", amount_cents: 100 },
      ],
      [{ id: "c1", amount_cents: 1000, paid_amount_cents: 400, status: "pending" }],
    );
    expect(summary.duplicate_receipts).toBe(1);
    expect(summary.divergent_values).toBe(1);
    expect(summary.unidentified).toBe(1);
    expect(summary.unmatched_payments).toBe(1);
    expect(summary.fees).toBe(1);
    expect(summary.refunds).toBe(1);
    expect(summary.already_reconciled).toBe(1);
    expect(summary.partial_payments).toBe(1);
  });
});

describe("Etapa 59 — catálogo de credenciais e homologação de pagamentos", () => {
  it("inclui a categoria de inteligência artificial no catálogo", () => {
    expect(CATEGORY_LABEL.ia).toBe("Inteligência artificial");
    expect(specByKey("openai")?.category).toBe("ia");
    expect(specByKey("gemini")?.source).toBe("ai");
    expect(specByKey("anthropic")?.category).toBe("ia");
  });

  it("todo provedor do catálogo possui campos de credencial definidos", () => {
    for (const spec of INTEGRATION_SPECS) {
      const fields = fieldsForProvider(spec.key);
      expect(fields, `campos ausentes para ${spec.key}`).not.toBeNull();
      expect(fields!.environmentOptions.length).toBeGreaterThan(0);
    }
  });

  it("define os recursos de pagamento homologáveis", () => {
    const keys = PAYMENT_RESOURCES.map((r) => r.key);
    expect(keys).toContain("pix");
    expect(keys).toContain("boleto");
    expect(keys).toContain("card");
    expect(keys).toContain("pix_automatic");
    expect(keys).toContain("split");
    expect(keys).toContain("refund");
    expect(keys).toContain("webhook");
  });
});
