# Etapa 47 — Auditoria final, segurança e prontidão para produção

Sistema auditado: **Connect Finance** — https://connectafinance.sysconnecta.com.br
Escopo: revisão de código, banco, segurança, finanças, integrações, planos/permissões e infraestrutura após as Etapas 40 a 46.
Nenhum módulo novo foi criado. Nenhum preço, limite, plano, domínio ou dado foi alterado.

## 1. Classificação final

**APROVADO COM RESSALVAS.**

Justificativa: os controles de segurança, isolamento multi-tenant, integridade financeira e autorização por plano/permissão estão implementados no servidor e verificáveis no código. As ressalvas são de **execução de testes com sessões reais** (cinco perfis, cinco planos, parceiro e portal) e de **dependências externas** (Mercado Pago, Evolution API, OpenAI, DNS/SSL, cron), que não podem ser comprovadas apenas por leitura de código.

## 2. Correções aplicadas nesta etapa

| # | Arquivo | Problema encontrado | Correção |
|---|---|---|---|
| 1 | `src/lib/cobra/cf-collection.server.ts` | Erro 500 devolvia `err.message` cru ao cliente (podia expor detalhe de SQL/rede) | Resposta 500 passa por `sanitizeErrorText` (remove tokens, chaves, e-mails e segredos) |
| 2 | `src/lib/cobra/cf-pix.server.ts` | Idem no processamento PIX | Idem |
| 3 | `src/lib/cobra/cf-webhook-mp.server.ts` | Idem no webhook Mercado Pago | Idem |
| 4 | `src/lib/cobra/cf-webhook-evo.server.ts` | Idem no webhook Evolution | Idem |
| 5 | `src/lib/cobra/advanced/public-api.server.ts` | Idem na API pública v1 | Idem |
| 6 | `src/lib/cobra/advanced/webhook-inbound.server.ts` | `payload` do webhook era gravado sem remoção de campos sensíveis | Máscara de `access_token`, `secret`, `api_key`, `authorization`, `x-signature`, `openai_key` etc. antes de gravar |
| 7 | `supabase/migrations/20261010120000_etapa47_auditoria_final.sql` | Não havia sonda única de auditoria final | Função `cf_final_audit_probe()` somente leitura, `SECURITY DEFINER` com `search_path` fixo, execução restrita a `service_role` |

## 3. Evidências por área

### 3.1 Autenticação e sessão
- `requireAuthenticatedUser` valida o JWT no Supabase Auth e exige `email_confirmed_at` (`supabase.server.ts`).
- `requireAuthContext` bloqueia vínculo `inactive`/`disabled` (HTTP 403) e empresa com `admin_status = 'suspended'` (exceto `global_admin`).
- Etapa 46: `job_role` restrito (`financeiro`, `cobranca`, `atendimento`, `leitura`) rebaixa o papel efetivo para `operator`, impedindo herança de privilégio administrativo do papel legado.
- CSRF de server functions ativo em `src/start.ts` (`createCsrfMiddleware`).

### 3.2 Autorização e permissões
- API interna (`cf-api.server.ts`): leituras e escritas chamam `assertCan(access, módulo, ação)`; ações administrativas chamam `assertAdminRole`.
- Cobranças/contratos/portal (`cf-collection.server.ts`): `assertAnyFeature` por recurso + `assertCan` por ação.
- PIX (`cf-pix.server.ts`): `assertFeature("int_mercadopago")` + `assertAdminRole`/`assertCan`.
- Administração da plataforma (`cf-admin.server.ts`): `requireGlobalAdmin` (RPC `has_role(..., 'global_admin')`) em todas as ações, incluindo `central-functional`.
- Parceiros (`partner.server.ts`): `requirePartnerSession` exige vínculo ativo, parceiro ativo e `approval_status = 'approved'`; `assertPartnerFeature` aplica a matriz central e exige `white_label_approved` para recursos `wl_*`.
- Matriz de recursos (`feature-access.server.ts`): três níveis (plano → override da empresa → permissão do usuário); empresa suspensa, recurso desativado ou bloqueado pelo admin não são liberados por override.

