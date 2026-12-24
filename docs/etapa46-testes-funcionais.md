# Etapa 46 — Testes funcionais completos do Connect Finance

Data da revisão: 2026-10-09. Escopo: validação funcional de ponta a ponta dos módulos por perfil,
com correções de autorização no servidor e uma matriz de testes executável pela Central Administrativa.

## 1. O que foi executado de fato

- Inspeção do código de autorização: `supabase.server.ts`, `access.server.ts`, `feature-access.server.ts`,
  `cf-api.server.ts`, `cf-collection.server.ts`, `cf-portal.server.ts`, `portal-guard.server.ts`,
  `partner.server.ts`, `partner-commerce.server.ts`, `public-plan-checkout.server.ts`, `plan-limits.server.ts`.
- Verificação de dados reais no banco pela sonda `cf_functional_isolation_probe()` (somente leitura):
  RLS das tabelas `cf_*`, referências cruzadas entre empresas, permissões órfãs, overrides expirados,
  assinaturas vitalícias com recorrência, lacunas da matriz de planos, tokens do portal ativos/expirados/revogados.
- Conferência dos cinco planos oficiais em `cf_platform_plans` contra `src/lib/plans.ts`.
- **Não executado neste ambiente**: TypeScript, ESLint, build, Vitest, testes de endpoints e RLS com sessões
  reais dos cinco perfis. Esses itens ficam classificados como "não testado" ou "pendente externo" na matriz.

## 2. Correções aplicadas

| Módulo | Cenário | Regra esperada | Regra encontrada | Correção | Resultado |
|---|---|---|---|---|---|
| Funcionário | Leitura de módulos sem permissão | Perfil sem `view` não acessa nem por URL/endpoint | GET de `dashboard`, `clients`, `charges`, `transactions`, `leads`, `appointments`, `messages`, `knowledge`, `ai-config`, `workflow` não chamava `assertCan` | `cf-api.server.ts`: `assertCan(..., "view")` em toda leitura desses recursos | CORRIGIDO (código) |
| Funcionário | Ações administrativas com perfil restrito | `financeiro`, `cobranca`, `atendimento`, `leitura` não podem executar ação de administrador | `requireAuthContext` usava só o papel legado (`owner/admin/operator`); um `job_role` restrito com papel legado `admin` passava em `assertAdminRole` | `supabase.server.ts`: `job_role` restrito rebaixa o papel efetivo para `operator` | CORRIGIDO (código) |
| Administrador geral | Matriz de testes funcionais | Central deve registrar e exibir a matriz por módulo | Não existia | Nova tabela `cf_functional_test_runs` / `cf_functional_test_items`, endpoint `central-functional` / `central-functional-run` e aba "Testes funcionais" em `/administracao?section=functional` | IMPLEMENTADO |
| Segurança e isolamento | Sonda de isolamento | Detectar RLS ausente, vínculos cruzados e overrides expirados | Não existia verificação automática | Função SQL `cf_functional_isolation_probe()` (somente leitura, apenas contagens) | IMPLEMENTADO |

## 3. Matriz de testes

