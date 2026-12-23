# Etapa 18 — Finalização do funil comercial e contratação

Documento técnico da etapa. Nenhum plano, preço, limite ou regra comercial foi alterado.
Nenhuma tabela, endpoint ou componente novo foi criado: tudo reutiliza o que já existia.

## 1. Fluxo anterior (diagnóstico)

- **Compra pública** (`/api/public/cf-plan-checkout`): criava a compra em `cf_plan_purchases`, gerava PIX no Mercado Pago e devolvia `purchase_id` + `access_token`. O webhook (`/api/public/cf-webhook-mp`) reconsulta o pagamento e marca `approved`. O modal guardava a compra em `localStorage` (`cf_pending_purchase`) e só a partir do clique em "Criar minha conta" o visitante ia para o cadastro.
- **Vínculo à empresa** (`POST /api/cf-subscription?action=claim`): exigia `purchase_id` + `access_token`, ativava o plano na empresa do usuário e registrava evento `purchase`. Não havia:
  - tratamento de usuário com mais de uma empresa (sempre caía na primeira);
  - recuperação de compra paga quando o visitante abandonava o checkout antes de criar a conta;
  - proteção contra rebaixamento (Vitalício → mensal, Business → Básico) nem contra aplicar trial sobre plano pago;
  - idempotência no checkout (cada clique gerava novo PIX);
  - histórico de compras na página Minha Assinatura.
- **Ciclo de assinatura**: `assertWithinLimit` bloqueava trial expirado e assinatura `cancelled`/`paused`, mas não bloqueava assinatura mensal `active` com `ends_at` vencido (inadimplência).
- **Webhook de assinatura**: ativava o plano sem verificar se o pagamento aprovado rebaixaria um plano superior ou o Vitalício.

## 2. Fluxo corrigido

1. Visitante escolhe o plano na página inicial → `PublicPlanPurchaseModal`.
2. Plano Gratuito: trial de 7 dias criado direto (`mode: "trial"`), sem pagamento, com bloqueio de reuso por e-mail.
3. Plano pago: `POST /api/public/cf-plan-checkout?action=create` valida plano, cupom e preço no servidor; **reaproveita PIX pendente e válido do mesmo e-mail/plano** (renovando o token de acesso) ou gera novo PIX no Mercado Pago.
4. Webhook reconsulta o pagamento oficialmente (valor em centavos, moeda BRL, referência, recebedor) e marca `approved`; pagamento já aprovado nunca é rebaixado.
5. Ao confirmar o pagamento (polling de status), a compra é gravada em `localStorage` mesmo que o visitante feche o modal.
6. Cadastro/login: o modal leva ao cadastro com aviso do plano contratado.
7. Já autenticado, `PlanCheckoutGate` chama `claim`:
   - com `purchase_id` + `access_token` (fluxo normal);
   - ou **sem compra no navegador**, recuperando compra `approved` e não vinculada pelo e-mail autenticado (visitante que abandonou o checkout);
   - se o usuário administra **mais de uma empresa**, o backend responde `409` com `requires_workspace_selection` e a lista; o usuário escolhe explicitamente a empresa de destino;
   - compra já vinculada à mesma empresa é idempotente (não reaplica nem reinicia o período);
   - compra vinculada a outra empresa é recusada (`409`);
   - pagamento não aprovado é recusado (`402`);
   - Vitalício ativo não é substituído; plano superior ativo não é rebaixado; trial não é aplicado sobre plano pago.
8. Ativação grava `cf_workspace_subscriptions` (Vitalício com `ends_at`/`next_due_at` nulos, sem renovação), vincula a compra (`workspace_id`, `claimed_at`) e registra evento em `cf_subscription_events` (`purchase`, `trial_started`, `upgrade`, `downgrade`, `renewal`).
9. A tela "Contratação concluída" confirma a ativação e oferece o atalho para `/assinatura`.

## 3. Ciclo de assinatura

| Situação | Comportamento |
|---|---|
| Trial gratuito | 7 dias; expirado bloqueia operações (`402`) |
| Assinatura mensal ativa | Liberada até `ends_at`; vencida bloqueia novas operações (`402`) |
| Pagamento pendente | Plano não é ativado; PIX pendente é reaproveitado no checkout |
| Pagamento aprovado | Ativa/renova por 30 dias (mensal) ou definitivo (Vitalício) |
| Pagamento recusado/cancelado | Status registrado, cupom liberado, evento `payment_failed` |
| Cancelamento | Mantém o plano até o fim do período; Vitalício não é cancelável |
| Renovação | Novo pagamento aprovado estende `ends_at`/`next_due_at` em 30 dias |
| Alteração de plano | Upgrade/downgrade registrado em `cf_subscription_events`; downgrade para plano inferior ao ativo é bloqueado |
| Vitalício | Pagamento único, sem renovação recorrente, definitivo |

