# Fase 11 — Escalabilidade, Segurança e Auditoria Evolutiva

Documento técnico da revisão do Connect Finance após as Fases 6 a 10.
Não altera planos, preços, limites nem regras comerciais.

## 1. Arquitetura final

- **Frontend**: Vite + React + TypeScript + TanStack Router + Tailwind v4 + shadcn/ui.
  Rotas em `src/routes/*`, componentes de módulo em `src/components/<área>/*`,
  clientes de API em `src/services/*`.
- **Backend**: rotas server-side do TanStack Start (`src/routes/api.*`) que delegam
  para `src/lib/cobra/*.server.ts`. Cada módulo avançado tem um handler próprio
  (`advanced/<área>/index.server.ts`) e é despachado por `cf-collection.server.ts`
  via `resource=advanced&sub=<área>`.
- **Banco**: Supabase/Postgres com RLS por empresa (`cf_user_workspace_ids()`),
  tabelas `cf_*` e migrações aditivas em `supabase/migrations/`.
- **Integrações**: Mercado Pago (PIX e assinaturas), Evolution API (WhatsApp),
  provedor de IA opcional por empresa (chave cifrada), webhooks assinados.

## 2. Segurança — verificações realizadas

| Área | Situação | Evidência |
| --- | --- | --- |
| Autenticação | Sessão Supabase validada no servidor (`requireAuthContext`, `requireAuthenticatedUser`) | `supabase.server.ts` |
| Autorização por módulo | `assertCan(access, módulo, ação)` em todos os handlers avançados | `access.server.ts` |
| Administrador global | `requireGlobalAdmin` + `assertGlobalRole` antes de qualquer ação administrativa | `admin-access.server.ts` |
| RLS | Todas as tabelas `cf_*` novas das Fases 6–11 têm RLS habilitada e policy por empresa | migrações 06–11 |
| Isolamento entre empresas | Consultas filtram `workspace_id`; IA carrega dados via `loadIntelData` com escopo da empresa | `intelligence/data.server.ts` |
| Segredos | Chaves de IA, webhooks e integrações cifradas (`encryptSecret`), exibidas apenas mascaradas | `crypto.server.ts` |
| Uploads | MIME allowlist (PNG/JPG/WEBP/PDF), limite de 5 MB, caminho `workspace/folder/uuid.ext`, bucket privado com URL assinada | `cf-upload.server.ts`, `privateMedia.ts` |
| Portal do Cliente | Token opaco com hash no banco, expiração, revogação e registro de uso; agora também audita acesso negado | `portal.server.ts`, `cf-portal.server.ts` |
| API pública | Chave por hash, escopos, rate limit por minuto, versão por chave, idempotência | `public-api.server.ts` |
| Webhooks | Assinatura `X-CF-Signature`, deduplicação por `(webhook_id, dedupe_key)`, backoff e limite de tentativas | `webhooks.server.ts` |
| IA | Sem envio de dados entre empresas; cache por empresa; limite mensal; nenhuma decisão automática sobre clientes | `intelligence/*` |

### Correções aplicadas nesta fase

1. **Observabilidade de webhooks**: falhas de entrega passam a gerar evento operacional
   (`cf_ops_events`) com severidade progressiva.
2. **Observabilidade de IA**: erros de chamada ao provedor geram evento operacional.
3. **Observabilidade do cron**: falhas e execuções lentas da régua geram evento operacional.
4. **Auditoria de acesso ao Portal**: acessos válidos e negados são registrados em
   `cf_access_audit_logs`.
5. **Índices**: 13 índices compostos adicionados para cobranças, pagamentos, mensagens,
   contratos, clientes, webhooks, uso de API, uso de IA e auditoria.
6. **Alertas administrativos**: a Central Administrativa passa a derivar alertas
   idempotentes (webhooks com falha, mensagens vencidas, eventos críticos).

## 3. Backup e recuperação

