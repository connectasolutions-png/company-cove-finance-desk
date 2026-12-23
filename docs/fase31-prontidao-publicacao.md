# Etapa 31 — Prontidão para publicação (go-live)

Diagnóstico feito por inspeção estática do código e das migrações. **Nada foi publicado, nenhum domínio foi cadastrado, nenhum agendador foi ativado e nenhuma credencial foi alterada.** O que depende do painel do provedor ou do titular está marcado como pendência manual.

## 1. Diagnóstico do que já existia

| Item | Situação encontrada |
| --- | --- |
| Central Administrativa | `/administracao` com 19 seções (dashboard global, empresas, assinaturas, financeiro, parceiros, white label, operações, SEO, integrações, auditoria, acessos). |
| Observabilidade | `cf_ops_events`, `cf_admin_alerts`, `summarizeOpsEvents` e painel `AdminOpsPanel` (global) + `OpsPanel` (por empresa). |
| Hub de operações | `central-ops-hub` consolida suporte, privacidade, webhooks, filas, alertas, IA, Evolution, Mercado Pago e solicitações do portal. |
| Backup | `cf_backup_checks`, `cf_backup_restore_tests`, `cf_backup_health`, `cf_backup_integrity_checks` (Etapa 28). |
| Privacidade | `cf_privacy_requests`, `cf_privacy_settings`, `cf_privacy_documents`, páginas públicas `/privacidade` e `/termos` (Etapa 30). |
| Domínios e SSL | `cf_partner_domains`, `cf_workspace_domains`, `cf_domain_health`, `cf_domain_verification_logs` (Etapa 29). |
| Cron | `/api/public/cf-cron-collection` com `LOVABLE_CRON_SECRET`, trava por empresa e registro em `cf_automation_runs` (Etapa 27). |
| Pagamentos | `cf_platform_mp_credentials` (global) e `cf_mp_credentials` (por empresa), webhook assinado (Etapa 26). |
| **Checklist de lançamento** | **Não existia.** Nenhuma visão consolidada de "pronto para publicar" nem registro das conferências manuais do titular. |

### Lacunas encontradas

1. Sem visão única de prontidão: cada verificação estava espalhada em uma tela diferente.
2. Sem registro de quem conferiu cada item manual (domínio, SSL, webhook do MP, agendador do cron, backup, revisão jurídica, publicação).
3. Sem indicação de quais pendências são **bloqueantes** para publicar e quais são apenas atenção.
4. Sem verificação automática da presença das variáveis de servidor obrigatórias (`LOVABLE_CRON_SECRET`, `CF_INTEGRATION_ENCRYPTION_KEY`, endereço público).

## 2. O que foi criado

**Migração** `supabase/migrations/20260926120000_etapa31_prontidao_publicacao.sql` (aditiva, idempotente):
- `cf_launch_checks` — checklist manual do titular (`check_key` único, área, rótulo, status `pending`/`ok`/`blocked`/`not_applicable`, observação, evidência, responsável e data).
- `cf_launch_check_events` — histórico de cada alteração do checklist (de/para, nota, ator, data).
- RLS: leitura apenas para `global_admin`; escrita exclusiva do backend (`service_role`).

**Backend** `src/lib/cobra/advanced/admin-launch.server.ts`:
- `central-launch` (GET) — devolve as verificações automáticas e o checklist manual com resumo (`ready`, contagem de OK/atenção/bloqueados e lista de bloqueantes pendentes).
- `central-launch-check` (POST) — grava o item do checklist, registra o evento em `cf_launch_check_events` e audita em `cf_platform_audit_logs`.
- Verificações automáticas (somente leitura; nunca retornam valor de segredo):
  - presença de `LOVABLE_CRON_SECRET`, `CF_INTEGRATION_ENCRYPTION_KEY` e `PUBLIC_APP_URL`/`VITE_SITE_URL`;
  - Mercado Pago da plataforma configurado e ambiente salvo;
  - empresas com instância da Evolution API selecionada;
  - execução do cron nas últimas 48h;
  - conferências de backup OK e testes de restauração aprovados;
  - documentos jurídicos publicados e canal do titular configurado;
  - falhas de webhook (24h), mensagens vencidas e alertas administrativos abertos;
  - domínios próprios aguardando DNS ou SSL (`cf_domain_health`).
- Checklist manual (12 itens): domínio e DNS, SSL emitido, credenciais de produção do Mercado Pago, webhook do MP, instância da Evolution conectada, agendador do cron ativo, backup confirmado, teste de restauração, revisão jurídica, canal do titular, envio de e-mails transacionais e publicação final no Lovable.

**Frontend:**
- `src/components/admin/AdminLaunchPanel.tsx` — painel com situação geral, contadores, verificações automáticas agrupadas por área e checklist manual com botões de status, observação e evidência.
- `src/routes/administracao.index.tsx` — nova seção **Prontidão para publicação** (`/administracao?section=launch`).
- `src/services/admin.ts` — tipos `LaunchAutoItem`, `LaunchManualItem`, `LaunchPayload` e métodos `centralApi.launch()` / `centralApi.saveLaunchCheck()`.
- `src/lib/cobra/cf-admin.server.ts` — despacho das ações `central-launch` e `central-launch-check` (após `requireGlobalAdmin`).

## 3. Como acessar

- Central Administrativa → **Prontidão para publicação** (`/administracao?section=launch`).
- Disponível na prévia; no site publicado, após novo **Publish → Update**.

## 4. Pendências do titular (não executadas nesta etapa)

1. Configurar `LOVABLE_CRON_SECRET`, `CF_INTEGRATION_ENCRYPTION_KEY` e `PUBLIC_APP_URL` no ambiente de servidor.
2. Cadastrar o domínio oficial, publicar os registros DNS e emitir o SSL.
3. Conferir as credenciais de produção do Mercado Pago e cadastrar o webhook `/api/public/cf-webhook-mp`.
4. Conectar a instância da Evolution API (ler o QR Code).
5. Ativar o agendador externo do cron (a cada 10 minutos).
6. Confirmar backup e retenção no painel do provedor e executar um teste de restauração em ambiente separado.
7. Revisar os documentos jurídicos com profissional habilitado e publicar o canal do titular.
8. Publicar no Lovable (Publish → Update) e marcar o item correspondente no checklist.

> Este documento não declara conformidade jurídica nem confirma backups, SSL ou agendamentos sem evidência no painel do provedor.
