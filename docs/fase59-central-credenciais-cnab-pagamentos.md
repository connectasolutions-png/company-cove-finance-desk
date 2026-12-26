# Fase 59 — Central de Credenciais, CNAB ampliado, Homologação de Pagamentos e Open Finance/Fiscal/ERP

## 1. Central de Credenciais e Integrações
- Backend: `src/lib/cobra/advanced/integrations/credentials.server.ts` (sub `credentials` em `/api/cf-collection?resource=advanced`).
  - `GET` → lista todas as integrações do catálogo com status, ambiente, últimos 4 dígitos, campos exigidos e requisitos externos.
  - `PUT` → salva credenciais/configuração **na tabela de origem de cada integração** (PSP, comunicação, fiscal, ERP, Open Finance, hub, IA), sempre cifradas no backend; grava apenas metadados em `cf_integration_credentials`.
  - `POST ?action=test` → executa teste real de leitura no provedor e registra resultado.
  - `POST ?action=clear` → remove credenciais da integração.
  - `GET ?action=events` → histórico de alterações (campos alterados, nunca valores).
- Campos por provedor: `src/lib/cobra/advanced/integrations/credential-fields.ts` (Client ID/Secret, API Key, Access/Refresh Token, Webhook Secret, identificador da empresa, URLs OAuth, ambiente homologação/produção).
- Categoria nova no catálogo: **Inteligência artificial** (OpenAI, Gemini, Anthropic).
- Frontend: `src/components/integrations/CredentialsCenterPanel.tsx` inserido em `/integracoes`.

## 2. Homologação dos meios de pagamento
- Backend: `src/lib/cobra/advanced/payments/homologation.server.ts` (sub `payment-homologation`).
  - Matriz Recurso × Provedor derivada de `PSP_PROVIDERS` (o que o adaptador realmente implementa) e do estado real de `cf_psp_providers`.
  - `POST ?action=run` executa verificação real de credencial no provedor e grava evidência em `cf_payment_homologation_runs`. Nenhum pagamento fictício é usado.
- Frontend: `src/components/integrations/PaymentHomologationPanel.tsx` em `/integracoes`.

## 3. CNAB e conciliação bancária
- `parsers.ts`: extração de end-to-end PIX, nosso número, código de barras e referência de cobrança (CNAB 240/400, CSV e OFX).
- `reconcile.ts`: pontuação por identificador exato, classificação exata/provável, bloqueio de conciliação automática em casos ambíguos e resumo de divergências.
- `bank/server.ts`: idempotência por hash do arquivo (`file_hash`), histórico de alterações (`cf_bank_reconciliation_history`), endpoints `history` e `divergences`.
- `BankReconciliationPanel.tsx`: aviso de arquivo já importado.

## 4. Open Finance, Fiscal e ERP
- Open Finance: log de sincronização (`cf_open_finance_sync_logs`) e consulta real de transações recentes.
- Fiscal: endpoint `status` para consulta real de situação no provedor, com código de rejeição.
- ERP: fila `cf_erp_sync_queue` com tentativas, backoff progressivo e reprocessamento (manual e via cron).

## 5. Migration
`supabase/migrations/20261020120000_etapa59_central_credenciais_homologacao_pagamentos.sql` — aditiva e idempotente, com RLS por empresa em todas as tabelas novas.

## 6. Pendências externas
Todas as integrações permanecem com status "não configurada" até que a empresa informe credenciais válidas; a homologação só é registrada após resposta real do provedor.
