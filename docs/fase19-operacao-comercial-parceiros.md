# Fase 19 — Operação comercial de parceiros, revenda e White Label

Documento de referência da Etapa 19. Migração aditiva:
`supabase/migrations/20260919120000_etapa19_operacao_comercial_parceiros.sql`.

## 1. Arquitetura comercial final

```
Administrador Global
   └── Parceiro (partner_model: referral | reseller | white_label)
          └── Sub-revendedor (partner_model: sub_reseller, parent_partner_id)
                 └── Empresa cliente (cf_partner_workspaces — 1 empresa = no máximo 1 parceiro)
```

- **Modelos** (`src/lib/cobra/advanced/partner-commerce.ts`): `referral` (indicação com comissão),
  `reseller` (revenda autorizada com ofertas e piso de preço), `white_label` (marca própria + domínio
  verificado + ofertas) e `sub_reseller` (herda piso e comissão do parceiro principal).
- O modelo, o percentual de comissão, o piso de preço, o custo de licença, o desconto máximo, o valor
  mínimo de repasse e a janela de liquidação (`payout_hold_days`) são definidos **somente** pelo
  administrador global (`admin-partners.server.ts`).
- O parceiro nunca altera preços oficiais, limites, regras globais, comissões ou pagamentos confirmados.
  Parceiro criado pelo administrador nasce com `approval_status = 'pending'` e só opera após aprovação.

## 2. Fluxo de atribuição

1. O visitante chega por `/?parceiro=<slug>` (indicação) ou `/?oferta=<offer_code>` (oferta de revenda).
2. `PublicPlanPurchaseModal` apenas captura o código da URL e o envia em `POST /api/public/cf-plan-checkout?action=create`.
3. `resolvePartnerAttribution` (servidor) valida: parceiro existe, está `active` **e** `approved`; a oferta
   está ativa, vigente, dentro do limite de contratações, pertence ao plano escolhido, o plano está em
   `allowed_plan_slugs` e o preço respeita o piso (`max(license_cost_cents, oficial × (1 − max_discount_pct))`)
   e nunca supera o preço oficial.
4. O preço-base da compra passa a ser o preço da oferta (já validado). Cupom, quando houver, incide sobre
   esse preço-base. O navegador nunca define preço, parceiro ou comissão.
5. A compra (`cf_plan_purchases`) grava `partner_id`, `partner_offer_id`, `partner_code`,
   `attribution_source` e `partner_commission_pct`; uma linha é criada em `cf_partner_attributions`
   (`converted = false`).
6. O reaproveitamento de PIX pendente (Etapa 18) só ocorre quando a atribuição é a mesma.

## 3. Fluxo de checkout e ativação

1. Webhook Mercado Pago (`/api/public/cf-webhook-mp`) reconsulta o pagamento oficialmente (valor em
   centavos, BRL, referência, recebedor) — inalterado desde a Etapa 18.
2. Pagamento **aprovado**: confirma cupom, converte indicação, cria a comissão automática (idempotente) e
   marca a atribuição como convertida (incrementa `redemptions_count` da oferta uma única vez).
3. Pagamento **pendente/recusado/cancelado**: nenhuma comissão é criada.
4. Pagamento **estornado/chargeback** (`refunded`): a comissão é revertida (`status = 'reversed'`,
   `reversed_at`, `reversal_reason`) sem apagar o registro; a trilha fica em `cf_partner_commission_audit`.
5. No `claim` (usuário autenticado), a empresa é vinculada ao parceiro da compra em `cf_partner_workspaces`
   somente se ainda não houver vínculo (uma empresa = um parceiro). Compra já vinculada é idempotente.
6. Assinaturas (`cf_subscription_payments` com `partner_id`) geram comissão no webhook de assinatura com
   `reference_type = 'subscription_payment'`.

## 4. Regras de comissão

- Somente sobre pagamentos **aprovados**; nunca sobre pendentes ou recusados.
- Cálculo em centavos inteiros, arredondado para baixo: `floor(base × pct / 100)`.
- Percentual: `commission_pct_override` da oferta (definido pelo admin) ou `commission_pct` do parceiro.
- Registro: `gross_cents` (valor bruto), `base_cents`, `pct`, `amount_cents`, `rule` (regra comercial
  utilizada), `transaction_ref` (ID Mercado Pago), `available_at` (janela de liquidação).
- Idempotência: índice único `(partner_id, reference_type, reference_id)` para `purchase`,
  `subscription_payment` e `renewal`.
- Liquidação: comissão `approved` só entra no saldo disponível após `available_at`.
- Trilha de auditoria: `cf_partner_commission_audit` (criação, mudança de status, estorno, pagamento).

## 5. Carteira e repasses

- `GET /api/cf-partner?section=overview` retorna carteira, atribuições, comissões, repasses e
  `wallet_summary` (pendente, liberada, disponível, paga, estornada, taxa de conversão).
- Escopo de leitura: parceiro + sub-revendedores descendentes (`partnerScopeIds` / `cf_user_partner_scope`).
- `POST /api/cf-partner?section=payouts` cria uma **solicitação de repasse** (status `requested`) limitada
  ao saldo disponível do próprio parceiro (nunca do escopo de sub-revendedores) e ao valor mínimo.
- `POST /api/cf-admin?action=partner-payout-request-review` permite ao administrador global aprovar,
  rejeitar ou marcar como pago. Marcar como pago exige `external_reference` (identificador da operação
  externa), registra em `cf_partner_payouts` e liquida as comissões liberadas até o valor solicitado.
- Nenhuma transferência bancária ou PIX é executada pelo sistema.

## 6. White Label e domínio

- A marca é resolvida pelo cabeçalho `Host` em `/api/public/cf-brand` via RPC
  `cf_resolve_partner_domain`, que exige: domínio `verified`, `ownership_verified = true`,
  `ssl_status = 'issued'`, parceiro `active` e `approval_status = 'approved'`.
- Domínio não verificado, SSL não emitido ou parceiro não aprovado retornam `null` (nenhuma marca é
  carregada). A dependência de DNS, propriedade e SSL do provedor permanece externa e precisa ser
  confirmada no painel antes de declarar o domínio ativo.

## 7. Segurança

- RLS habilitada nas novas tabelas (`cf_partner_attributions`, `cf_partner_commission_audit`,
  `cf_partner_payout_requests`): leitura apenas pelo escopo do parceiro ou `global_admin`; escrita direta
  pelo navegador bloqueada (toda alteração passa pelo backend com cliente de serviço).
- Validação de oferta, preço, parceiro e comissão sempre no servidor.
- Hierarquia protegida contra ciclos (`wouldCreateCycle`).
- Vínculo empresa ↔ parceiro único (`cf_partner_workspaces.workspace_id UNIQUE`).

## 8. Testes

`src/test/partner-commerce.test.ts` cobre: modelos comerciais, parceiro inativo/não aprovado, oferta
expirada/inativa/esgotada, piso de preço, venda direta, indicação, oferta de revenda, cálculo de comissão,
janela de liquidação, saldo disponível, taxa de conversão, ciclo hierárquico, idempotência de comissão e
estorno. Nenhuma transação ou repasse real é executado.
