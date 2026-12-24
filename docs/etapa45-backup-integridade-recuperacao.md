# Etapa 45 — Backup, integridade e recuperação (Connect Finance)

Documento operacional e plano de recuperação. **Nenhum backup, PITR ou restauração é declarado concluído sem evidência registrada no painel do provedor (Supabase / Lovable Cloud).** Esta etapa foi executada por inspeção estática e registro de procedimentos: nenhuma restauração, exclusão de backup ou operação destrutiva foi realizada, e nenhum segredo foi exibido ou gravado em logs.

## 1. Banco de dados

| Item | Situação | Como comprovar |
|---|---|---|
| Backup do Supabase | Depende do plano do projeto no painel do provedor | Registrar conferência `database` com evidência (data/hora e referência do backup) |
| Frequência | A confirmar no painel | Registrar conferência `frequency` (ex.: diária) |
| Retenção | A confirmar no painel | Registrar conferência `retention` com `retention_days` |
| PITR (Point-in-Time Recovery) | Depende do plano; não presumido | Registrar conferência `pitr` (OK ou não confirmado) |
| Integridade | Verificação automática disponível | `cf_backup_integrity_checks()` + `cf_backup_reference_integrity()` pelo painel (Backup e recuperação → Verificar integridade) |
| Restauração | Procedimento documentado (seção 4); teste depende de infraestrutura e autorização | Registrar teste em `cf_backup_restore_tests` (ambiente `separate`) |
| Responsável pela operação | A designar pelo titular | Registrar conferência `responsible` |

Recomendação: backup automático diário + PITR quando disponível; retenção mínima de 14 dias (30 dias para produção com dados financeiros).

## 2. Storage (arquivos) — separado do backup do banco

O backup do banco de dados **não** inclui os objetos do bucket privado `cf-media`. Os arquivos armazenados são:

| Tipo | Onde fica referenciado no banco |
|---|---|
| Comprovantes de cobrança | `cf_charges.receipt_path` |
| Comprovantes de pagamento | `cf_charge_payments.receipt_path` |
| Comprovantes de despesas | `cf_payables.receipt_path` |
| Anexos de atendimento | `cf_support_requests.attachment_path`, `cf_support_attachments.file_path` |
| Anexos do Portal do Cliente | `cf_portal_requests.attachment_path` |
| Mídias privadas (logos, clientes, cobranças) | `cf-media/<workspace_id>/<pasta>/<arquivo>` |

Controles adicionados:
- `cf_storage_inventory()` — inventário por bucket e por pasta do `cf-media` (quantidade de objetos e bytes), sem expor nomes de arquivos.
- `cf_backup_reference_integrity()` — compara caminhos gravados no banco com objetos existentes no bucket `cf-media` e aponta objetos fora da pasta da própria empresa.
- Conferência `storage` (existência de backup do Storage) e `storage_objects` (cópia dos objetos em local separado) no painel.

## 3. Segredos

- **`CF_INTEGRATION_ENCRYPTION_KEY` é preservada e nunca é exibida.** Ela cifra (AES-256-GCM, prefixo `cf2:`) as credenciais de integração: Evolution API (global e empresas), Mercado Pago da plataforma, provedor de IA. As credenciais Mercado Pago por empresa usam a derivação interna de `crypto.server.ts` a partir da chave de serviço do ambiente.
- O registro `cf_backup_secret_registry` guarda **apenas metadados** (nome, finalidade, onde fica, procedimento de recuperação, responsável pela rotação, situação da verificação). Nenhum valor de chave ou token é armazenado, exibido ou registrado em logs/auditoria.
- Recuperação: em qualquer restauração, copiar `CF_INTEGRATION_ENCRYPTION_KEY` do cofre/ambiente de origem para o ambiente restaurado **antes** de abrir credenciais. Se a chave for perdida, os textos cifrados não podem ser decifrados e as credenciais precisam ser cadastradas novamente.
- `LOVABLE_CRON_SECRET`, `LOVABLE_CRON_SECRET_PREVIOUS`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, variáveis `VITE_*` e `PUBLIC_APP_URL` seguem o mesmo registro (seção 3 do painel).