| Módulo | Cenário | Resultado esperado | Resultado encontrado | Evidência | Status | Correção necessária |
|---|---|---|---|---|---|---|
| Planos e checkout | Cinco planos oficiais | Gratuito R$ 0 (trial 7 dias), Básico R$ 29,90, Pro R$ 39,90, Business R$ 69,90, Vitalício R$ 99,90 único | Conferido em `cf_platform_plans` pela execução da sonda | `checkOfficialPlans` em `functional-tests.server.ts` | Aprovado (se sem divergência) / Reprovado (se divergir) | Nenhuma se aprovado |
| Planos e checkout | Vitalício sem recorrência | `next_due_at` e `ends_at` nulos | Contagem `lifetime_with_recurrence` | Sonda SQL | Aprovado se 0 | Normalização da Etapa 43 |
| Administrador geral | Matriz central de recursos | Catálogo e planos sem lacunas | `plan_matrix_gaps` e catálogo x `FEATURE_CATALOG` | Sonda SQL + `features.ts` | Aprovado se 0 | Sincronizar matriz |
| Administrador geral | Dashboard global, empresas, planos, assinaturas, parceiros, White Label, comissões, repasses, saúde, auditoria, privacidade, alertas, logs | Todas as seções acessíveis ao `global_admin` | Endpoints `central-*` e `partner*` exigem `requireGlobalAdmin`; seções presentes em `administracao.index.tsx` | Código `cf-admin.server.ts` | Parcial | Confirmar em sessão real de administrador global |
| Administrador da empresa | Dashboard, clientes, cobranças, contratos, recorrência, recebimentos, conciliação, relatórios, contas a pagar, fluxo de caixa, DRE, régua, campanhas, integrações, usuários | Operações permitidas ao proprietário/administrador | `assertCan` por módulo/ação e `assertAdminRole` nas ações administrativas | Código `cf-api.server.ts`, `cf-collection.server.ts` | Parcial | Confirmar em sessão real de administrador de empresa |
| Funcionário | Permissões individuais | 403 em ação não autorizada, mesmo por URL direta | Leitura e escrita passam por `assertCan`; perfil restrito não executa ação administrativa | `cf-api.server.ts`, `supabase.server.ts` | Parcial (corrigido) | Confirmar com sessão real de funcionário restrito |
| Cliente final | Portal: cobranças, pagamentos, contratos, PIX, solicitações, histórico, atendimento | Acesso somente ao próprio cliente e aos recursos habilitados | `resolvePortalToken` + filtros por recurso + rate limit por token/IP | `cf-portal.server.ts`, `portal-guard.server.ts` | Parcial | Confirmar com token real e token expirado |
| Cliente final | Revogação e expiração do acesso | Token expirado/revogado retorna 401 | Contagens de tokens ativos/expirados/revogados | Sonda SQL | Parcial | Confirmar com token expirado real |
| Parceiros e sub-revendedores | Cadastro, aprovação, convites, hierarquia, ofertas, comissões, estornos, carteira, repasses, domínios | Recursos especiais só com autorização expressa; comissões restritas à carteira | `assertPartnerFeature` por seção; comissões fora da carteira = 0 | `partner.server.ts`, sonda SQL | Parcial | Confirmar em sessão real de parceiro |
| Segurança e isolamento | RLS em todas as tabelas `cf_*` | Nenhuma tabela sem RLS | Lista `rls_disabled_tables` | Sonda SQL | Aprovado se vazio | Habilitar RLS nas listadas |
| Segurança e isolamento | Acesso cruzado entre empresas | Zero vínculos cruzados | Contagens `cross_tenant` | Sonda SQL | Aprovado se 0 | Corrigir vínculos |
| Segurança e isolamento | Usuário desativado, empresa suspensa, assinatura vencida, permissão revogada, override expirado | Bloqueio no servidor | Regras em `requireAuthContext`, `loadWorkspaceFeatureContext`, `subscriptionBlockReason` | Código + contagens da sonda | Parcial | Confirmar com sessões reais |
| Testes automatizados | TypeScript, ESLint, build, Vitest | Sem erros | Não executado neste ambiente; workflow `.github/workflows/ci.yml` cobre os quatro | `ci.yml` | Não testado | Rodar localmente ou no CI |
| Testes automatizados | Endpoints e RLS com sessões reais | Cobertura dos cinco perfis | Depende de usuários de teste e ambiente separado | — | Pendente externo | Executar roteiro de homologação |

## 4. Como executar a matriz

1. Entre como administrador global e abra `/administracao?section=functional`.
2. Clique em **Executar testes**. O sistema roda a sonda de isolamento, confere os planos oficiais e a matriz
   de recursos, grava a execução em `cf_functional_test_runs` / `cf_functional_test_items` e registra auditoria
   em `cf_platform_audit_logs` (`functional_tests.run`).
3. Nenhuma operação destrutiva, pagamento ou envio real é realizado. A publicação não é automática.

## 5. Observações

- Preços, limites, trial e condições comerciais não foram alterados.
- A migração `20261009120000_etapa46_testes_funcionais.sql` é aditiva e idempotente.
- A tela nova aparece na prévia do Lovable; no domínio publicado, somente após novo Publish/Update.
