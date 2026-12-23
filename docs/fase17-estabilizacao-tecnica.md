# Etapa 17 — Estabilização técnica e fechamento das pendências

Correções internas sobre a arquitetura existente, sem recriar funcionalidades, sem alterar planos oficiais, preços, limites ou dados.

## 1. Processamento de campanhas

- `src/lib/cobra/campaign-processing.server.ts` — `processDueCampaignItems` consome `cf_collection_campaign_items` com `status = 'queued'`, `scheduled_for <= agora` e campanha `status = 'active'`.
- Chamado por `processDueScheduledMessages` (`src/lib/cobra/collection.server.ts`) no **mesmo ciclo** do cron `/api/public/cf-cron-collection` e da ação manual `process`. Não existe segundo cron/worker.
- Reutiliza: pausa de automação (`cf_automation_controls`), `evaluateScheduledSendGuard` (opt-out, consentimento, janela de envio, intervalo, limites por cobrança/semana), `assertWithinLimit` (limite mensal de mensagens do plano), `ensurePortalLink` (link obrigatório do Portal do Cliente), `dispatchEvolutionMessage` e assinatura white label.
- Idempotência: reivindicação atômica (`claimed_at IS NULL` → `claimed_at = agora`) antes do envio; itens `sent`/`skipped`/`failed` não voltam para a fila; falhas retornam para `queued` com `attempts + 1` e nova janela de 15 min até 3 tentativas.
- Resultado do processamento inclui `campaigns: { processed, sent, failed, skipped }` e registra `cf_automation_runs` com `trigger = 'campaign'`.

## 2. Cron — configuração e operação

Endpoint existente: `GET` ou `POST /api/public/cf-cron-collection`.

- Autenticação: header `Authorization: Bearer <LOVABLE_CRON_SECRET>` (comparação em tempo constante via `src/integrations/supabase/cron-auth.ts`). `LOVABLE_CRON_SECRET_PREVIOUS` é aceito para rotação.
- Variável de ambiente: `LOVABLE_CRON_SECRET`, configurada **somente no ambiente de servidor** (nunca no frontend, nunca versionada). Sem a variável o endpoint responde `500 Server configuration error`; token ausente/errado responde `401`.
- Frequência recomendada: a cada 5 a 15 minutos (o processamento é idempotente e limitado a 25 itens por workspace por execução).
- Como verificar: chamar o endpoint com o header e conferir `data.processed_workspaces` e `data.results[]` (`processed`, `sent`, `failed`, `skipped`, `campaigns`). Também é possível consultar `cf_automation_runs` e a tela de Monitoramento da Automação.
- Como identificar falhas: resposta `500`/`401`, eventos em `cf_ops_events` (`source = 'cron.collection'`, severidade `error`/`warn`) e itens com `last_error` preenchido.
- Evitar chamadas duplicadas: usar um único agendador externo apontando para o endpoint; a reivindicação atômica (`claimed_at`) impede envio duplicado mesmo com execuções concorrentes.
- **Pendência externa:** o agendador (ex.: cron do provedor de hospedagem) precisa ser configurado pelo titular da conta apontando para a URL pública do endpoint com o segredo. Nada foi agendado automaticamente.

## 3. Upload privado e pasta de atendimento

- Bucket `cf-media` mantido **privado** (`public = false`), com leitura autenticada restrita à pasta da própria empresa (`storage.foldername(name)[1] IN cf_user_workspace_ids()`); escrita apenas pelo backend com `service_role`.
- Links são assinados e expiram em 3600 s (`createSignedUrl`), renovados por `renewPrivateMedia`.
- `src/lib/cobra/cf-upload.server.ts`: allowlist ampliada com `support` e `portal-requests`, preservando `logos`, `clients`, `charges`, `receipts`. Qualquer pasta fora da lista cai em `receipts`.
- O endpoint valida sessão, empresa e permissão via `requireAuthContext`; o portal valida o token opaco antes de qualquer upload.

## 4. RLS da Etapa 8

Migração `supabase/migrations/20260916120000_etapa17_estabilizacao_tecnica.sql` recria apenas as policies `*_member_all` das tabelas de automação (`cf_collection_strategies`, `cf_collection_campaigns`, `cf_collection_campaign_items`, `cf_automation_controls`, `cf_automation_runs`, `cf_payment_recovery_events`, `cf_negotiation_proposals`) incluindo `global_admin`, mantendo o isolamento por `workspace_id`.

## 5. Backup e recuperação

Ver `docs/operacao-backup-recuperacao.md`. Nenhum backup é declarado habilitado sem confirmação no painel.

## 6. Testes

- `src/test/campaign-processing.test.ts` — campanhas, idempotência, tentativas, opt-out, limite do plano, link obrigatório do portal, pausa, falha de envio, allowlist de upload e verificação estática da migração.
- Execução: o ambiente Lovable não disponibiliza terminal/runner nesta sessão; os testes foram escritos, mas **não executados** aqui. Rodar localmente com `bunx vitest run` (ou `npm run test`).