- **Não há backup próprio da aplicação.** O Connect Finance usa o Supabase/Lovable Cloud;
  a política de backup, retenção e restauração é a do provedor do banco.
- **Verificação necessária**: confirmar no painel do Supabase o plano contratado, a
  frequência dos backups automáticos e a retenção (ex.: diário com 7 dias no plano Pro).
- **Responsabilidades**: o provedor garante o backup da infraestrutura; a empresa cliente
  é responsável por exportar seus dados (relatórios e listagens) quando precisar de cópia
  própria. O sistema oferece exportação em XLSX/PDF nos módulos de relatórios.
- **Restauração**: solicitação ao provedor (point-in-time recovery quando disponível no
  plano). Não há restauração self-service implementada nesta fase.
- **Integridade**: migrações são aditivas e idempotentes (`IF NOT EXISTS`), preservando
  os dados existentes.

## 4. LGPD e privacidade

- **Finalidade**: cobrança, gestão financeira, relacionamento e atendimento dos clientes
  da empresa contratante.
- **Minimização**: o Portal do Cliente expõe apenas cobranças, contratos e pagamentos do
  próprio cliente; a API pública expõe apenas os escopos autorizados.
- **Consentimentos**: registro de opt-out por cliente na régua de cobrança (Fase 8).
- **Direitos do titular**: nova aba **Observabilidade e Privacidade → LGPD e privacidade**
  (`/auditoria`) registra solicitações de exportação, correção, exclusão, consentimento e
  informações, com situação, responsável e histórico.
- **Exclusão**: não é automática; depende de análise e das obrigações legais de guarda
  (fiscal, contratual e regulatória). O sistema registra o pedido e o encaminhamento.
- **Aviso**: a existência desses recursos **não declara conformidade legal**; a adequação
  depende de política interna, contratos e avaliação jurídica da empresa controladora.

## 5. Observabilidade

- **Empresa**: `/auditoria` → aba **Observabilidade** (eventos por categoria e severidade,
  falhas de webhook, mensagens vencidas, erros de IA, consultas lentas ≥ 1,5s e status de
  disponibilidade).
- **Plataforma**: Central Administrativa → **Observabilidade e alertas** (visão global,
  alertas derivados e reconhecimento de alertas).
- **Tabelas**: `cf_ops_events`, `cf_admin_alerts`, `cf_access_audit_logs`.

## 6. Testes

- **Escritos e executados no ambiente**: `src/test/ops-phase11.test.ts` (classificação de
  disponibilidade, contagem por categoria/severidade, detecção de operações lentas).
- **Escritos em fases anteriores** (mantidos): regras financeiras, planos e limites,
  webhooks, portal, mensagens, IA, previsões, relatórios, CRM, contratos e APIs.
- **Não executados neste ambiente**: a suíte completa depende do runner do projeto
  (`vitest`); a execução local não foi realizada nesta revisão.

## 7. Pendências e riscos

| Item | Classificação | Observação |
| --- | --- | --- |
| Backup gerenciado depende do plano do provedor | Alto | Confirmar plano e retenção no painel do Supabase |
| Assinatura eletrônica sem provedor contratado | Médio | Registro manual de evidências (Fase 9) |
| Domínio próprio sem emissão automática de SSL | Médio | Verificação DNS real; SSL depende de configuração externa |
| Retenção/expurgo automático de dados antigos | Médio | Não implementado; definir política |
| Testes de RLS automatizados no banco | Médio | Cobertura atual é por código e migrações |
| Alertas administrativos sem notificação externa | Baixo | Visíveis apenas na Central Administrativa |

## 8. Prontidão para publicação

- **Código**: pronto para publicação após rodar a suíte de testes e o build no ambiente
  do projeto.
- **Operação**: recomendável confirmar backup do banco e revisar a política de retenção
  antes de atender volume maior de empresas.
- **Publicação**: não realizada nesta fase, conforme solicitado.