## 4. Procedimento de restauração em ambiente isolado

1. Confirmar o incidente e congelar alterações: pausar a automação em `cf_automation_controls` e desativar o agendador externo do cron.
2. Identificar o ponto de restauração (timestamp anterior ao incidente) e a origem do backup.
3. Criar um projeto/ambiente **separado** (nunca restaurar sobre o banco de produção) e restaurar nele primeiro.
4. Configurar no ambiente restaurado as variáveis próprias dele (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_*`) e copiar `CF_INTEGRATION_ENCRYPTION_KEY` do cofre de origem.
5. Validar no ambiente restaurado as contagens e vínculos por `workspace_id` (`cf_backup_health()` e `cf_backup_integrity_checks()`): `cf_workspaces`, `cf_workspace_members`, `cf_clients`, `cf_charges`, `cf_charge_payments`, `cf_workspace_subscriptions`, `cf_client_portal_tokens`.
6. Restaurar os objetos do Storage (`cf-media`) a partir da cópia separada e conferir com `cf_backup_reference_integrity()` — nenhum arquivo referenciado pode ficar ausente.
7. Validar que credenciais cifradas abrem no ambiente restaurado (sem exibir valores) e que links assinados do `cf-media` funcionam.
8. Registrar o teste em `cf_backup_restore_tests` (ambiente `separate`, origem, destino, integridade, RTO, RPO, problemas, evidência).
9. Só então, com autorização expressa do titular, promover a restauração em produção, com registro de data, responsável e motivo.
10. Reativar automação e cron após conferência.

## 5. Teste de recuperação

- Obrigatório em ambiente separado pelo menos a cada trimestre.
- Registrar: data, origem do backup, ambiente de destino, integridade, tempo de recuperação (RTO), perda máxima aceitável (RPO), problemas encontrados e resultado.
- **Situação atual: PENDENTE** — depende de infraestrutura de ambiente separado e autorização do titular. Nenhuma restauração foi executada nesta etapa.

## 6. Central administrativa

- Nova área **Backup e recuperação** na Central Administrativa (`/administracao?section=backup`), com: prontidão real, conferências com evidência, registro de teste de restauração em ambiente separado, verificação de segredos (sem valores), integridade de vínculos e referências do Storage, inventário do Storage e histórico.
- A Central de Saúde (plataforma e empresa), a Validação de produção e a Prontidão para publicação passaram a usar `cf_backup_readiness()`: uma conferência só conta como **OK** quando tem evidência registrada e menos de 30 dias; o teste de restauração só é válido em ambiente separado, com evidência e menos de 90 dias. Configuração cadastrada sem evidência **não** indica backup concluído.

## 7. Responsáveis, dependências e riscos

| Papel | Responsabilidade |
|---|---|
| Titular da conta (Supabase / Lovable Cloud) | Confirmar plano, frequência, retenção, PITR e executar restaurações no painel do provedor |
| Administrador geral | Registrar conferências com evidência, verificar segredos, executar verificação de integridade e registrar testes de restauração |
| Responsável técnico designado | Manter o cofre de segredos e o procedimento de recuperação atualizados |

Dependências externas: painel do provedor (backup/PITR/Storage), cofre de segredos, ambiente separado para teste de restauração.
Riscos: perda de `CF_INTEGRATION_ENCRYPTION_KEY` (credenciais cifradas ficam irrecuperáveis); backup do banco sem cópia do Storage (arquivos ausentes); restauração direta em produção sem validação; retenção curta demais para dados financeiros.

## 8. Evidências

- Migração: `supabase/migrations/20261008120000_etapa45_backup_integridade_recuperacao.sql` (aditiva e idempotente).
- Backend: `src/lib/cobra/advanced/backup-recovery.server.ts` (ações `central-backup*`), integrado em `cf-admin.server.ts`.
- Painel: `src/components/admin/AdminBackupPanel.tsx`, seção `backup` em `src/routes/administracao.index.tsx`.
- Saúde/validação/prontidão: `admin-health.server.ts`, `health.server.ts`, `validation-checks.server.ts`, `admin-launch.server.ts` usando `cf_backup_readiness()`.
