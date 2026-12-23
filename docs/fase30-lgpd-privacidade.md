# Etapa 30 — LGPD, privacidade e documentação jurídica

Diagnóstico feito por inspeção estática do código e das migrações. **Nenhuma exclusão de dados foi executada e nenhum documento foi publicado automaticamente.** Este documento **não declara conformidade jurídica** — aponta o que existe, o que foi criado e o que depende de revisão por profissional habilitado.

## 1. Diagnóstico do que já existia

| Item | Situação encontrada |
| --- | --- |
| `cf_privacy_requests` | Tabela da Etapa 11 com tipo (`export`, `correction`, `deletion`, `consent`, `info`), status (`received`, `in_review`, `completed`, `rejected`), solicitante, assunto, detalhamento, base legal, nota de resolução e responsável. RLS por empresa/membro. |
| API `privacy` | `GET` lista + resumo; `POST` registra solicitação; `PATCH` altera status e nota. Sem protocolo, sem prazo, sem verificação de identidade, sem histórico. |
| Painel | `PrivacyPanel` (aba "LGPD e privacidade" em `/auditoria`) com formulário de registro e lista simples. |
| Exportação de dados | **Não existia.** Nenhuma função ou tela gerava os dados pessoais de um cliente. |
| Retenção | **Não existia.** Nenhuma visão de registros antigos por janela de retenção. |
| Documentos jurídicos | **Não existiam** Política de Privacidade nem Termos de Uso no produto; o rodapé usava links `mailto:`. |
| Controles existentes | Isolamento por `workspace_id` + RLS, permissões por perfil (`assertCan`), auditoria de acessos sensíveis (`cf_access_audit_logs`), bucket privado `cf-media` com URL assinada temporária, credenciais de integração cifradas (AES-GCM), revogação de tokens do portal (`revoked_at`), `noindex` em rotas privadas. |
| Integrações externas | Mercado Pago (pagamentos), Evolution API (mensagens), provedor de IA (análises). O envio de dados a esses serviços depende da configuração da empresa contratante. |

### Lacunas encontradas

1. Solicitação sem **protocolo**, sem **prazo de resposta** e sem **verificação de identidade**.
2. Sem **histórico de tramitação** das solicitações.
3. Sem **exportação** dos dados pessoais de um cliente (direito de acesso/portabilidade).
4. Sem **marca de guarda legal** nem **data de retenção** por solicitação.
5. Sem **contagem informativa** de registros antigos para apoiar decisão de retenção.
6. Sem **canal do titular** configurável por empresa.
7. Sem **documentos jurídicos** versionados (Política de Privacidade, Termos de Uso, Política de Cookies, Tratamento de Dados) nem páginas públicas.

## 2. O que foi implementado

### Migração `supabase/migrations/20260925120000_etapa30_lgpd_privacidade.sql` (aditiva, idempotente)

1. **Ampliação de `cf_privacy_requests`**: `protocol`, `due_at`, `identity_verified`, `verified_at`, `verified_by`, `legal_hold`, `legal_hold_reason`, `retention_until`, `source`, `updated_by` + índice por status.
2. **`cf_privacy_request_events`** — histórico de tramitação (criação, verificação de identidade, mudança de situação, exportação gerada).
3. **`cf_privacy_settings`** — configuração por empresa: responsável pela privacidade, e-mail e canal de contato, prazo de resposta (1–60 dias), retenção de referência (1–30 anos) e guarda legal padrão.
4. **`cf_privacy_documents`** — documentos jurídicos versionados por empresa (`privacy_policy`, `terms_of_use`, `cookie_policy`, `data_processing`), com status `draft`/`published`, versão e marcação `requires_legal_review`.
5. **RLS** nas três tabelas novas no mesmo padrão de membros da Etapa 11 (`cf_user_workspace_ids()` ou `global_admin`).
6. **`cf_privacy_export_client(p_workspace_id, p_client_id)`** — devolve em JSON os dados do cliente e seus registros relacionados (cobranças, pagamentos, contratos, solicitações do portal, mensagens agendadas e metadados dos tokens do portal — sem o segredo do token). Executável apenas por `service_role`.
7. **`cf_privacy_retention_candidates(p_workspace_id, p_years)`** — contagem **somente leitura** de registros mais antigos que a janela configurada. **Não exclui nada.**

### Código

