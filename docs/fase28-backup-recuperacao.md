# Etapa 28 — Backup, recuperação e continuidade

Documento operacional do Connect Finance. **Nenhum backup automático, PITR ou restauração é declarado confirmado sem evidência no painel do provedor (Supabase / Lovable Cloud).** Esta etapa foi feita por inspeção estática do projeto: nenhuma restauração, exclusão ou operação destrutiva foi executada, e nenhum runner foi acionado (a sessão não tem terminal).

## 1. Diagnóstico

### 1.1 Documentação existente
- `docs/backup-e-recuperacao.md` (Etapa 17) — checklist de conferência no painel, frequência/retenção recomendadas, procedimento de restauração em 7 passos e registro de conferências.
- `docs/operacao-backup-recuperacao.md` — versão operacional resumida do mesmo procedimento.
- Ambos já deixavam explícito que a confirmação de backups, PITR e retenção depende do titular da conta.

### 1.2 O que está no banco (PostgreSQL)
Tabelas de negócio criadas pelas migrações versionadas (`drizzle/migrations/0000..0007` e `supabase/migrations/20260901..20260922`), todas com `workspace_id` e RLS:

| Grupo | Tabelas principais |
|---|---|
| Empresas e acesso | `cf_workspaces`, `cf_workspace_members`, `profiles`, `user_roles`, `cf_team_invites` |
| Financeiro | `cf_clients`, `cf_charges`, `cf_charge_payments`, `cf_charge_history`, `cf_transactions`, `cf_payables`, `cf_negotiations`, `cf_contracts`, `cf_contract_history` |
| Portal do cliente | `cf_client_portal_tokens`, `cf_client_portal_access_logs`, `cf_portal_requests`, `cf_portal_request_history`, `cf_portal_settings` |
| Automação | `cf_scheduled_messages`, `cf_collection_rules`, `cf_collection_campaigns`, `cf_collection_campaign_items`, `cf_automation_controls`, `cf_automation_runs`, `cf_cron_locks` |
| Assinaturas e comercial | `cf_platform_plans`, `cf_workspace_subscriptions`, `cf_subscription_payments`, `cf_plan_purchases`, `cf_partners`, `cf_partner_*` |
| Auditoria e operação | `cf_ops_events`, `cf_access_audit_logs`, `cf_admin_access_logs`, `cf_privacy_requests`, `cf_webhook_deliveries` |
| Credenciais (cifradas) | `cf_mp_credentials`, `cf_platform_mp_credentials`, `cf_evolution_config`, `cf_ai_provider_config` |

### 1.3 O que está no Storage (fora do backup do banco)
O bucket privado `cf-media` guarda arquivos que **não são cobertos pelo backup do PostgreSQL**:
- comprovantes enviados pelo cliente no portal (`cf-portal.server.ts`);
- anexos de solicitações do portal (`portal-requests.server.ts`);
- anexos de suporte (`cf-support.server.ts`);
- uploads de contratos/documentos e logotipos (`cf-upload.server.ts`, `clientes.tsx`, `integracoes.tsx`).

Os arquivos são acessados apenas por URL assinada temporária (3600 s) e o bucket é privado. **O backup do banco não inclui esses objetos** — é necessária cópia separada do bucket.

### 1.4 Segredos e variáveis de ambiente
- Públicas (navegador): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`.
- Somente servidor (Project Settings → Secrets): `LOVABLE_CRON_SECRET`, `LOVABLE_CRON_SECRET_PREVIOUS`, `CF_INTEGRATION_ENCRYPTION_KEY`, `PUBLIC_APP_URL`, credenciais Mercado Pago da plataforma (`MERCADO_PAGO_ACCESS_TOKEN` / `MP_ACCESS_TOKEN` quando usadas como fallback) e credenciais de integração por empresa (criptografadas no banco com `CF_INTEGRATION_ENCRYPTION_KEY`).
- **Atenção:** se `CF_INTEGRATION_ENCRYPTION_KEY` for perdida, os segredos cifrados em `cf_mp_credentials`, `cf_evolution_config`, `cf_ai_provider_config` e `cf_platform_mp_credentials` não podem ser decifrados — a chave precisa estar guardada em cofre separado do backup do banco.

### 1.5 Migrações
As migrações são aditivas e idempotentes (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`). O estado de execução no banco do cliente é informado pela extensão LOV3 a cada entrega; a tabela `supabase_migrations.schema_migrations` não é usada como fonte de verdade.

## 2. O que foi criado nesta etapa

Migração `supabase/migrations/20260923120000_etapa28_backup_recuperacao.sql` (aditiva, sem alterar dados):

1. **`cf_backup_checks`** — registro das conferências de backup (`database`, `pitr`, `storage`, `secrets`, `retention`, `restore_test`, `cron`) com status `pending | ok | failed | not_confirmed`. RLS habilitada: só `service_role` grava; `global_admin` lê.
2. **`cf_backup_restore_tests`** — registro dos testes de restauração (`environment = separate | production`, `status`, ponto de restauração, `rto_minutes`, `rpo_minutes`, responsável). RLS: só `service_role` grava; `global_admin` lê.
3. **`cf_backup_health(p_workspace_id uuid)`** — inventário em JSON com contagens de `cf_workspaces`, `cf_workspace_members`, `cf_clients`, `cf_charges`, `cf_charge_payments`, `cf_transactions`, `cf_workspace_subscriptions`, `cf_client_portal_tokens`, `cf_scheduled_messages`, `cf_collection_campaign_items`, `cf_automation_runs`, `cf_ops_events`, além da quantidade de objetos em `cf-media` e se o bucket está público. Serve para comparar origem x ambiente restaurado. Executável apenas por `service_role`.
4. **`cf_backup_integrity_checks()`** — verifica divergências de `workspace_id` entre tabelas relacionadas (pagamentos x cobrança, pagamentos x cliente, lançamentos x cobrança/cliente, tokens do portal x cliente, cobranças x cliente) e empresas sem membro proprietário. O esperado é **0 em todas as linhas**. Executável apenas por `service_role`.

