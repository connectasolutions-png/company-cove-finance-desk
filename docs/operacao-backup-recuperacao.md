# Operação — Backup e recuperação (Connect Finance)

Este documento é operacional. **Nenhum backup é declarado habilitado sem comprovação no painel do provedor.**

## 1. O que confirmar no painel Supabase / Lovable Cloud

- [ ] Plano do projeto e se backups automáticos diários estão ativos.
- [ ] Frequência real dos backups (ex.: diário) e horário.
- [ ] Retenção dos backups (ex.: 7, 14 ou 30 dias).
- [ ] Disponibilidade de PITR (Point-in-Time Recovery) e janela de recuperação.
- [ ] Se o Storage (`cf-media`) entra no backup ou precisa de cópia separada.
- [ ] Se as variáveis de ambiente/segredos (`LOVABLE_CRON_SECRET`, `CF_INTEGRATION_ENCRYPTION_KEY`, credenciais Mercado Pago/Evolution) estão documentadas em cofre separado.

## 2. Frequência e retenção recomendadas

- Banco: backup automático diário + PITR quando disponível no plano.
- Retenção mínima recomendada: 14 dias (30 dias para produção com dados financeiros).
- Storage privado: cópia periódica dos objetos de `cf-media` (comprovantes, anexos) para bucket/ambiente separado.

## 3. Procedimento de restauração (executado pelo titular da infraestrutura)

1. Confirmar o incidente e congelar alterações (pausar automação em `cf_automation_controls` e desativar o agendador do cron).
2. Identificar o ponto de restauração (timestamp anterior ao incidente).
3. Criar um projeto/ambiente separado e restaurar nele primeiro (nunca restaurar direto em produção sem validação).
4. Validar no ambiente restaurado: contagens de `cf_workspaces`, `cf_clients`, `cf_charges`, `cf_charge_payments`, `cf_workspace_subscriptions`, `cf_client_portal_tokens` e integridade dos vínculos por `workspace_id`.
5. Validar Storage: links assinados de `cf-media` continuam funcionando.
6. Só então promover a restauração em produção, com registro de data, responsável e motivo.
7. Reativar automação e cron após conferência.

## 4. Teste de restauração

- Obrigatório testar em ambiente separado pelo menos a cada trimestre.
- Registrar data, responsável, tempo de restauração (RTO) e perda máxima aceitável (RPO).
- **Não executar restauração real nem operação destrutiva sem autorização do titular.**

## 4.1 Inventário e integridade (Etapa 28)

- `select public.cf_backup_health(null);` — contagens por tabela e objetos de `cf-media` (rodar na origem e no ambiente restaurado e comparar).
- `select * from public.cf_backup_integrity_checks();` — todas as linhas devem retornar `0`.
- Registrar conferências em `cf_backup_checks` e testes de restauração em `cf_backup_restore_tests`.
- Roteiro completo: `docs/fase28-backup-recuperacao.md`.

## 5. Responsabilidades

- Titular da conta: confirmar plano, backups, PITR, retenção, segredos e executar restaurações.
- Aplicação: mantém migrações aditivas, idempotência e logs de auditoria; não gerencia backups do provedor.
