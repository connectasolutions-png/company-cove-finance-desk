# Fases 55, 56 e 57 — Conciliação bancária, Integrações e BI executivo

## Fase 55 — Conciliação bancária, Open Finance, emissão fiscal e ERP

### Conciliação bancária
- **Parsers reais** (`src/lib/cobra/advanced/bank/parsers.ts`): CSV (cabeçalho flexível ou posicional, `; , tab |`), OFX (`STMTTRN`), CNAB 240 (segmento E) e CNAB 400 (tipo 1). Normaliza data, valor em centavos, descrição, documento, identificador bancário, crédito/débito, tarifas, transferências e estornos. Impressão digital determinística evita duplicidade na reimportação.
- **Regras de conciliação** (`src/lib/cobra/advanced/bank/reconcile.ts`): pontuação por valor exato + proximidade de vencimento + código da cobrança + nome/documento do cliente. Uma movimentação isolada nunca confirma pagamento sem correspondência confiável (limiar 70). Detecta duplicidades no extrato.
- **Backend** (`src/lib/cobra/advanced/bank/server.ts`, sub `bank`): contas bancárias, importação de extratos, movimentações, conciliação automática, conciliação manual com justificativa obrigatória e auditoria (`cf_audit_logs`), desvincular, ignorar, indicadores (saldo importado, recebido, conciliado, pendente, divergências, tarifas, estornos, não identificadas).
- **Interface**: `src/components/bank/BankReconciliationPanel.tsx` integrado à página `/conciliacao`, com exportação CSV, XLSX e PDF.

### Open Finance e ERP
- **Open Finance** (Pluggy, Belvo, Quanto): autenticação real com credenciais da empresa, criação de consentimento, sincronização de contas, revogação. Nenhuma senha bancária é armazenada; credenciais ficam criptografadas (AES-GCM via `integration-secrets.server`).
- **ERP** (Omie, Conta Azul, Bling, Tiny, Sankhya): conexão, teste, sincronização de clientes/cobranças/despesas com vínculo local↔externo (`cf_erp_entity_links`) para prevenção de duplicidade e logs em `cf_erp_sync_logs`.
- **Interface**: `src/components/integrations/OpenFinanceErpPanel.tsx` na página `/integracoes`.

### Emissão fiscal
- **Backend** (`src/lib/cobra/advanced/fiscal/server.ts`, sub `fiscal`): configuração fiscal por empresa (CNPJ, IM, IE, regime, código de serviço, natureza, série, regras de emissão automática), credenciais criptografadas, emissão real em Focus NFe / PlugNotas / eNotas, cancelamento, reenvio, idempotência por chave única.
- **Automação fiscal**: `afterPaymentConfirmed` (`payment-hooks.server.ts`) é chamado na confirmação manual e no webhook do Mercado Pago. Só emite se `auto_issue_enabled` estiver ativo e as regras (valor mínimo, documento do cliente, natureza) permitirem.
- **Interface**: `src/components/fiscal/FiscalPanel.tsx` na página `/conciliacao`.

## Fase 56 — Central de Integrações e API v2
- **Central de Integrações** (`src/lib/cobra/advanced/integrations/server.ts`, sub `integrations`): catálogo por categoria (automação, CRM, comunicação, produtividade, planilhas, gestão, financeiro, IA), conexões com credenciais criptografadas, teste de conexão real, monitoramento (ativas, desconectadas, processados, pendentes, falhas, tempo médio, taxa de sucesso), envio de eventos e reprocessamento.
- **Despacho de eventos** (`integrations/dispatch.server.ts`): n8n, Make, Zapier, Slack, Telegram, Google Sheets, com registro em `cf_integration_events` e deduplicação.
- **Webhook de entrada genérico** (`integrations/inbound.server.ts`, rota `/api/public/cf-webhook-integration`): endpoint por chave, segredo HMAC-SHA256, timestamp com janela de 5 minutos (anti-replay), idempotência, rate limit de 60 eventos/minuto, log de todas as tentativas. Eventos externos não alteram valores financeiros; apenas `ping`, `client.created` e `client.updated` são processados.
- **API pública v2** (`public-api-v2.server.ts`, rota `/api/v2/*`): paginação por cursor, filtros de período, endpoints `clients`, `charges`, `bank-accounts`, `bank-movements`, `fiscal-documents`, `integrations`, `indicators` e `openapi.json`. A v1 permanece inalterada.
- **Interface**: `src/components/integrations/IntegrationsHubPanel.tsx` na página `/integracoes`.

## Fase 57 — Inteligência financeira e BI executivo
- **Backend** (`src/lib/cobra/advanced/bi/server.ts`, sub `bi`): dashboard executivo (faturamento, recebido, pendente, vencido, despesas, resultado, contas a receber/pagar, MRR/ARR, ticket, inadimplência, conversão), fluxo de caixa histórico e projetado (6 meses), indicadores com fórmula documentada, despesas por categoria e análise com IA via gateway central (`runCentralAiCall`, somente leitura dos números do período, sem executar ações).
- **Interface**: `src/components/bi/ExecutiveBiPanel.tsx` e rota `/executivo`, com item "Dashboard executivo e BI" no menu lateral.

## Migration
`supabase/migrations/20261018120000_etapa56_57_conciliacao_bancaria_integracoes_bi.sql` — aditiva e idempotente. Cria 13 tabelas (`cf_bank_accounts`, `cf_bank_statements`, `cf_bank_movements`, `cf_open_finance_connections`, `cf_fiscal_settings`, `cf_fiscal_documents`, `cf_erp_connections`, `cf_erp_entity_links`, `cf_erp_sync_logs`, `cf_integration_connections`, `cf_integration_events`, `cf_inbound_endpoints`, `cf_ai_financial_insights`), registra a versão `v2` em `cf_api_versions` e aplica RLS por empresa via `cf_user_workspace_ids()`.

## Dependências externas (credenciais do cliente)
- Open Finance: Pluggy / Belvo / Quanto (client id/secret ou API key).
- Fiscal: Focus NFe (token), PlugNotas (x-api-key), eNotas (token + empresa_id).
- ERP: Omie (app key/secret), Conta Azul/Bling (OAuth), Tiny (token), Sankhya (bearer).
- Integrações: webhooks n8n/Make/Zapier, Slack bot token, Telegram bot token, OAuth Google/Microsoft, tokens de CRM.
- IA: provedor já configurado no gateway central (OpenAI/Anthropic/Gemini).

## Testes
`src/test/etapa56-57-conciliacao-integracoes.test.ts` cobre parsers CSV/OFX/CNAB, detecção de formato, fingerprint, conciliação (débito, valor divergente, correspondência confiável, não reutilização de cobrança), duplicidades e regras de emissão fiscal automática.