## 3. Plano de recuperação

### 3.1 Frequência e retenção recomendadas

| Item | Recomendação | Confirmado no provedor? |
|---|---|---|
| Banco PostgreSQL | Backup automático diário | Não confirmado — depende do plano |
| PITR | Habilitado quando disponível no plano | Não confirmado |
| Retenção | Mínima de 14 dias; 30 dias para produção com dados financeiros | Não confirmado |
| Storage `cf-media` | Cópia periódica (diária ou semanal) dos objetos para bucket/ambiente separado | Não configurado no projeto |
| Segredos | Cópia em cofre separado (não junto do backup do banco) | Depende do titular |
| Teste de restauração | Pelo menos a cada trimestre, em ambiente separado | Pendente |

### 3.2 Procedimento de restauração (titular da infraestrutura)

1. **Confirmar o incidente e congelar alterações:** pausar a automação em `cf_automation_controls` e desativar o agendador externo do cron (`/api/public/cf-cron-collection`).
2. **Identificar o ponto de restauração** (timestamp anterior ao incidente) e registrar em `cf_backup_restore_tests.restore_point_at`.
3. **Criar projeto/ambiente separado** e restaurar **nele primeiro**. Nunca restaurar direto em produção sem validação.
4. **Validar o banco restaurado:**
   - rodar `select public.cf_backup_health(null);` no ambiente restaurado e comparar com o inventário da origem;
   - rodar `select * from public.cf_backup_integrity_checks();` — todas as linhas devem ser `0`;
   - conferir `cf_workspace_members`, `cf_workspace_subscriptions`, `cf_client_portal_tokens` e vínculos por `workspace_id`.
5. **Validar o Storage:** restaurar/copiar os objetos de `cf-media` para o bucket do ambiente restaurado, conferir que o bucket segue privado (`public = false`) e que os links assinados funcionam.
6. **Validar autenticação e RLS:** login de um usuário de teste, leitura de dados da própria empresa e bloqueio de leitura de outra empresa.
7. **Validar integridade financeira:** somar `cf_charge_payments` confirmados x `cf_charges` pagas, conferir `cf_transactions` de entrada vinculadas e `cf_workspace_subscriptions` ativas.
8. **Registrar o resultado** em `cf_backup_restore_tests` (`status`, `rto_minutes`, `rpo_minutes`, `notes`).
9. **Só então promover a restauração em produção**, registrando data, responsável e motivo.
10. **Reativar automação e cron** após a conferência.

### 3.3 Teste de restauração — roteiro para ambiente separado

| # | Verificação | Como validar | Resultado |
|---|---|---|---|
| 1 | Restauração do banco | Restaurar backup/PITR no projeto separado | Não executado (depende do provedor) |
| 2 | Integridade dos registros | `cf_backup_health(null)` comparado com a origem | Não executado |
| 3 | Relacionamentos e isolamento | `cf_backup_integrity_checks()` = 0 em todas as linhas | Não executado |
| 4 | Migrações | Conferir tabelas/funções das etapas 1–28 presentes | Não executado |
| 5 | Storage | Objetos de `cf-media` copiados, bucket privado, links assinados funcionando | Não executado |
| 6 | Políticas RLS | Usuário de teste lê só a própria empresa | Não executado |
| 7 | Autenticação | Login e recuperação de senha funcionando | Não executado |
| 8 | Integridade financeira | Totais de pagamentos, cobranças e assinaturas coerentes | Não executado |

**Nenhum dado de produção foi apagado, substituído ou restaurado nesta etapa.**

## 4. Pendências do titular da infraestrutura

- [ ] Confirmar no painel se o backup automático diário está ativo, a frequência, o horário e a retenção.
- [ ] Confirmar se o PITR está disponível/habilitado e a janela de recuperação.
- [ ] Configurar cópia periódica do bucket `cf-media` para local separado (o backup do banco não cobre o Storage).
- [ ] Guardar `CF_INTEGRATION_ENCRYPTION_KEY` e `LOVABLE_CRON_SECRET` em cofre separado do backup do banco.
- [ ] Configurar alerta de falha de backup no painel do provedor.
- [ ] Executar o teste de restauração em ambiente separado e registrar em `cf_backup_restore_tests`.
- [ ] Registrar as conferências em `cf_backup_checks` (ou na tabela de registro do documento `docs/backup-e-recuperacao.md`).

## 5. Responsáveis

- **Titular da conta:** confirmar plano, backups, PITR, retenção e segredos; executar e autorizar restaurações; manter a cópia do Storage.
- **Aplicação:** mantém migrações aditivas e idempotentes, logs de auditoria (`cf_ops_events`, `cf_access_audit_logs`) e as funções de inventário/integridade desta etapa; não gerencia backups do provedor.
