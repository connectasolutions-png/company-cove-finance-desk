import { describe, expect, it } from "vitest";
import {
  classifyMovement,
  movementFingerprint,
  parseAmountToCents,
  parseCnab,
  parseCsv,
  parseDateToIso,
  parseOfx,
  parseStatement,
} from "@/lib/cobra/advanced/bank/parsers";
import { detectDuplicates, scoreMatch, suggestMatches } from "@/lib/cobra/advanced/bank/reconcile";
import { shouldAutoIssue } from "@/lib/cobra/advanced/fiscal/server";

describe("Fase 55 — parsers de extrato bancário", () => {
  it("converte valores em centavos nos formatos brasileiro e internacional", () => {
    expect(parseAmountToCents("1.234,56")).toBe(123456);
    expect(parseAmountToCents("1234.56")).toBe(123456);
    expect(parseAmountToCents("-45,90")).toBe(-4590);
    expect(parseAmountToCents("(10,00)")).toBe(-1000);
    expect(parseAmountToCents("abc")).toBeNull();
  });

  it("normaliza datas em vários formatos", () => {
    expect(parseDateToIso("05/03/2026")).toBe("2026-03-05");
    expect(parseDateToIso("2026-03-05")).toBe("2026-03-05");
    expect(parseDateToIso("05032026")).toBe("2026-03-05");
    expect(parseDateToIso("31/02/2026")).toBeNull();
  });

  it("classifica a natureza da movimentação", () => {
    expect(classifyMovement("PIX RECEBIDO JOAO", "credit")).toBe("pix");
    expect(classifyMovement("TARIFA CESTA", "debit")).toBe("fee");
    expect(classifyMovement("ESTORNO PIX", "credit")).toBe("refund");
    expect(classifyMovement("TED RECEBIDA", "credit")).toBe("transfer");
  });

  it("importa CSV com cabeçalho reconhecido e ignora linhas inválidas", () => {
    const csv = [
      "Data;Valor;Descrição;Documento;Identificador",
      "05/03/2026;1.250,00;PIX RECEBIDO CLIENTE A;12345678901;ID1",
      "06/03/2026;-45,90;TARIFA BANCARIA;;ID2",
      "data-invalida;100,00;Linha ruim;;ID3",
    ].join("\n");
    const res = parseCsv(csv);
    expect(res.movements).toHaveLength(2);
    expect(res.errors).toHaveLength(1);
    expect(res.movements[0]!.direction).toBe("credit");
    expect(res.movements[0]!.amount_cents).toBe(125000);
    expect(res.movements[1]!.direction).toBe("debit");
    expect(res.movements[1]!.kind).toBe("fee");
  });

  it("importa CSV posicional sem cabeçalho", () => {
    const res = parseCsv("05/03/2026;250,00;PIX RECEBIDO;123;ID9;REF9;1000,00");
    expect(res.movements).toHaveLength(1);
    expect(res.movements[0]!.balance_after_cents).toBe(100000);
    expect(res.errors.some((e) => e.includes("posicional"))).toBe(true);
  });

  it("importa OFX com STMTTRN", () => {
    const ofx = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260305<TRNAMT>1250.00<FITID>ABC123<NAME>PIX RECEBIDO<MEMO>Cliente A</STMTTRN>
<STMTTRN><TRNTYPE>FEE<DTPOSTED>20260306<TRNAMT>-45.90<FITID>ABC124<MEMO>TARIFA</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const res = parseOfx(ofx);
    expect(res.movements).toHaveLength(2);
    expect(res.movements[0]!.external_id).toBe("ABC123");
    expect(res.movements[0]!.direction).toBe("credit");
    expect(res.movements[1]!.kind).toBe("fee");
  });

  it("importa CNAB 240 segmento E", () => {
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
    put(187, "PIX RECEBIDO CLIENTE A");
    put(217, "000000000500000");
    const res = parseCnab(line.join(""));
    expect(res.layout).toBe("cnab240");
    expect(res.movements).toHaveLength(1);
    expect(res.movements[0]!.amount_cents).toBe(125000);
    expect(res.movements[0]!.direction).toBe("credit");
    expect(res.movements[0]!.balance_after_cents).toBe(500000);
  });

  it("detecta o formato automaticamente", () => {
    expect(parseStatement("<OFX><STMTTRN></STMTTRN></OFX>").format).toBe("ofx");
    expect(parseStatement("Data;Valor;Descrição\n05/03/2026;10,00;PIX").format).toBe("csv");
  });

  it("gera impressão digital estável para evitar duplicidade", () => {
    const m = {
      external_id: "ID1",
      date: "2026-03-05",
      amount_cents: 125000,
      direction: "credit" as const,
      description: "PIX RECEBIDO",
      document: "",
      bank_reference: "",
      balance_after_cents: null,
      kind: "pix" as const,
      raw: {},
    };
    expect(movementFingerprint("acc1", m)).toBe(movementFingerprint("acc1", { ...m }));
    expect(movementFingerprint("acc1", m)).not.toBe(movementFingerprint("acc2", m));
  });
});

