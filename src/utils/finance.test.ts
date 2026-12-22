import { test } from "vitest";
import assert from "node:assert/strict";
import {
  buildTransactionsCsv,
  computeCategoryBreakdown,
  computeDashboardMetrics,
  computeMonthlyCashflow,
} from "./finance";
import type { Charge, FinancialTransaction, Lead } from "../types";

const sampleCharges: Charge[] = [
  {
    id: "c1",
    workspace_id: "w1",
    client_id: "cl1",
    charge_code: "CF-10001",
    title: "Mensalidade",
    description: "",
    amount_cents: 50000,
    due_date: "2026-11-10",
    status: "paid",
    payment_method: "pix",
    installment_number: 1,
    installment_total: 1,
    mp_payment_id: "mp1",
    mp_external_reference: "cf_c1",
    mp_status_detail: "accredited",
    mp_last_checked_at: null,
    pix_qr_code: "",
    pix_qr_code_base64: "",
    pix_ticket_url: "",
    pix_expires_at: null,
    paid_at: "2026-11-10T10:00:00Z",
    whatsapp_sent_at: null,
    whatsapp_send_count: 1,
    auto_send_whatsapp: true,
    attachment_url: "",
    notes: "",
    created_at: "2026-11-01T10:00:00Z",
  },
  {
    id: "c2",
    workspace_id: "w1",
    client_id: "cl1",
    charge_code: "CF-10002",
    title: "Consultoria",
    description: "",
    amount_cents: 30000,
    due_date: "2026-11-20",
    status: "pending",
    payment_method: "pix",
    installment_number: 1,
    installment_total: 1,
    mp_payment_id: null,
    mp_external_reference: null,
    mp_status_detail: null,
    mp_last_checked_at: null,
    pix_qr_code: "",
    pix_qr_code_base64: "",
    pix_ticket_url: "",
    pix_expires_at: null,
    paid_at: null,
    whatsapp_sent_at: null,
    whatsapp_send_count: 0,
    auto_send_whatsapp: true,
    attachment_url: "",
    notes: "",
    created_at: "2026-11-10T10:00:00Z",
  },
];

const sampleTx: FinancialTransaction[] = [
  {
    id: "t1",
    workspace_id: "w1",
    charge_id: "c1",
    client_id: "cl1",
    type: "income",
    category: "Cobrança PIX",
    description: "Mensalidade",
    amount_cents: 50000,
    status: "confirmed",
    occurred_at: "2026-11-10",
    payment_method: "pix",
    attachment_url: "",
    notes: "",
    created_at: "2026-11-10T10:00:00Z",
  },
  {
    id: "t2",
    workspace_id: "w1",
    charge_id: null,
    client_id: null,
    type: "expense",
    category: "Infraestrutura",
    description: "Servidor Cloud",
    amount_cents: 15000,
    status: "confirmed",
    occurred_at: "2026-11-12",
    payment_method: "cartao",
    attachment_url: "",
    notes: "",
    created_at: "2026-11-12T10:00:00Z",
  },
];

const sampleLeads: Lead[] = [
  {
    id: "l1",
    workspace_id: "w1",
    client_id: null,
    name: "Lucas",
    company: "Studio",
    email: "",
    phone_raw: "11999991234",
    phone_sanitized: "5511999991234",
    stage: "proposta",
    estimated_value_cents: 120000,
    source: "whatsapp_ia",
    temperature: "quente",
    next_follow_up: null,
    notes: "",
    created_at: "2026-11-15T10:00:00Z",
  },
];

test("computeDashboardMetrics computes overdue, conversion rate, net balance, and pipeline", () => {
  const m = computeDashboardMetrics({
    charges: sampleCharges,
    transactions: sampleTx,
    leads: sampleLeads,
    todayIso: "2026-11-26",
  });
  assert.equal(m.receivedCents, 50000);
  assert.equal(m.overdueCents, 30000);
  assert.equal(m.overdueCount, 1);
  assert.equal(m.pixConversionRate, 50);
  assert.equal(m.netBalanceCents, 35000);
  assert.equal(m.pipelineValueCents, 120000);
});

test("computeMonthlyCashflow and computeCategoryBreakdown aggregate accurately", () => {
  const cashflow = computeMonthlyCashflow(sampleTx, 3, new Date("2026-11-26T12:00:00Z"));
  assert.equal(cashflow.length, 3);
  const nov = cashflow[2];
  assert.equal(nov.monthKey, "2026-11");
  assert.equal(nov.incomeCents, 50000);
  assert.equal(nov.expenseCents, 15000);
  assert.equal(nov.netCents, 35000);

  const cats = computeCategoryBreakdown(sampleTx, "expense");
  assert.equal(cats[0].category, "Infraestrutura");
  assert.equal(cats[0].percent, 100);
});

test("buildTransactionsCsv exports semicolon-delimited Brazilian CSV", () => {
  const csv = buildTransactionsCsv(sampleTx);
  assert.ok(csv.includes('"500,00"'));
  assert.ok(csv.includes('"Infraestrutura"'));
});
