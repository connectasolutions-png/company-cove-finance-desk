import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { addDaysIso, isIsoDate, lastMonths, monthKey, monthLabel, todayIso, type AdvCtx } from "./context";

interface TxRow {
  id: string;
  type: string;
  category: string;
  description: string;
  amount_cents: number;
  status: string;
  occurred_at: string;
  payment_method: string;
  charge_id: string | null;
  payable_id: string | null;
}

interface ChargeRow {
  id: string;
  charge_code: string;
  title: string;
  amount_cents: number;
  paid_amount_cents: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  client_id: string;
  created_at: string;
  cf_clients?: { name?: string } | null;
}

interface PayableRow {
  id: string;
  description: string;
  category: string;
  amount_cents: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  cf_suppliers?: { name?: string } | null;
  cf_cost_centers?: { name?: string } | null;
}

function inRange(dateIso: string | null | undefined, from: string, to: string): boolean {
  if (!dateIso) return false;
  const d = String(dateIso).slice(0, 10);
  return d >= from && d <= to;
}

export function buildCashflowAndDre(params: {
  transactions: TxRow[];
  charges: ChargeRow[];
  payables: PayableRow[];
  from: string;
  to: string;
  months: number;
}) {
  const { transactions, charges, payables, from, to, months } = params;
  const active = transactions.filter((t) => t.status !== "cancelled");

  const realizedIncome = active
    .filter((t) => t.type === "income" && inRange(t.occurred_at, from, to))
    .reduce((s, t) => s + Number(t.amount_cents), 0);
  const realizedExpense = active
    .filter((t) => t.type === "expense" && inRange(t.occurred_at, from, to))
    .reduce((s, t) => s + Number(t.amount_cents), 0);

  const openCharges = charges.filter((c) => c.status === "pending" || c.status === "overdue");
  const forecastIncome = openCharges
    .filter((c) => inRange(c.due_date, from, to))
    .reduce((s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)), 0);
  // Etapa 20 — despesa prevista inclui contas a pagar pendentes E vencidas ainda não pagas.
  const forecastExpense = payables
    .filter((p) => (p.status === "pending" || p.status === "overdue") && inRange(p.due_date, from, to))
    .reduce((s, p) => s + Number(p.amount_cents), 0);

  const allIncome = active.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount_cents), 0);
  const allExpense = active.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount_cents), 0);
  const currentBalance = allIncome - allExpense;

  const keys = lastMonths(months);
  const evolution = keys.map((key) => {
    const monthTx = active.filter((t) => monthKey(String(t.occurred_at)) === key);
    const income = monthTx.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount_cents), 0);
    const expense = monthTx.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount_cents), 0);
    // Etapa 20 — projeção do mês = saldo em aberto com vencimento naquele mês
    // (nunca confundir cobrança emitida com dinheiro recebido).
    const forecastIncomeMonth = charges
      .filter(
        (c) =>
          (c.status === "pending" || c.status === "overdue") &&
          inRange(c.due_date, `${key}-01`, `${key}-31`),
      )
      .reduce((s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)), 0);
    const forecastExpenseMonth = payables
      .filter(
        (p) =>
          (p.status === "pending" || p.status === "overdue") &&
          inRange(p.due_date, `${key}-01`, `${key}-31`),
      )
      .reduce((s, p) => s + Number(p.amount_cents), 0);
    return {
      month: key,
      label: monthLabel(key),
      income_cents: income,
      expense_cents: expense,
      net_cents: income - expense,
      forecast_income_cents: forecastIncomeMonth,
      forecast_expense_cents: forecastExpenseMonth,
    };
  });

  // DRE gerencial simplificada (por competência de caixa no período)
  const incomeByCategory = new Map<string, number>();
  for (const t of active) {
    if (t.type !== "income" || !inRange(t.occurred_at, from, to)) continue;
    incomeByCategory.set(t.category, (incomeByCategory.get(t.category) ?? 0) + Number(t.amount_cents));
  }
  const expenseByCategory = new Map<string, number>();
  for (const t of active) {
    if (t.type !== "expense" || !inRange(t.occurred_at, from, to)) continue;
    expenseByCategory.set(t.category, (expenseByCategory.get(t.category) ?? 0) + Number(t.amount_cents));
  }
  const deductions = active
    .filter(
      (t) =>
        t.type === "expense" &&
        inRange(t.occurred_at, from, to) &&
        /imposto|taxa|tarifa|dedu/i.test(t.category),
    )
    .reduce((s, t) => s + Number(t.amount_cents), 0);
  const grossRevenue = realizedIncome;
  const netRevenue = grossRevenue - deductions;
  const operatingExpenses = realizedExpense - deductions;
  const result = netRevenue - operatingExpenses;

  const dre = {
    gross_revenue_cents: grossRevenue,
    deductions_cents: deductions,
    net_revenue_cents: netRevenue,
    operating_expenses_cents: operatingExpenses,
    result_cents: result,
    margin_pct: netRevenue > 0 ? Math.round((result / netRevenue) * 100) : 0,
    income_lines: [...incomeByCategory.entries()]
      .map(([category, amount_cents]) => ({ category, amount_cents }))
      .sort((a, b) => b.amount_cents - a.amount_cents),
    expense_lines: [...expenseByCategory.entries()]
      .map(([category, amount_cents]) => ({ category, amount_cents }))
      .sort((a, b) => b.amount_cents - a.amount_cents),
    // Etapa 20 — natureza do relatório (não é demonstração contábil/fiscal oficial).
    management_note:
      "DRE gerencial por regime de caixa, calculada a partir dos lançamentos da empresa. Não substitui demonstrações contábeis ou apuração fiscal.",
  };

  return {
    cashflow: {
      from,
      to,
      realized_income_cents: realizedIncome,
      realized_expense_cents: realizedExpense,
      realized_net_cents: realizedIncome - realizedExpense,
      forecast_income_cents: forecastIncome,
      forecast_expense_cents: forecastExpense,
      projected_balance_cents: currentBalance + forecastIncome - forecastExpense,
      current_balance_cents: currentBalance,
      evolution,
    },
    dre,
  };
}

