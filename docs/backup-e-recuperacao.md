# Backup e recuperação — Connect Finance

Documento operacional da Etapa 17. **Nenhum backup é declarado aprovado sem evidência no painel do provedor (Supabase / Lovable Cloud).** O que está descrito abaixo é o procedimento e o checklist; a confirmação depende do titular da conta.

## 1. Configuração a confirmar no painel Supabase / Lovable Cloud

- [ ] Plano do projeto e se os backups automáticos diários estão habilitados.
- [ ] Frequência real dos backups e horário de execução (UTC).
- [ ] Retenção dos backups (quantos dias ficam disponíveis).
- [ ] Disponibilidade de PITR (Point-in-Time Recovery) e janela de recuperação.
- [ ] Se o Storage (`cf-media`) entra no backup do banco ou precisa de cópia separada.
- [ ] Onde ficam guardados os segredos de servidor (`LOVABLE_CRON_SECRET`, `LOVABLE_CRON_SECRET_PREVIOUS`, `CF_INTEGRATION_ENCRYPTION_KEY`, credenciais Mercado Pago e Evolution API) e quem tem acesso.
- [ ] Se existe alerta de falha de backup configurado no painel.

Registrar a data da conferência e o responsável no final deste arquivo.

## 2. Frequência e retenção recomendadas

| Item | Recomendação |
| --- | --- |
| Banco de dados | Backup automático diário + PITR quando disponível no plano |
| Retenção mínima | 14 dias (30 dias para produção com dados financeiros) |
| Storage privado `cf-media` | Cópia periódica dos objetos (comprovantes, anexos) para bucket/ambiente separado |
| Teste de restauração | Pelo menos a cada trimestre, em ambiente separado |

## 3. Procedimento de restauração (executado pelo titular da infraestrutura)

1. Confirmar o incidente e congelar alterações: pausar a automação em `cf_automation_controls` e desativar o agendador externo do cron.
2. Identificar o ponto de restauração (timestamp anterior ao incidente).
3. Criar um projeto/ambiente separado e restaurar **nele primeiro**. Nunca restaurar direto em produção sem validação.
4. Validar no ambiente restaurado as contagens e vínculos por `workspace_id` de: `cf_workspaces`, `cf_workspace_members`, `cf_clients`, `cf_charges`, `cf_charge_payments`, `cf_workspace_subscriptions`, `cf_client_portal_tokens`, `cf_collection_campaign_items`.
5. Validar o Storage: links assinados de `cf-media` continuam funcionando e o bucket segue privado (`public = false`).
6. Só então promover a restauração em produção, registrando data, responsável e motivo.
7. Reativar automação e cron após a conferência.

## 4. Restauração em ambiente separado

- Obrigatória antes de qualquer restauração em produção.
- Registrar data, responsável, tempo de restauração (RTO) e perda máxima aceitável (RPO).
- **Não executar restauração real nem operação destrutiva sem autorização do titular.**

## 5. Responsável pela operação

- **Titular da conta:** confirmar plano, backups, PITR, retenção e segredos; executar e autorizar restaurações.
- **Aplicação:** mantém migrações aditivas, idempotência e logs de auditoria; não gerencia backups do provedor.

## 6. Checklist periódico

- [ ] Conferir no painel se o último backup automático foi concluído com sucesso.
- [ ] Conferir se a retenção configurada atende à política definida.
- [ ] Conferir se o PITR continua habilitado (quando contratado).
- [ ] Testar restauração em ambiente separado e registrar o resultado.
- [ ] Revisar quem tem acesso ao painel e aos segredos.
- [ ] Confirmar que o agendador do cron está ativo e sem chamadas duplicadas.

## 7. Registro de conferências

| Data | Responsável | Item conferido | Resultado |
| --- | --- | --- | --- |
| — | — | — | Pendente de confirmação no painel do provedor |

## 8. Etapa 28 — registro no banco e inventário

A Etapa 28 acrescentou (migração `20260923120000_etapa28_backup_recuperacao.sql`, aditiva):

- `cf_backup_checks` — registro das conferências (`database`, `pitr`, `storage`, `secrets`, `retention`, `restore_test`, `cron`).
- `cf_backup_restore_tests` — registro dos testes de restauração em ambiente separado (RTO/RPO).
- `cf_backup_health(p_workspace_id)` — inventário de contagens por tabela + objetos de `cf-media` (comparar origem x restaurado).
- `cf_backup_integrity_checks()` — divergências de `workspace_id` entre tabelas relacionadas (esperado: 0 em todas).

Detalhes e roteiro completo em `docs/fase28-backup-recuperacao.md`. O backup do banco **não** inclui os objetos do bucket privado `cf-media` (comprovantes, anexos, contratos, logotipos): a cópia desse bucket precisa ser feita separadamente.
