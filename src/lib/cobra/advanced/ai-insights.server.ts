import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { decryptSecret } from "../crypto.server";
import { ResponseError } from "../supabase.server";
import { formatCurrencyBRL } from "../validators.server";
import { addDaysIso, isIsoDate, lastMonths, monthKey, monthLabel, todayIso, type AdvCtx } from "./context";

interface Insight {
  kind: string;
  title: string;
  severity: "info" | "warn" | "critical" | "good";
  summary: string;
  evidence: Array<Record<string, unknown>>;
  recommendation: string;
}

function daysLate(dueDate: string, paidAt: string | null): number {
  if (!paidAt) return 0;
  const a = new Date(`${dueDate.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${paidAt.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

export async function handleAiInsights(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;

  if (req.method === "GET" && action === "history") {
    assertCan(ctx.access, "ai", "view");
    const { data } = await admin
      .from("cf_ai_insights")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(40);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET") {
    assertCan(ctx.access, "ai", "view");
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : todayIso();
    const from = isIsoDate(url.searchParams.get("from"))
      ? String(url.searchParams.get("from"))
      : addDaysIso(to, -89);
    const today = todayIso();

    const [chargesRes, messagesRes, scheduledRes, txRes, clientsRes] = await Promise.all([
      admin
        .from("cf_charges")
        .select("id, charge_code, amount_cents, paid_amount_cents, due_date, status, paid_at, client_id, created_at, cf_clients(name)")
        .eq("workspace_id", auth.workspaceId)
        .order("due_date", { ascending: false })
        .limit(1500),
      admin
        .from("cf_messages")
        .select("id, charge_id, status, created_at, event_type")
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: false })
        .limit(1500),
      admin
        .from("cf_scheduled_messages")
        .select("id, charge_id, template_key, status, scheduled_for, sent_at, attempts")
        .eq("workspace_id", auth.workspaceId)
        .limit(1500),
      admin
        .from("cf_transactions")
        .select("id, type, amount_cents, occurred_at, status, category")
        .eq("workspace_id", auth.workspaceId)
        .eq("type", "income")
        .neq("status", "cancelled")
        .order("occurred_at", { ascending: false })
        .limit(2000),
      admin
        .from("cf_clients")
        .select("id, name, status")
        .eq("workspace_id", auth.workspaceId)
        .limit(1000),
    ]);

    const charges = (chargesRes.data ?? []) as Array<Record<string, unknown>>;
    const messages = (messagesRes.data ?? []) as Array<Record<string, unknown>>;
    const scheduled = (scheduledRes.data ?? []) as Array<Record<string, unknown>>;
    const transactions = (txRes.data ?? []) as Array<Record<string, unknown>>;
    const clients = (clientsRes.data ?? []) as Array<Record<string, unknown>>;

    const insights: Insight[] = [];

    // 1. Padrões de inadimplência por faixa de atraso
    const overdue = charges.filter(
      (c) => (c.status === "overdue" || c.status === "pending") && String(c.due_date) < today,
    );
    const buckets = [
      { label: "1 a 7 dias", min: 1, max: 7 },
      { label: "8 a 15 dias", min: 8, max: 15 },
      { label: "16 a 30 dias", min: 16, max: 30 },
      { label: "31 a 60 dias", min: 31, max: 60 },
      { label: "mais de 60 dias", min: 61, max: 9999 },
    ];
    const bucketStats = buckets.map((b) => {
      const items = overdue.filter((c) => {
        const d = Math.round(
          (new Date(`${today}T12:00:00Z`).getTime() -
            new Date(`${String(c.due_date).slice(0, 10)}T12:00:00Z`).getTime()) /
            86400000,
        );
        return d >= b.min && d <= b.max;
      });
      return {
        faixa: b.label,
        cobrancas: items.length,
        valor_em_aberto_cents: items.reduce(
          (s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)),
          0,
        ),
      };
    });
    const worstBucket = [...bucketStats].sort((a, b) => b.valor_em_aberto_cents - a.valor_em_aberto_cents)[0];
    if (overdue.length > 0 && worstBucket) {
      insights.push({
        kind: "delinquency_pattern",
        title: "Concentração da inadimplência por tempo de atraso",
        severity: worstBucket.valor_em_aberto_cents > 0 ? "warn" : "info",
        summary: `Há ${overdue.length} cobrança(s) vencida(s) somando ${formatCurrencyBRL(overdue.reduce((s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)), 0))}. A maior concentração está na faixa "${worstBucket.faixa}" (${worstBucket.cobrancas} cobrança(s)).`,
        evidence: bucketStats,
        recommendation:
          "Priorize acordos nas faixas de maior valor em aberto e reforce a régua de lembretes nos primeiros 7 dias de atraso, quando a chance de recuperação é maior.",
      });
    }

    // 2. Clientes com maior probabilidade de atraso (histórico real)
    const byClient = new Map<string, { name: string; total: number; late: number; lateDays: number; open: number }>();
    for (const c of charges) {
      const cid = String(c.client_id ?? "");
      if (!cid) continue;
      const entry =
        byClient.get(cid) ??
        {
          name: (c.cf_clients as { name?: string } | null)?.name ?? "Cliente",
          total: 0,
          late: 0,
          lateDays: 0,
          open: 0,
        };
      entry.total += 1;
      if (c.status === "paid" && c.paid_at) {
        const late = daysLate(String(c.due_date), String(c.paid_at));
        if (late > 0) {
          entry.late += 1;
          entry.lateDays += late;
        }
      } else if (c.status === "overdue" || (c.status === "pending" && String(c.due_date) < today)) {
        entry.late += 1;
        entry.open += Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0));
      }
      byClient.set(cid, entry);
    }
    const riskRanking = [...byClient.entries()]
      .filter(([, v]) => v.total >= 2)
      .map(([cid, v]) => ({
        client_id: cid,
        client_name: v.name,
        cobrancas: v.total,
        atrasos: v.late,
        media_dias_atraso: v.late > 0 ? Math.round(v.lateDays / Math.max(1, v.late)) : 0,
        em_aberto_cents: v.open,
        risco_pct: Math.min(100, Math.round((v.late / v.total) * 100)),
      }))
      .sort((a, b) => b.risco_pct - a.risco_pct || b.em_aberto_cents - a.em_aberto_cents)
      .slice(0, 10);
    if (riskRanking.length > 0) {
      insights.push({
        kind: "delay_risk",
        title: "Clientes com maior probabilidade de atraso",
        severity: riskRanking[0] && riskRanking[0].risco_pct >= 50 ? "warn" : "info",
        summary: `Com base no histórico de ${charges.length} cobrança(s), ${riskRanking.filter((r) => r.risco_pct >= 50).length} cliente(s) atrasaram em metade ou mais das cobranças.`,
        evidence: riskRanking,
        recommendation:
          "Para clientes com risco acima de 50%, antecipe o lembrete para 5 dias antes do vencimento e considere oferecer Pix com desconto condicionado à aprovação humana.",
      });
    }

    // 3. Melhores horários para envio (correlação entre horário da mensagem e pagamento em até 7 dias)
    const paidByCharge = new Map<string, string>();
    for (const c of charges) {
      if (c.status === "paid" && c.paid_at) paidByCharge.set(String(c.id), String(c.paid_at));
    }
    const hourStats = new Map<number, { sent: number; paid: number }>();
    for (const m of messages) {
      if (m.status !== "sent") continue;
      const hour = new Date(String(m.created_at)).getUTCHours() - 3; // Brasília (UTC-3)
      const h = ((hour % 24) + 24) % 24;
      const entry = hourStats.get(h) ?? { sent: 0, paid: 0 };
      entry.sent += 1;
      const paidAt = paidByCharge.get(String(m.charge_id ?? ""));
      if (paidAt) {
        const diff =
          (new Date(paidAt).getTime() - new Date(String(m.created_at)).getTime()) / 86400000;
        if (diff >= 0 && diff <= 7) entry.paid += 1;
      }
      hourStats.set(h, entry);
    }
    const hourRanking = [...hourStats.entries()]
      .filter(([, v]) => v.sent >= 3)
      .map(([hour, v]) => ({
        hora_brasilia: `${String(hour).padStart(2, "0")}:00`,
        mensagens_enviadas: v.sent,
        pagamentos_em_ate_7_dias: v.paid,
        taxa_conversao_pct: Math.round((v.paid / v.sent) * 100),
      }))
      .sort((a, b) => b.taxa_conversao_pct - a.taxa_conversao_pct)
      .slice(0, 5);
    if (hourRanking.length > 0) {
      insights.push({
        kind: "best_send_times",
        title: "Sugestão de horários para mensagens",
        severity: "info",
        summary: `Os horários com maior taxa histórica de pagamento em até 7 dias após o envio são ${hourRanking.slice(0, 2).map((h) => h.hora_brasilia).join(" e ")} (horário de Brasília).`,
        evidence: hourRanking,
        recommendation:
          "Ajuste o horário das regras da régua para os períodos de maior conversão. A alteração é manual e feita por você em Mensagens e Régua.",
      });
    }

    // 4. Desempenho da régua
    const byTemplate = new Map<string, { sent: number; failed: number; pending: number; cancelled: number }>();
    for (const s of scheduled) {
      const key = String(s.template_key ?? "—");
      const entry = byTemplate.get(key) ?? { sent: 0, failed: 0, pending: 0, cancelled: 0 };
      const st = String(s.status ?? "pending");
      if (st === "sent") entry.sent += 1;
      else if (st === "failed") entry.failed += 1;
      else if (st === "cancelled" || st === "skipped") entry.cancelled += 1;
      else entry.pending += 1;
      byTemplate.set(key, entry);
    }
    const templateRanking = [...byTemplate.entries()].map(([key, v]) => ({
      template_key: key,
      ...v,
      taxa_falha_pct: v.sent + v.failed > 0 ? Math.round((v.failed / (v.sent + v.failed)) * 100) : 0,
    }));
    const worstTemplate = [...templateRanking].sort((a, b) => b.taxa_falha_pct - a.taxa_falha_pct)[0];
    if (templateRanking.length > 0) {
      insights.push({
        kind: "ruler_performance",
        title: "Análise dos resultados da régua de cobrança",
        severity: worstTemplate && worstTemplate.taxa_falha_pct >= 20 ? "warn" : "info",
        summary: `Foram agendadas ${scheduled.length} mensagens. ${templateRanking.reduce((s, t) => s + t.sent, 0)} enviadas e ${templateRanking.reduce((s, t) => s + t.failed, 0)} com falha.${worstTemplate && worstTemplate.taxa_falha_pct > 0 ? ` O modelo "${worstTemplate.template_key}" concentra a maior taxa de falha (${worstTemplate.taxa_falha_pct}%).` : ""}`,
        evidence: templateRanking,
        recommendation:
          "Revise o modelo com maior taxa de falha e verifique a conexão da instância Evolution API em Integrações.",
      });
    }

    // 5. Variações incomuns nos recebimentos (comparação mensal)
    const keys = lastMonths(6);
    const monthly = keys.map((key) => ({
      mes: monthLabel(key),
      recebido_cents: transactions
        .filter((t) => monthKey(String(t.occurred_at)) === key)
        .reduce((s, t) => s + Number(t.amount_cents), 0),
    }));
    const values = monthly.map((m) => m.recebido_cents);
    const mean = values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : 0;
    const variance =
      values.length > 0 ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length : 0;
    const std = Math.sqrt(variance);
    const anomalies = monthly
      .map((m) => ({
        ...m,
        desvio_pct: mean > 0 ? Math.round(((m.recebido_cents - mean) / mean) * 100) : 0,
        z_score: std > 0 ? Math.round(((m.recebido_cents - mean) / std) * 100) / 100 : 0,
      }))
      .filter((m) => Math.abs(m.z_score) >= 1.5);
    if (anomalies.length > 0) {
      insights.push({
        kind: "unusual_variation",
        title: "Variações incomuns nos recebimentos",
        severity: "warn",
        summary: `Nos últimos ${keys.length} meses, ${anomalies.map((a) => `${a.mes} (${a.desvio_pct > 0 ? "+" : ""}${a.desvio_pct}% vs. média)`).join(", ")} destoaram do padrão.`,
        evidence: monthly.map((m) => ({
          ...m,
          media_cents: Math.round(mean),
          desvio_pct: mean > 0 ? Math.round(((m.recebido_cents - mean) / mean) * 100) : 0,
        })),
        recommendation:
          "Confira se as variações coincidem com cobranças pontuais, sazonalidade ou inadimplência concentrada antes de tomar decisões de caixa.",
      });
    }

    // 6. Relatório em linguagem natural (determinístico)
    const periodIncome = transactions
      .filter((t) => {
        const d = String(t.occurred_at).slice(0, 10);
        return d >= from && d <= to;
      })
      .reduce((s, t) => s + Number(t.amount_cents), 0);
    const paidInPeriod = charges.filter(
      (c) => c.status === "paid" && c.paid_at && String(c.paid_at).slice(0, 10) >= from && String(c.paid_at).slice(0, 10) <= to,
    );
    const openTotal = charges
      .filter((c) => c.status === "pending" || c.status === "overdue")
      .reduce((s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)), 0);
    const narrative = [
      `Relatório gerencial do período de ${from} a ${to}.`,
      `Foram registradas ${periodIncome > 0 ? formatCurrencyBRL(periodIncome) : "R$ 0,00"} em entradas no caixa e ${paidInPeriod.length} cobrança(s) quitada(s) no período.`,
      `O saldo em aberto atual é de ${formatCurrencyBRL(openTotal)}, distribuído em ${charges.filter((c) => c.status === "pending" || c.status === "overdue").length} cobrança(s).`,
      overdue.length > 0
        ? `Existem ${overdue.length} cobrança(s) vencida(s); a maior concentração está em atrasos de ${worstBucket?.faixa ?? "—"}.`
        : "Não há cobranças vencidas no momento.",
      `A base ativa conta com ${clients.filter((c) => c.status === "active").length} cliente(s) de ${clients.length} cadastrado(s).`,
      "Este texto é gerado a partir dos dados reais da sua empresa e tem caráter consultivo: nenhuma ação é executada automaticamente.",
    ].join(" ");

    const criteria = `Período analisado: ${from} a ${to}. Fonte: cobranças, mensagens, agendamentos da régua, lançamentos financeiros e clientes da empresa. Cálculos determinísticos (médias, percentuais e desvio-padrão) sobre os dados reais; nenhuma cobrança, desconto ou mensagem é executada pela IA.`;

    return jsonResponse(req, {
      data: {
        period: { from, to },
        filters: { workspace_id: auth.workspaceId },
        criteria,
        narrative,
        insights,
        counts: {
          charges: charges.length,
          messages: messages.length,
          scheduled: scheduled.length,
          transactions: transactions.length,
          clients: clients.length,
        },
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "narrative") {
    assertCan(ctx.access, "ai", "create");
    const prompt = String(body.prompt ?? "").trim().slice(0, 600);
    if (prompt.length < 5) throw new ResponseError("Descreva o que deseja analisar.", 400);
    const to = isIsoDate(body.to) ? String(body.to) : todayIso();
    const from = isIsoDate(body.from) ? String(body.from) : addDaysIso(to, -89);

    const [chargesRes, txRes, aiCfgRes] = await Promise.all([
      admin
        .from("cf_charges")
        .select("status, amount_cents, paid_amount_cents, due_date, paid_at")
        .eq("workspace_id", auth.workspaceId)
        .limit(1500),
      admin
        .from("cf_transactions")
        .select("type, category, amount_cents, occurred_at, status")
        .eq("workspace_id", auth.workspaceId)
        .neq("status", "cancelled")
        .limit(2000),
      admin
        .from("cf_ai_agent_config")
        .select("openai_key_ciphertext, model")
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle(),
    ]);
    const charges = (chargesRes.data ?? []) as Array<Record<string, unknown>>;
    const tx = (txRes.data ?? []) as Array<Record<string, unknown>>;
    const inPeriod = tx.filter((t) => {
      const d = String(t.occurred_at).slice(0, 10);
      return d >= from && d <= to;
    });
    const income = inPeriod.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount_cents), 0);
    const expense = inPeriod.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount_cents), 0);
    const open = charges
      .filter((c) => c.status === "pending" || c.status === "overdue")
      .reduce((s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)), 0);
    const overdueCount = charges.filter(
      (c) => (c.status === "overdue" || c.status === "pending") && String(c.due_date) < todayIso(),
    ).length;

    const facts = [
      `Período: ${from} a ${to}.`,
      `Entradas realizadas: ${formatCurrencyBRL(income)}.`,
      `Saídas realizadas: ${formatCurrencyBRL(expense)}.`,
      `Resultado do período: ${formatCurrencyBRL(income - expense)}.`,
      `Em aberto: ${formatCurrencyBRL(open)} em ${charges.filter((c) => c.status === "pending" || c.status === "overdue").length} cobrança(s).`,
      `Cobranças vencidas: ${overdueCount}.`,
    ].join(" ");

    let answer = `${facts} Pergunta: "${prompt}". Análise consultiva: com base apenas nos números acima, ${
      income - expense >= 0
        ? "o período apresenta resultado positivo; mantenha o acompanhamento das cobranças em aberto para preservar o caixa."
        : "o período apresenta resultado negativo; priorize a recuperação das cobranças em aberto e revise as despesas recorrentes."
    } Nenhuma ação financeira é executada automaticamente.`;
    let model = "deterministic";

    // Etapa 32 — limite mensal de requisições de IA aplicado também ao relatório narrativo.
    const { loadProviderConfig, monthlyUsageCount, logUsage } = await import(
      "./intelligence/provider.server"
    );
    const providerCfg = await loadProviderConfig(ctx);
    const usedThisMonth = await monthlyUsageCount(ctx);
    const limitReached =
      providerCfg.monthly_request_limit > 0 && usedThisMonth >= providerCfg.monthly_request_limit;

    const keyCipher = String(aiCfgRes.data?.openai_key_ciphertext ?? "");
    if (keyCipher && limitReached) {
      await logUsage(ctx, {
        feature: "narrative",
        provider: providerCfg.provider,
        model: providerCfg.model,
        status: "blocked",
        error_message: "Limite mensal de requisições de IA atingido.",
      });
    } else if (keyCipher) {
      try {
        const apiKey = await decryptSecret(keyCipher, "openai");
        if (apiKey) {
          const resp = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify({
              model: String(aiCfgRes.data?.model ?? "gpt-4o-mini"),
              temperature: 0.2,
              messages: [
                {
                  role: "system",
                  content:
                    "Você é um analista financeiro consultivo. Responda em português do Brasil, em no máximo 6 frases, usando SOMENTE os números fornecidos. Nunca invente valores. Nunca proponha executar pagamentos, descontos ou envios automaticamente; apenas recomende ações para o usuário decidir.",
                },
                { role: "user", content: `${facts}\n\nPergunta do gestor: ${prompt}` },
              ],
            }),
            signal: AbortSignal.timeout(20_000),
          });
          if (resp.ok) {
            const json = (await resp.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const text = json.choices?.[0]?.message?.content?.trim();
            if (text) {
              answer = text;
              model = String(aiCfgRes.data?.model ?? "gpt-4o-mini");
            }
          }
        }
      } catch {
        // mantém resposta determinística
      }
      await logUsage(ctx, {
        feature: "narrative",
        provider: providerCfg.provider,
        model: model === "deterministic" ? "deterministic" : model,
        status: model === "deterministic" ? "error" : "ok",
        error_message: model === "deterministic" ? "Falha na chamada ao provedor de IA." : "",
      });
    }

    const { data: saved } = await admin
      .from("cf_ai_insights")
      .insert({
        workspace_id: auth.workspaceId,
        kind: "narrative",
        title: prompt.slice(0, 120),
        period_start: from,
        period_end: to,
        filters: { prompt },
        criteria: facts,
        content: { answer, model },
        model,
        created_by: auth.userId,
      })
      .select("*")
      .single();

    return jsonResponse(req, { data: { answer, model, facts, saved }, error: null }, 201);
  }

  return jsonResponse(req, { data: null, error: "Ação de IA não encontrada." }, 404);
}