- **`src/lib/cobra/advanced/privacy.server.ts`** — `GET` devolve solicitações, resumo (incluindo **prazo vencido**), configurações, documentos, histórico, retenção e lista de clientes. `POST` aceita as ações `create` (gera protocolo `LGPD-AAAAMMDD-XXXX` e calcula `due_at` pelo prazo configurado), `verify` (verificação de identidade), `export-client` (exportação auditada), `save-document`, `publish-document` e `save-settings`. `PATCH` atualiza situação, nota de resolução, guarda legal e data de retenção. Toda ação relevante grava em `cf_access_audit_logs` e no histórico da solicitação.
- **`src/services/advanced.ts`** — tipos `PrivacySettings`, `PrivacyDocument`, `PrivacyEvent`, `PrivacyRetention`, `PrivacyClientExport` e métodos `verify`, `exportClient`, `saveDocument`, `publishDocument`, `saveSettings`.
- **`src/components/ops/PrivacyPanel.tsx`** — reorganizado em três abas: **Solicitações do titular** (`privacy/PrivacyRequestsTab.tsx`), **Documentos jurídicos** (`privacy/PrivacyDocumentsTab.tsx`) e **Canal, prazos e retenção** (`privacy/PrivacySettingsTab.tsx`).
  - Solicitações: indicadores (total, em aberto, prazo vencido, concluídas, indeferidas), registro com vínculo a cliente, protocolo, prazo, verificação de identidade, mudança de situação, marcação de guarda legal e download da exportação em JSON.
  - Documentos: edição, versão, rascunho/publicação e marcação de revisão jurídica pendente.
  - Configurações: canal do titular, prazos, retenção e contagem informativa de registros antigos.
- **`src/lib/legal-content.ts`** — modelos estruturais dos quatro documentos, com aviso explícito de que são modelos e exigem revisão jurídica.
- **`src/routes/privacidade.tsx`** e **`src/routes/termos.tsx`** (novos) — páginas públicas de Política de Privacidade e Termos de Uso, acessíveis sem login (`__root.tsx`), com canonical/OG via `buildSeoHead`, incluídas no `sitemap.xml` e liberadas no `robots.txt`.
- **`src/components/public/landing/LandingFooter.tsx`** e **`src/components/public/PublicShell.tsx`** — links para `/privacidade` e `/termos`.

### Regras preservadas

- **Nenhuma exclusão automática.** A plataforma registra, tramita e informa; a eliminação depende de análise jurídica e das obrigações legais de guarda.
- Dados financeiros e históricos não são apagados por rotina.
- Exportação e contagem de retenção são somente leitura e restritas a `service_role` no banco.
- Isolamento por empresa mantido em todas as consultas e nas novas tabelas (RLS + filtro por `workspace_id`).
- Nenhum preço, plano ou condição comercial foi alterado.

## 3. Controles técnicos — situação

| Controle | Situação |
| --- | --- |
| Solicitação de acesso aos dados | Implementado (registro + exportação JSON do cliente vinculado). |
| Correção de dados | Registrada e tramitada; a correção é feita nos cadastros pelo painel. |
| Solicitação de exclusão | Registrada com guarda legal e retenção; **não executa exclusão automática**. |
| Exportação de informações | Implementado (`cf_privacy_export_client` + download JSON auditado). |
| Retenção de dados | Contagem informativa por janela configurável; decisão e execução dependem de revisão jurídica. |
| Revogação de acesso | Tokens do portal têm `revoked_at`; sessões e permissões por perfil. |
| Controle de permissões | `assertCan` por módulo/ação + RLS por empresa. |
| Registro de solicitações | `cf_privacy_requests` + `cf_privacy_request_events` + `cf_access_audit_logs`. |
| Proteção de anexos | Bucket privado `cf-media`, caminho validado por empresa, URL assinada temporária. |
| Separação de dados entre empresas | `workspace_id` em todas as tabelas + RLS. |

## 4. Documentos — situação

| Documento | Situação |
| --- | --- |
| Política de Privacidade | Modelo estrutural criado (`src/lib/legal-content.ts`) e página pública `/privacidade`. |
| Termos de Uso | Modelo estrutural criado e página pública `/termos`. |
| Política de Cookies | Modelo estrutural disponível no painel para publicação. |
| Informações sobre tratamento de dados | Modelo estrutural disponível no painel. |
| Canal de contato para privacidade | Configurável por empresa no painel; e-mail público exibido em `/privacidade`. |

**Pendências:** os textos são modelos de estrutura. Não inventam bases legais, prazos de retenção, compromissos contratuais nem declarações de conformidade. Precisam ser completados pela empresa contratante e revisados por profissional jurídico antes de qualquer afirmação de conformidade.

## 5. Recomendações para revisão jurídica

1. Definir as bases legais aplicáveis a cada finalidade (cobrança, mensagens, portal, IA).
2. Definir prazos de retenção por tipo de registro, considerando obrigações fiscais, contratuais e regulatórias.
3. Revisar o texto dos quatro documentos antes de publicar.
4. Definir o procedimento interno de atendimento ao titular (verificação de identidade, prazos e respostas).
5. Avaliar contratos e termos com os suboperadores (Mercado Pago, Evolution API, provedor de IA).
6. Definir política de cookies e consentimento, se aplicável ao negócio.
7. Definir o responsável (encarregado/DPO) e o canal oficial de privacidade.

## 6. Como acessar

- Painel: `/auditoria` → aba **LGPD e privacidade** (três subabas).
- Páginas públicas: `/privacidade` e `/termos` (disponíveis na prévia; no site publicado, após novo Publish).