async function loadAll(ctx: AdvCtx) {
  const [txRes, chargesRes, payablesRes] = await Promise.all([
    ctx.admin
      .from("cf_transactions")
      .select(
        "id, type, category, description, amount_cents, status, occurred_at, payment_method, charge_id, payable_id",
      )
      .eq("workspace_id", ctx.auth.workspaceId)
      .order("occurred_at", { ascending: false })
      .limit(2000),
    ctx.admin
      .from("cf_charges")
      .select(
        "id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, paid_at, client_id, created_at, cf_clients(name)",
      )
      .eq("workspace_id", ctx.auth.workspaceId)
      .order("due_date", { ascending: false })
      .limit(1000),
    ctx.admin
      .from("cf_payables")
      .select(
        "id, description, category, amount_cents, due_date, status, paid_at, cf_suppliers(name), cf_cost_centers(name)",
      )
      .eq("workspace_id", ctx.auth.workspaceId)
      .order("due_date", { ascending: false })
      .limit(1000),
  ]);
  return {
    transactions: (txRes.data ?? []) as unknown as TxRow[],
    charges: (chargesRes.data ?? []) as unknown as ChargeRow[],
    payables: (payablesRes.data ?? []) as unknown as PayableRow[],
  };
}

export async function handleFinanceReports(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action } = ctx;

  if (req.method === "GET" && action === "cashflow") {
    assertCan(ctx.access, "finance", "view");
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : todayIso();
    const from = isIsoDate(url.searchParams.get("from"))
      ? String(url.searchParams.get("from"))
      : addDaysIso(to, -89);
    const months = Math.max(3, Math.min(12, Number(url.searchParams.get("months") ?? 6) || 6));
    const data = await loadAll(ctx);
    const built = buildCashflowAndDre({ ...data, from, to, months });
    return jsonResponse(req, { data: built, error: null });
  }

  if (req.method === "GET" && action === "reports") {
    assertCan(ctx.access, "reports", "view");
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : todayIso();
    const from = isIsoDate(url.searchParams.get("from"))
      ? String(url.searchParams.get("from"))
      : addDaysIso(to, -89);
    const data = await loadAll(ctx);
    const built = buildCashflowAndDre({ ...data, from, to, months: 6 });

    const [clientsRes, contractsRes, messagesRes, scheduledRes, subsRes, membersRes] =
      await Promise.all([
        admin
          .from("cf_clients")
          .select("id, name, status, total_billed_cents, total_paid_cents, created_at")
          .eq("workspace_id", auth.workspaceId)
          .limit(1000),
        admin
          .from("cf_contracts")
          .select("id, name, amount_cents, periodicity, status, start_date, end_date, next_billing_date, cf_clients(name)")
          .eq("workspace_id", auth.workspaceId)
          .limit(500),
        admin
          .from("cf_messages")
          .select("id, event_type, status, created_at, charge_id")
          .eq("workspace_id", auth.workspaceId)
          .gte("created_at", `${from}T00:00:00Z`)
          .lte("created_at", `${to}T23:59:59Z`)
          .limit(2000),
        admin
          .from("cf_scheduled_messages")
          .select("id, status, template_key, scheduled_for, sent_at, attempts, last_error")
          .eq("workspace_id", auth.workspaceId)
          .limit(2000),
        admin
          .from("cf_workspace_subscriptions")
          .select("status, starts_at, ends_at, cf_platform_plans(name, slug, billing_type)")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle(),
        admin
          .from("cf_workspace_members")
          .select("id, display_name, email, role, job_role, status, created_at")
          .eq("workspace_id", auth.workspaceId)
          .limit(200),
      ]);

    const charges = data.charges;
    const paidCharges = charges.filter((c) => c.status === "paid" && inRange(c.paid_at, from, to));
    const overdueCharges = charges.filter(
      (c) => (c.status === "overdue" || (c.status === "pending" && c.due_date < todayIso())) && c.due_date <= to,
    );
    const openCharges = charges.filter((c) => c.status === "pending" || c.status === "overdue");
    const totalBilled = charges
      .filter((c) => c.status !== "cancelled")
      .reduce((s, c) => s + Number(c.amount_cents), 0);
    const totalOverdue = overdueCharges.reduce(
      (s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)),
      0,
    );

    const messages = (messagesRes.data ?? []) as Array<Record<string, unknown>>;
    const scheduled = (scheduledRes.data ?? []) as Array<Record<string, unknown>>;
    const sentCount = messages.filter((m) => m.status === "sent").length;
    const failedCount = messages.filter((m) => m.status === "failed").length;
    const ruleStats = new Map<string, { template_key: string; sent: number; failed: number; pending: number; cancelled: number }>();
    for (const s of scheduled) {
      const key = String(s.template_key ?? "—");
      const entry = ruleStats.get(key) ?? { template_key: key, sent: 0, failed: 0, pending: 0, cancelled: 0 };
      const st = String(s.status ?? "pending");
      if (st === "sent") entry.sent += 1;
      else if (st === "failed") entry.failed += 1;
      else if (st === "cancelled" || st === "skipped") entry.cancelled += 1;
      else entry.pending += 1;
      ruleStats.set(key, entry);
    }

    const clients = (clientsRes.data ?? []) as Array<Record<string, unknown>>;
    const contracts = (contractsRes.data ?? []) as Array<Record<string, unknown>>;

    return jsonResponse(req, {
      data: {
        period: { from, to },
        cashflow: built.cashflow,
        dre: built.dre,
        receipts: {
          count: paidCharges.length,
          total_cents: paidCharges.reduce((s, c) => s + Number(c.amount_cents), 0),
          items: paidCharges.slice(0, 200).map((c) => ({
            id: c.id,
            charge_code: c.charge_code,
            client_name: c.cf_clients?.name ?? "",
            amount_cents: c.amount_cents,
            paid_at: c.paid_at,
            due_date: c.due_date,
          })),
        },
        delinquency: {
          overdue_count: overdueCharges.length,
          overdue_cents: totalOverdue,
          delinquency_rate_pct: totalBilled > 0 ? Math.round((totalOverdue / totalBilled) * 1000) / 10 : 0,
          items: overdueCharges.slice(0, 200).map((c) => ({
            id: c.id,
            charge_code: c.charge_code,
            client_name: c.cf_clients?.name ?? "",
            amount_cents: c.amount_cents,
            paid_amount_cents: c.paid_amount_cents,
            due_date: c.due_date,
            status: c.status,
          })),
        },
        charges: {
          total: charges.length,
          open_count: openCharges.length,
          open_cents: openCharges.reduce(
            (s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)),
            0,
          ),
          paid_count: charges.filter((c) => c.status === "paid").length,
          cancelled_count: charges.filter((c) => c.status === "cancelled").length,
          by_status: ["pending", "paid", "overdue", "cancelled", "refunded"].map((st) => ({
            status: st,
            count: charges.filter((c) => c.status === st).length,
            amount_cents: charges
              .filter((c) => c.status === st)
              .reduce((s, c) => s + Number(c.amount_cents), 0),
          })),
        },
        clients: {
          total: clients.length,
          active: clients.filter((c) => c.status === "active").length,
          delinquent: clients.filter((c) => c.status === "delinquent").length,
          inactive: clients.filter((c) => c.status === "inactive").length,
          items: clients.slice(0, 300).map((c) => ({
            id: c.id,
            name: c.name,
            status: c.status,
            total_billed_cents: c.total_billed_cents,
            total_paid_cents: c.total_paid_cents,
            created_at: c.created_at,
          })),
        },
        contracts: {
          total: contracts.length,
          active: contracts.filter((c) => c.status === "active").length,
          mrr_cents: contracts
            .filter((c) => c.status === "active")
            .reduce((s, c) => {
              const mult: Record<string, number> = {
                monthly: 1,
                bimonthly: 0.5,
                quarterly: 1 / 3,
                semiannual: 1 / 6,
                annual: 1 / 12,
              };
              return s + Math.round(Number(c.amount_cents) * (mult[String(c.periodicity)] ?? 1));
            }, 0),
          items: contracts.slice(0, 200).map((c) => ({
            id: c.id,
            name: c.name,
            client_name: (c.cf_clients as { name?: string } | null)?.name ?? "",
            amount_cents: c.amount_cents,
            periodicity: c.periodicity,
            status: c.status,
            next_billing_date: c.next_billing_date,
          })),
        },
        expenses: {
          total_cents: data.payables
            .filter((p) => p.status === "paid" && inRange(p.paid_at, from, to))
            .reduce((s, p) => s + Number(p.amount_cents), 0),
          pending_cents: data.payables
            .filter((p) => p.status === "pending")
            .reduce((s, p) => s + Number(p.amount_cents), 0),
          items: data.payables.slice(0, 300).map((p) => ({
            id: p.id,
            description: p.description,
            category: p.category,
            supplier_name: p.cf_suppliers?.name ?? "",
            cost_center_name: p.cf_cost_centers?.name ?? "",
            amount_cents: p.amount_cents,
            due_date: p.due_date,
            paid_at: p.paid_at,
            status: p.status,
          })),
        },
        collection_ruler: {
          sent: sentCount,
          failed: failedCount,
          success_rate_pct: sentCount + failedCount > 0 ? Math.round((sentCount / (sentCount + failedCount)) * 100) : 0,
          by_template: [...ruleStats.values()].sort((a, b) => b.sent - a.sent),
        },
        messages: {
          sent: sentCount,
          failed: failedCount,
          total: messages.length,
          by_event: [...new Set(messages.map((m) => String(m.event_type ?? "manual")))].map((ev) => ({
            event_type: ev,
            count: messages.filter((m) => String(m.event_type ?? "manual") === ev).length,
          })),
        },
        subscription: {
          status: subsRes.data?.status ?? "trial",
          plan_name:
            ((subsRes.data?.cf_platform_plans as { name?: string } | null)?.name) ?? "Gratuito",
          billing_type:
            ((subsRes.data?.cf_platform_plans as { billing_type?: string } | null)?.billing_type) ??
            "trial",
          starts_at: subsRes.data?.starts_at ?? null,
          ends_at: subsRes.data?.ends_at ?? null,
          members: (membersRes.data ?? []).length,
        },
      },
      error: null,
    });
  }

  if (req.method === "GET" && action === "export") {
    assertCan(ctx.access, "reports", "view");
    const kind = url.searchParams.get("kind") ?? "receipts";
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : todayIso();
    const from = isIsoDate(url.searchParams.get("from"))
      ? String(url.searchParams.get("from"))
      : addDaysIso(to, -89);
    const data = await loadAll(ctx);
    const built = buildCashflowAndDre({ ...data, from, to, months: 6 });
    const rows: Array<Record<string, string | number>> = [];
    if (kind === "receipts") {
      for (const c of data.charges.filter((c) => c.status === "paid" && inRange(c.paid_at, from, to))) {
        rows.push({
          Cobrança: c.charge_code,
          Cliente: c.cf_clients?.name ?? "",
          Descrição: c.title,
          Valor: (Number(c.amount_cents) / 100).toFixed(2).replace(".", ","),
          Vencimento: c.due_date,
          Pago_em: c.paid_at ? String(c.paid_at).slice(0, 10) : "",
        });
      }
    } else if (kind === "delinquency") {
      for (const c of data.charges.filter(
        (c) => (c.status === "overdue" || (c.status === "pending" && c.due_date < todayIso())) && c.due_date <= to,
      )) {
        rows.push({
          Cobrança: c.charge_code,
          Cliente: c.cf_clients?.name ?? "",
          Valor: (Number(c.amount_cents) / 100).toFixed(2).replace(".", ","),
          Em_aberto: (
            Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)) / 100
          )
            .toFixed(2)
            .replace(".", ","),
          Vencimento: c.due_date,
          Situação: c.status,
        });
      }
    } else if (kind === "expenses") {
      for (const p of data.payables) {
        rows.push({
          Descrição: p.description,
          Categoria: p.category,
          Fornecedor: p.cf_suppliers?.name ?? "",
          Centro_de_custo: p.cf_cost_centers?.name ?? "",
          Valor: (Number(p.amount_cents) / 100).toFixed(2).replace(".", ","),
          Vencimento: p.due_date,
          Pago_em: p.paid_at ?? "",
          Situação: p.status,
        });
      }
    } else if (kind === "cashflow") {
      for (const m of built.cashflow.evolution) {
        rows.push({
          Mês: m.label,
          Entradas: (m.income_cents / 100).toFixed(2).replace(".", ","),
          Saídas: (m.expense_cents / 100).toFixed(2).replace(".", ","),
          Resultado: (m.net_cents / 100).toFixed(2).replace(".", ","),
        });
      }
    } else if (kind === "dre") {
      rows.push({
        Linha: "Receita bruta",
        Valor: (built.dre.gross_revenue_cents / 100).toFixed(2).replace(".", ","),
      });
      rows.push({
        Linha: "(-) Deduções",
        Valor: (built.dre.deductions_cents / 100).toFixed(2).replace(".", ","),
      });
      rows.push({
        Linha: "= Receita líquida",
        Valor: (built.dre.net_revenue_cents / 100).toFixed(2).replace(".", ","),
      });
      rows.push({
        Linha: "(-) Despesas operacionais",
        Valor: (built.dre.operating_expenses_cents / 100).toFixed(2).replace(".", ","),
      });
      rows.push({
        Linha: "= Resultado gerencial",
        Valor: (built.dre.result_cents / 100).toFixed(2).replace(".", ","),
      });
    } else {
      throw new ResponseError("Tipo de relatório inválido.", 400);
    }
    return jsonResponse(req, { data: { kind, from, to, rows }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Relatório não encontrado." }, 404);
}