### 3.3 Segredos e criptografia
- Credenciais de Mercado Pago, Evolution e OpenAI são gravadas cifradas em AES-GCM com chave derivada de `SUPABASE_SERVICE_ROLE_KEY` (`crypto.server.ts`); nunca retornam em claro nas listagens (uso de `maskLast4`).
- Nenhum segredo de servidor é exposto ao cliente: apenas `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` são públicas.
- Nenhum `console.log` de dados sensíveis encontrado em `src/`.

### 3.4 Webhooks
- Mercado Pago: assinatura HMAC-SHA256 em tempo constante, com janela anti-replay (30 min passado / 5 min futuro) — `verifyMercadoPagoSignature`.
- Confirmação de pagamento **sempre** reconsulta `GET /v1/payments/{id}` e valida: método `pix`, moeda `BRL`, valor em centavos idêntico, `external_reference` idêntica e `collector_id` igual ao `mp_user_id` da empresa.
- Assinatura inválida ou segredo ausente responde 401 (nunca 200).
- Evolution: exige `tenant` + `secret` válidos, instância configurada, `auto_send_enabled`, idempotência por `event_id`, opt-out/consentimento LGPD e bloqueio de grupos/status.
- Eventos recebidos registrados em `cf_webhook_inbound_events` com status e `signature_valid`.

### 3.5 Uploads e Storage
- Bucket privado `cf-media`; allowlist de MIME (PNG, JPG, WEBP, PDF), limite de 5 MB, nome aleatório UUID.
- Caminho sempre `<workspaceId>/<pasta>/<arquivo>`; `isWorkspaceScopedPath` rejeita `..`, barra inicial e pasta de outra empresa.
- URLs assinadas com validade de 1 hora.

### 3.6 Portal do cliente
- Acesso somente por token resolvido no servidor (`resolvePortalToken`), com expiração e revogação.
- Rate limit por token e por IP em `cf_portal_rate_events` (view 120/min, generate-pix 10/min, verify-pix 20/min, create-request 8/5min, upload 10/5min, invalid_token 30/5min), respondendo 429.
- Dados filtrados pela matriz (`portal_basic`, `portal_charges`, `portal_payments`, `portal_contracts`, `portal_receipts`, `portal_support`).

### 3.7 Integridade financeira
- Valores armazenados em centavos inteiros (`amount_cents`, `paid_amount_cents`, `approved_discount_cents`).
- Confirmação de pagamento via RPC `cf_apply_mp_payment_status` (transacional, com lock) e transição `paid` detectada por comparação de status anterior.
- Confirmação no WhatsApp com claim atômico (`cf_claim_payment_confirmed_whatsapp`) — no máximo 1 envio por cobrança.
- Assinaturas: ativação idempotente (pagamento já aprovado não reaplica), bloqueio de rebaixamento (Vitalício nunca é substituído por mensal; plano superior não é rebaixado), estorno reverte comissão sem apagar histórico.
- Cobranças recorrentes de contrato idempotentes por código `CT-<contrato>-<competência>`.
- Comissões de parceiros idempotentes por referência e por nível hierárquico.
- API pública com `Idempotency-Key` persistida em `cf_api_idempotency_keys`.

### 3.8 Planos e limites
- Cinco planos oficiais conferidos por `checkOfficialPlans` (Gratuito R$ 0 com trial de 7 dias, Básico R$ 29,90, Pro R$ 39,90, Business R$ 69,90, Vitalício R$ 99,90 único e ilimitado).
- Limites aplicados no servidor por `assertWithinLimit` (`plan-limits.server.ts`).
- Matriz de recursos sincronizada por migrações das Etapas 33 e 43; lacunas detectadas por `cf_functional_isolation_probe()`.

### 3.9 Infraestrutura
- Backup/restauração: tabelas e funções das Etapas 28 e 45 (conferências, testes de restauração, inventário de Storage, prontidão de backup).
- Cron: rota pública `api.public.cf-cron-collection` protegida por segredo (`cron-auth.ts`).
- Saúde e alertas: Central de Saúde (Etapa 36) e alertas administrativos idempotentes por `dedupe_key`.
- SEO/SSR: rotas públicas renderizadas no servidor; áreas privadas com `noindex, nofollow`.
- PWA: service worker registrado apenas em HTTPS/localhost.