describe("Fase 55 — conciliação bancária", () => {
  const charge = {
    id: "c1",
    charge_code: "CF-001",
    title: "Mensalidade",
    amount_cents: 125000,
    paid_amount_cents: 0,
    due_date: "2026-03-05",
    status: "pending",
    client_name: "Joao da Silva",
    client_document: "12345678901",
  };

  it("não concilia débito com cobrança", () => {
    const res = scoreMatch(
      { id: "m1", movement_date: "2026-03-05", amount_cents: 125000, direction: "debit", description: "PIX", document: "", kind: "pix" },
      charge,
    );
    expect(res.confidence).toBe(0);
  });

  it("não concilia valor divergente", () => {
    const res = scoreMatch(
      { id: "m1", movement_date: "2026-03-05", amount_cents: 100000, direction: "credit", description: "PIX", document: "", kind: "pix" },
      charge,
    );
    expect(res.confidence).toBe(0);
  });

  it("concilia automaticamente com valor exato, data próxima e nome do cliente", () => {
    const res = scoreMatch(
      { id: "m1", movement_date: "2026-03-05", amount_cents: 125000, direction: "credit", description: "PIX RECEBIDO JOAO DA SILVA", document: "", kind: "pix" },
      charge,
    );
    expect(res.confidence).toBeGreaterThanOrEqual(70);
    const suggestions = suggestMatches(
      [{ id: "m1", movement_date: "2026-03-05", amount_cents: 125000, direction: "credit", description: "PIX RECEBIDO JOAO DA SILVA", document: "", kind: "pix" }],
      [charge],
    );
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]!.charge_id).toBe("c1");
  });

  it("não reutiliza a mesma cobrança em duas movimentações", () => {
    const movements = [
      { id: "m1", movement_date: "2026-03-05", amount_cents: 125000, direction: "credit" as const, description: "PIX JOAO DA SILVA", document: "", kind: "pix" },
      { id: "m2", movement_date: "2026-03-05", amount_cents: 125000, direction: "credit" as const, description: "PIX JOAO DA SILVA", document: "", kind: "pix" },
    ];
    const suggestions = suggestMatches(movements, [charge]);
    expect(suggestions).toHaveLength(1);
  });

  it("detecta duplicidades no extrato", () => {
    const dupes = detectDuplicates([
      { id: "m1", movement_date: "2026-03-05", amount_cents: 1000, direction: "credit", description: "PIX" },
      { id: "m2", movement_date: "2026-03-05", amount_cents: 1000, direction: "credit", description: "PIX" },
    ]);
    expect(dupes).toEqual(["m2"]);
  });
});

describe("Fase 55 — regra de emissão fiscal automática", () => {
  const base = {
    auto_issue_enabled: true,
    cnpj: "12345678000199",
    codigo_servico: "01.07",
    natureza_operacao: "Prestação de serviços",
    auto_issue_rules: { min_amount_cents: 5000, require_client_document: true },
  };

  it("bloqueia quando a empresa não habilitou emissão automática", () => {
    expect(shouldAutoIssue({ ...base, auto_issue_enabled: false }, { amount_cents: 10000, client_document: "12345678901", client_name: "A" }).allowed).toBe(false);
  });

  it("bloqueia abaixo do valor mínimo", () => {
    expect(shouldAutoIssue(base, { amount_cents: 1000, client_document: "12345678901", client_name: "A" }).allowed).toBe(false);
  });

  it("bloqueia cliente sem documento válido", () => {
    expect(shouldAutoIssue(base, { amount_cents: 10000, client_document: "", client_name: "A" }).allowed).toBe(false);
  });

  it("permite quando todas as regras são atendidas", () => {
    expect(shouldAutoIssue(base, { amount_cents: 10000, client_document: "12345678901", client_name: "A" }).allowed).toBe(true);
  });
});
