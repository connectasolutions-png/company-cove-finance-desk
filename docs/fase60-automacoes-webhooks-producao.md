# Fase 60 — Automações empresariais, webhooks e prontidão para produção

## 1. Plataformas de automação (n8n, Make, Zapier)
- Central de Integrações (`/integracoes`) mantém a configuração de URL do webhook, segredo compartilhado (`X-CF-Secret`), ambiente e **seleção de eventos** por conexão (coluna `cf_integration_connections.events`).
- Sem eventos marcados, a conexão recebe todos os eventos; com eventos marcados, apenas os selecionados.
- O teste de conexão (`POST ?action=test` e homologação) envia um evento real ao endpoint configurado, valida a URL (bloqueia destinos internos/privados) e grava `last_test_at`, `last_test_ok` e `last_test_message`.

## 2. Comunicação
- WhatsApp (Evolution API e Cloud API), e-mail (Resend, SES, SendGrid), SMS/Voz (Twilio), Slack, Telegram, Google Calendar/Sheets e Microsoft Outlook continuam usando os provedores já existentes, com credenciais cifradas no backend.
- O status consolidado (`status.server.ts`) passa a considerar o resultado do último teste real das conexões do hub (n8n, Make, Zapier, Slack, Telegram, Google, Outlook, CRMs).

## 3. Webhooks de entrada
- Endpoint genérico `/api/public/cf-webhook-integration?key=...` com HMAC-SHA256 (`X-CF-Signature`), timestamp (`X-CF-Timestamp`, janela de 5 min contra replay), idempotência por `X-CF-Event-Id`/hash do corpo, rate limit de 60 eventos/min por endpoint e registro em `cf_integration_events`.
- Novos endpoints administrativos: `GET ?action=inbound-endpoints` (lista com contador de recebidos e último erro) e `POST ?action=inbound-endpoint-toggle` (ativar/desativar). A tela de Integrações exibe a tabela de endpoints com status e botão de ativar/desativar.

## 4. Webhooks de saída
- Eventos assinados (`X-CF-Signature = sha256(secret + "." + body)`) com deduplicação por `(webhook_id, dedupe_key)`, tentativas com backoff (máx. 4) e histórico em `cf_webhook_deliveries` (agora com `duration_ms` e `response_body`).
- Eventos disparados automaticamente:
  - `charge.created` / `charge.paid` / `payment.confirmed` (já existentes)
  - `charge.overdue` + `payment.overdue` — novo job `markOverdueCharges` no cron (`overdue.server.ts`)
  - `payment.rejected` — webhook do Mercado Pago com status rejeitado/cancelado
  - `payment.refunded` — estorno multi-PSP
  - `client.created` — cadastro de cliente
  - `contract.created` — criação de contrato
  - `bank.reconciled` — conciliação manual de recebimento
- Lista de eventos disponível em API e Webhooks (`/desenvolvedor`) ampliada com os novos eventos.

## 5. Segurança
- Credenciais permanecem cifradas nas tabelas de origem; nenhuma é exposta ao frontend.
- Isolamento por empresa em todas as consultas (`workspace_id`), RLS mantida.
- URLs externas validadas antes de qualquer chamada; logs de auditoria em `cf_audit_logs`.

## 6. Homologação final e produção
- Novo painel **Administração → Homologação final** (`AdminReadinessPanel`) e endpoints `central-readiness` / `central-readiness-run`.
- O relatório lê evidências reais: empresas/usuários, dados financeiros, variáveis de servidor (existência), integrações homologadas, eventos processados, webhooks entregues, endpoints de entrada, RLS via `cf_final_audit_probe()`, backup/restauração e endereço público.
- O sistema só é declarado pronto quando não há bloqueador crítico nem falha; pendências externas (credenciais, autorização de provedores, teste manual de e-mail) aparecem separadas como "Depende do cliente".
- Histórico de execuções em `cf_production_readiness_runs`.

## Migração
`supabase/migrations/20261021120000_etapa60_automacoes_webhooks_producao.sql` — aditiva e idempotente.