## 4. Arquivos e tabelas reutilizados

- Tabelas: `cf_platform_plans`, `cf_workspace_subscriptions`, `cf_subscription_payments`, `cf_plan_purchases`, `cf_workspace_members`, `cf_workspaces`, `cf_subscription_events`, `cf_platform_mp_credentials`, `cf_platform_audit_logs`.
- Endpoints: `/api/public/cf-plan-checkout`, `/api/cf-subscription`, `/api/public/cf-webhook-mp`.
- Componentes: `LoginPage`, `PublicPlanPurchaseModal`, `PlanCheckoutGate`, `PlanCheckoutModal`, rota `/assinatura`.

## 5. Alterações realizadas

- `src/lib/cobra/cf-subscription.server.ts` — `claim` com seleção explícita de empresa, recuperação de compra órfã por e-mail, idempotência, bloqueio de rebaixamento/trial sobre pago, classificação de evento (`upgrade`/`downgrade`/`renewal`/`purchase`/`trial_started`); `checkout` com bloqueio de Vitalício ativo e downgrade, e reaproveitamento de PIX pendente; resumo inclui `purchases`.
- `src/lib/cobra/public-plan-checkout.server.ts` — reaproveitamento de PIX público pendente do mesmo e-mail/plano (token renovado).
- `src/lib/cobra/subscription-webhook.server.ts` — bloqueio de rebaixamento no webhook e classificação de evento.
- `src/lib/cobra/plan-limits.server.ts` — `endsAt` exposto e bloqueio de assinatura mensal ativa vencida.
- `src/services/subscription.ts` — `ClaimResult`, `ClaimWorkspaceOption`, `SubscriptionPurchaseRow`, `claim` com `workspace_id`.
- `src/services/publicCheckout.ts` — campo `reused`.
- `src/components/PlanCheckoutGate.tsx` — estados de ativação, erro com nova tentativa, seleção de empresa, tela de contratação concluída, recuperação de compra órfã.
- `src/components/PublicPlanPurchaseModal.tsx` — grava a compra pendente ao confirmar pagamento/trial.
- `src/components/LoginPage.tsx` — aviso do plano contratado ao abrir o cadastro.
- `src/routes/assinatura.tsx` — seção "Histórico de compras de plano".
- `supabase/migrations/20260918120000_etapa18_funil_comercial.sql` — apenas índices de apoio (aditiva).
- `src/test/commercial-funnel.test.ts` — testes da etapa.

## 6. Testes

Escritos em `src/test/commercial-funnel.test.ts` (18 casos): claim sem autenticação, claim autenticado, múltiplas empresas, empresa sem permissão, pagamento pendente, idempotência, compra de outra empresa, downgrade bloqueado, Vitalício protegido, trial sobre pago, Vitalício sem renovação, reaproveitamento de PIX autenticado, bloqueio de checkout com Vitalício ativo, reaproveitamento de compra pública, webhook sem rebaixamento, inadimplência mensal (bloqueia e libera).

Execução: o ambiente Lovable não disponibiliza terminal/runner; os testes foram escritos, mas **não executados** nesta etapa.

## 7. Pendências de credenciais e configuração

- Credenciais Mercado Pago da plataforma (`cf_platform_mp_credentials` ou `MERCADO_PAGO_ACCESS_TOKEN` / `MERCADO_PAGO_WEBHOOK_SECRET`) precisam estar configuradas para gerar PIX real.
- Webhook do Mercado Pago deve apontar para `https://<domínio>/api/public/cf-webhook-mp`.
- Confirmação de e-mail do Supabase Auth precisa estar ativa para o fluxo compra → cadastro → login.

## 8. Cenários que exigem teste controlado em produção

- Pagamento PIX real aprovado, pendente e recusado (sandbox ou valor mínimo).
- Webhook repetido e fora de ordem.
- Retorno do checkout manipulado no navegador.
- Usuário com duas empresas vinculadas.
- Compra abandonada após pagamento e recuperação no login seguinte.
- Renovação mensal e expiração por inadimplência.