## 4. Testes executados nesta etapa

| Teste | Resultado |
|---|---|
| Revisão estática de todos os pontos de entrada de API (`cf-api`, `cf-collection`, `cf-pix`, `cf-portal`, `cf-admin`, `cf-upload`, `cf-webhook-mp`, `cf-webhook-evo`, `public-api`) | Executado — 6 pontos de vazamento de detalhe técnico corrigidos |
| Busca por `console.log/debug/info` em `src/` | Executado — nenhuma ocorrência |
| Busca por `dangerouslySetInnerHTML` / `eval` / `new Function` | Executado — apenas `ui/chart.tsx` (biblioteca shadcn, uso interno com CSS de tema) |
| Busca por segredos em variáveis `VITE_*` | Executado — apenas URL e chave publicável do Supabase |
| Verificação de `search_path` em funções `SECURITY DEFINER` | Instrumentado por `cf_final_audit_probe()` (executa no banco após a entrega) |
| Verificação de RLS, policies, PKs, índices, triggers, órfãos e centavos | Instrumentado por `cf_final_audit_probe()` (executa no banco após a entrega) |
| `tsc --noEmit`, `eslint`, `vite build`, `vitest run` | **Não executados neste ambiente** (sem shell). O workflow `.github/workflows/ci.yml` executa os quatro. |

## 5. Testes não executados (limitação real)

- Sessões reais dos cinco perfis (administrador geral, administrador de empresa, funcionário restrito, parceiro, cliente do portal) contra o ambiente publicado.
- Checkout real dos cinco planos e webhook real do Mercado Pago (proibido executar pagamentos reais).
- Envio real de mensagens WhatsApp (proibido).
- Consulta DNS/SSL do domínio de produção e verificação de variáveis de ambiente do servidor publicado.
- Execução do cron em produção.

## 6. Dependências externas pendentes

| Dependência | Situação |
|---|---|
| Mercado Pago (produção) | Código implementado e validado por leitura; requer credenciais de produção e webhook secret configurados por empresa |
| Evolution API | Código implementado; requer instância conectada e `auto_send_enabled` ativado pela empresa |
| OpenAI | Código implementado; requer chave válida cadastrada pela empresa |
| E-mail de suporte | Depende do provedor configurado em `support.server.ts` |
| DNS/SSL de domínios White Label | Depende do provedor de DNS do cliente |
| Cron | Depende do agendador externo chamando a rota com o segredo correto |

## 7. Riscos residuais

1. **Rate limiting ausente na API interna autenticada** (`cf-api.server.ts`): protegida por JWT e permissões, mas sem limite de requisições por usuário. Risco baixo; mitigável com limite por IP/usuário se houver abuso.
2. **Testes com sessões reais não executados**: a aprovação plena depende do roteiro de homologação com usuários de teste.
3. **`cf_final_audit_probe()` depende de execução no banco**: os números de RLS/órfãos/centavos só são conhecidos após a migração rodar.
4. **Dependência de serviços externos**: indisponibilidade de Mercado Pago, Evolution ou OpenAI afeta os fluxos correspondentes, sem bloquear o restante do sistema (falhas tratadas e registradas).

## 8. Plano de ação para itens pendentes

1. Executar `select public.cf_final_audit_probe();` no banco (service_role) e anexar o JSON ao relatório de homologação.
2. Rodar `tsc --noEmit`, `eslint`, `vite build` e `vitest run` localmente ou no CI e anexar a saída.
3. Executar o roteiro de homologação com um usuário de teste por perfil e um workspace por plano, registrando os códigos HTTP obtidos.
4. Confirmar no painel administrativo (Saúde e operações → Validação de produção / Testes funcionais) o estado de cada integração após configurar as credenciais de produção.
5. Publicar somente após os passos 1 a 4.
