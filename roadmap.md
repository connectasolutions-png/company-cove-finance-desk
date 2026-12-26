# Connect Finance 2.0 — preparação inicial

## Correção da compilação da prévia
- [x] Corrigir todos os erros de tipos sem remover validações ou funcionalidades.
- [x] Verificar compilação, 46 testes pontuais, navegação da prévia e revisão independente sem achados críticos ou altos.

## Etapa 80 — Regra 50/30/20 e ajuda para economizar
- [x] **Banco de dados** — `supabase/migrations/20261101120000_etapa80_regra_50_30_20.sql`: tabela `cf_budget_rule_settings` por workspace (percentuais, renda de referência, reclassificação de categorias e observações) com RLS por membro da empresa.
- [x] **Servidor** — `src/lib/cobra/advanced/planning/budget-rule.server.ts`: cálculo da regra 50/30/20 sobre os lançamentos reais do mês (ou renda de referência), classificação automática de categorias por palavras-chave, aderência por faixa, pontuação, evolução de 6 meses, dicas para economizar e persistência da configuração. Rota `section=budget-rule` em `planning/index.server.ts`.
- [x] **API** — `src/services/advanced.ts`: `advancedApi.planning.budgetRule(month)` e `saveBudgetRule(payload, month)` com os tipos `PlanningBudgetRulePayload`, `PlanningBudgetRuleBucket` e `PlanningBudgetRuleCategory`.
- [x] **Interface** — `src/components/planning/BudgetRulePanel.tsx`: nova aba **Regra 50/30/20** em Planejamento com cartões de base de cálculo, despesas, sobra e aderência; barras por faixa (Necessidades, Desejos, Reserva); dicas de economia; classificação editável das categorias; evolução de 6 meses; botão "Criar meta de reserva" e atalho para o agente de ajuda.
- [x] **Agente de ajuda com IA** — `src/lib/cobra/advanced/help-agent.server.ts`: novo tópico "Regra 50/30/20 e ajuda para economizar", seção no Guia de Uso oficial, sugestão rápida e orientação no prompt do sistema. `HelpAgentWidget.tsx`: nova pergunta sugerida.
- [x] **Página pública e guia** — `src/components/public/landing/LandingBudgetRule.tsx`: seção com as três faixas, mini-simulador de renda e dicas; incluída em `/` (SalesPage) e `/site` (LandingPage). Nova pergunta no FAQ (`landingData.ts`) e seção no Guia do usuário (`public/guia.html`).

## Etapa 79 — Agente de ajuda com IA
- [x] **Servidor** — `src/lib/cobra/advanced/help-agent.server.ts`: agente de ajuda com base de conhecimento de 18 tópicos do sistema (primeiros passos, cobranças PIX, clientes, WhatsApp/Evolution, automação e anti-ban, IA, planos, portal do cliente, financeiro, conciliação, contratos, CRM/agenda, relatórios, integrações/API, equipe, segurança/LGPD, White Label/parceiros e suporte). Responde sempre pela base determinística (sem custo, em todos os planos) e complementa com IA generativa pelo serviço central (`runCentralAiCall`, recurso `int_ai`) quando o provedor da empresa está ativo, com consentimento e dentro dos limites; em qualquer bloqueio ou falha, cai para a base.
- [x] **API** — `src/lib/cobra/cf-collection.server.ts`: novo sub `help-agent` (não exige `int_ai`, disponível para todos os planos). `src/services/advanced.ts`: `advancedApi.helpAgent.ask(question, history)` e tipo `HelpAgentAnswer`.
- [x] **Interface** — `src/components/HelpAgentWidget.tsx`: botão flutuante "Ajuda com IA" no canto inferior direito com chat, sugestões de perguntas, passo a passo, links diretos para a tela correspondente, selo "Resposta gerada por IA" e fallback para o guia do usuário. Incluído no `Layout.tsx` (todas as telas internas).

## Etapa 78 — Reformulação comercial dos planos e diferenças explícitas entre eles
- [x] **Metadados comerciais dos planos** — `src/lib/plans.ts`: cada plano oficial ganhou posicionamento (`tagline`), público indicado (`audience`), selo (`badge`), herança de recursos (`inheritsFrom`), limite mensal de IA (`aiLimitMonth`), permissão de White Label e domínio próprio. Novos utilitários: `PLAN_ORDER`, `planRank`, `isUpgrade`, `storeSelectedPlan`/`readSelectedPlan`/`clearSelectedPlan` e `requestPlanCheckout`.
- [x] **Cartões de plano reformulados** — `src/components/public/landing/PlanCard.tsx`: grade de limites com Clientes, Usuários, Cobranças, Mensagens, instâncias de WhatsApp e consumo de IA/mês; selo de White Label; linha "Inclui tudo do plano X"; lista de recursos incluídos, condicionais e não incluídos; CTA destacado no plano recomendado.
- [x] **Comparativo reformulado** — `src/components/public/landing/PlanComparisonTable.tsx`: quatro blocos de diferenças essenciais (Gratuito → Básico → Pro → Business → Vitalício) sempre visíveis e novas linhas de comparação (instâncias de WhatsApp, IA/mês, Evolution API própria, White Label/domínio próprio e nível de acesso administrativo).
- [x] **Matriz de recursos alinhada** — `src/lib/planComparison.ts`: IA bloqueada no Gratuito/Básico e incluída do Pro em diante; API pública e webhooks no Business/Vitalício; White Label e parceiros no Business (mediante liberação) e incluídos no Vitalício; notas de cada plano atualizadas.
- [x] **Diferenças de acesso por plano na Administração** — `src/lib/adminTiers.ts`: listas de seções exclusivas do White Label, capacidades e descrição de cada nível (`full`/`basic`/`none`), rótulos curtos e `lockedSectionsFor`. `src/routes/administracao.index.tsx`: painel comparando o que está liberado no acesso básico e o que é exclusivo do White Label, com contagem de seções bloqueadas e botão para ver planos/ativar White Label.
- [x] **Tela Minha Assinatura** — `src/routes/assinatura.tsx`: cartões de upgrade/downgrade com selos "Atual"/"Upgrade", limites, IA/mês, WhatsApp e White Label por plano, destacando o plano atual.
- [x] **Administração de planos** — `src/components/admin/features/FeaturesPlansTab.tsx`: resumo do plano exibe WhatsApp, IA/mês, White Label e domínio próprio, além do posicionamento comercial exibido na página pública.
- [x] **Banco de dados** — `supabase/migrations/20261031120000_etapa78_reformulacao_planos_diferencas.sql`: atualiza descrições e metadados comerciais dos cinco planos oficiais, garante os recursos de White Label/parceiros/IA/API no catálogo e grava a matriz de recursos por plano (IA a partir do Pro, API/Webhooks no Business, White Label no Business como `admin_only` e incluído no Vitalício), com registro no histórico da matriz.

## Etapa 76 — Ganhos rápidos de produto: onboarding no primeiro acesso, estados vazios com CTA e rotas mais leves
- [x] **Onboarding no primeiro acesso** — `src/components/engagement/OnboardingWizard.tsx`: o assistente de configuração abre automaticamente uma única vez por navegador quando a implantação ainda não foi concluída (`progress_pct < 100` e não dispensado), com botão "Ocultar" para quem quiser fechar o checklist antes de terminar.
- [x] **Estados vazios com CTA** — `src/components/advanced/PageHeader.tsx`: `EmptyState` agora aceita `action` (botões/links). Aplicado em Clientes, Cobranças, Financeiro, CRM (lista), Agenda, Contratos, Despesas (contas, fornecedores, centros de custo), Relatórios (recebimentos, inadimplência, régua) e Mensagens (agendamentos): quando não há filtro ativo, o texto orienta o primeiro passo e oferece o botão de ação; quando há filtro, oferece "Limpar filtros".
- [x] **Rotas mais leves (carregamento sob demanda)** — novo `src/components/LazyPanel.tsx` (`LazyBoundary` + esqueleto de carregamento). Painéis pesados passaram a ser baixados só quando a aba/painel é exibido: Conciliação (`PixRobustezPanel`, `PspCenterPanel`, `BankReconciliationPanel`, `FiscalPanel`), Executivo, Relacionamento, Planejamento, Inteligência (12 painéis), Integrações (7 painéis), Administração (27 seções) e os modais/painel de Cobranças (`PixChargeModal`, `ChargeActionsModal`, `SmartCollectionPanel`).
- [x] **Automação dividida por aba** — `src/routes/automacao.tsx` passou de 1.907 para ~300 linhas: cada aba virou um componente próprio em `src/components/automation/` (`AutomationSingleTab`, `AutomationBulkTab`, `AutomationAntiBanTab`, `AutomationTemplatesTab`, `AutomationAiTab`, `AutomationHistoryTab`), carregado sob demanda com `React.lazy` + `LazyBoundary`. A barra de cotas, as abas e o carregamento dos dados permanecem na rota.

## Etapa 75 — Auditoria de segurança, SEO e alinhamento do site institucional
- [x] **Segurança** — `src/lib/cobra/cors.server.ts`: CORS restritivo (apenas a própria origem e domínios configurados; localhost só fora de produção) e cabeçalhos `nosniff`/`Referrer-Policy` nas respostas JSON.
- [x] **Segurança** — `src/server.ts`: cabeçalhos de segurança globais em todas as respostas (CSP `frame-ancestors`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `HSTS`).
- [x] **Segurança** — `src/lib/cobra/cf-upload.server.ts`: validação da assinatura real do arquivo (PNG/JPEG/WEBP/PDF) antes de gravar no Storage, impedindo arquivos disfarçados.
- [x] **Segurança** — `src/routes/api.public.cf-analytics.ts`: rate limit persistente por IP (120/min) além do limite por sessão e limite de tamanho do metadado.
- [x] **Segurança** — `src/routes/api.public.cf-report-file.ts`: rate limit por IP (30/min), allowlist de MIME e download sempre como anexo.
- [x] **Segurança** — `src/routes/api.public.cf-promo.ts`: limita o tamanho dos campos recebidos de visitantes anônimos.
- [x] **Segurança** — `src/lib/cobra/portal-guard.server.ts` e `src/lib/cobra/rate-limit.server.ts`: IP prioriza cabeçalhos de borda confiáveis (`cf-connecting-ip`/`x-real-ip`), dificultando falsificação via `x-forwarded-for`.
- [x] **SEO** — `src/routes/robots[.]txt.ts`: libera `/vendas` e `/site` e bloqueia `/seguranca`, `/executivo`, `/financeiro` e `/planejamento`.
- [x] **SEO** — `src/lib/seo.ts`: `/seguranca` e `/executivo` adicionados às rotas privadas (noindex).
- [x] **SEO** — `src/routes/index.tsx`: canonical de `/` aponta para `/vendas` (página de vendas pública), evitando conteúdo duplicado.
- [x] **Site institucional alinhado ao sistema** — `landingData.ts`, `LandingPlans.tsx`, `LandingPage.tsx`, `LandingReferralSection.tsx`: textos atualizados para refletir os recursos reais — Mercado Pago, Pagar.me e Stripe; API v1 e v2; PWA com push e modo offline; 2FA; rate limit persistente; validação de uploads.

## Etapa 74 — Página de vendas antes do site institucional
- [x] Nova página de vendas pública em `/vendas` (`src/routes/vendas.tsx` + `src/components/public/sales/SalesPage.tsx`, `SalesHero.tsx`, `SalesSections.tsx`): dor do cliente, solução, como funciona em 3 passos, diferenciais verificáveis, planos oficiais com checkout PIX, perguntas frequentes, acesso (login/cadastro) e CTA final.
- [x] O site institucional completo (landing original) passou a ter rota própria em `/site` (`src/routes/site.tsx`), com SEO, JSON-LD e canonical próprios.
- [x] Visitantes não autenticados em `/` agora veem a página de vendas (`src/components/LoginPage.tsx`); usuários autenticados continuam no dashboard.
- [x] `/vendas` e `/site` incluídas nas rotas públicas renderizadas no servidor (`src/routes/__root.tsx`), no sitemap (`src/routes/sitemap[.]xml.ts`) e na navegação pública (`LandingHeader.tsx`, `PublicShell.tsx`).
- [x] Estilo `.cf-sales-hero` adicionado em `src/styles.css` mantendo a identidade visual existente.

## Etapa 73 — Auditoria de melhoria: tempo real e ajuda contextual
- [x] Atualização em tempo real (Supabase Realtime): novo hook `src/hooks/useRealtimeRefresh.ts` assina `cf_charges` e `cf_charge_payments` filtrados pela empresa atual, com debounce e falha silenciosa. Aplicado no painel inicial (`src/routes/index.tsx`) e na lista de cobranças (`src/routes/cobrancas.tsx`) — pagamentos confirmados aparecem sem recarregar a página.
- [x] Nova migration `20261030120000_etapa73_realtime_ajuda_contextual.sql`: publica `cf_charges` e `cf_charge_payments` na publicação `supabase_realtime` e define `REPLICA IDENTITY FULL` (a RLS existente continua isolando por empresa).
- [x] Central de ajuda contextual: novo `src/components/HelpButton.tsx` no cabeçalho (`Layout.tsx`) abre `/guia.html` já na seção do módulo atual (cobranças, clientes/financeiro, CRM/agenda, automação/IA, integrações, segurança ou primeiros passos).
- [x] Auditoria de código: nenhum `TODO`/`FIXME`/`console.log` pendente em `src/`; roadmap revisado.
- [ ] Pendências externas: Publish → Update no Lovable; chaves VAPID de produção; credenciais reais dos PSPs secundários; revisão jurídica dos documentos; backup verificado + teste de restauração.

- [x] Inspecionar o CobraFlow e confirmar Vite/React Router e quatro migrações SQL como origem.
- [x] Adaptar para TanStack Start com autorização do proprietário, preservando oito áreas e identidade visual.
- [x] Conectar Lovable Cloud, aplicar seis migrações e verificar 18 tabelas públicas com RLS.
- [x] Preparar perfis, confirmação obrigatória de e-mail, recuperação e sessão; verificar bloqueio de páginas e logout.
- [x] Preparar administração global separada, promoção controlada e auditoria; verificar rejeição de autopromoção.
- [x] Verificar gravação, leitura, isolamento entre duas empresas, oito páginas, 27 testes, lint e compilação; remover registros temporários.
- [x] Registrar inventário, relatório e pendências externas, sem iniciar Fase 0.
- [x] Administrador principal confirmado: conta autenticada e acesso global verificados na prévia. Entrega real de e-mails não foi exercitada nesta fase.
- [x] Proprietário confirmou início com banco vazio, sem dados/usuários anteriores ou dados ilustrativos persistidos.
- [ ] Proprietário: configurar integrações externas e callbacks após publicação; testes reais de pagamentos/WhatsApp não executados nem autorizados nesta etapa.
- [ ] Validação dependente de interação real: link de recuperação por e-mail e upload privado com arquivo do usuário.
- [x] Evolution API central da plataforma fixada no servidor (`evolution-central.server.ts`): modo plataforma é o padrão do White Label, sem exigir URL/API Key do comprador. A configuração por empresa permanece opcional em Administração → Integrações → Evolution API.

## Fase 0 — Administração e Evolution API
- [x] Central global com autorização de servidor e políticas, visão geral, empresas, acessos, planos, limites, configurações e histórico.
- [x] Configuração Evolution segura global e por empresa; estados e auditoria.
- [x] Ações Evolution 2.x implementadas e testadas com respostas simuladas conforme documentação, sem envios.
- [x] Evolution API central da plataforma fixada no servidor (`evolution-central.server.ts`): modo plataforma é o padrão do White Label, sem exigir URL/API Key do comprador. A configuração por empresa permanece opcional em Administração → Integrações → Evolution API.
- [x] Verificações pontuais: 20 testes relacionados, navegador com administrador e conta comum, gravação temporária/limites/auditoria e revisão de segurança. Registros temporários removidos.

## Etapa 1 — Evolution e apresentação pública
- [x] Corrigir divergências entre ambiente global e empresa, confirmar gravação e recuperação com retorno visível.
- [x] Unificar validação/credenciais, verificar estado/QR e erros sem segredos, preservar isolamento.
- [x] Modernizar apresentação Connect Finance com demonstração das telas reais e acesso/cadastro existentes.
- [x] Executar verificações pontuais e documentar causa, serviços corrigidos e pendências, sem publicar.

- [x] Evolution central da plataforma em uso; a empresa pode conectar a própria instância (opcional) e confirmar conexão/QR em Administração → Integrações → Evolution API.
- [x] Proprietário informou os cinco planos, preços e condições; apresentação pública atualizada sem ativar contratação ou pagamentos.

## Correção do erro 404 no WhatsApp
- [x] Confirmar a causa: URL da empresa apontava para /manager, o painel web, em vez da API.
- [x] Corrigir o endereço salvo e normalizar o endereço do painel nos serviços Evolution.
- [x] 26 testes pontuais passaram; consulta na tela encontrou cobrancasolutions com estado open, sem gerar cobranças ou enviar mensagens.

## Etapa 68 — Segurança, pagamentos, PWA e mobile (estado atual)
- [x] Evolution API central da plataforma fixada no servidor (`evolution-central.server.ts`): modo plataforma é o padrão do White Label, sem exigir URL/API Key do comprador.
- [x] PWA instalável: manifest completo, ícones 192/512/maskable, service worker com cache leve e página offline.
- [x] Rate limiting na API interna (`cf-api.server.ts`, 300 req/min por usuário) e no endpoint público de indicações (`cf-promo`, 60 req/min por IP), com resposta 429 e cabeçalhos `Retry-After`/`X-RateLimit-*`.
- [x] Adaptadores reais Pagar.me (API v5 Orders) e Stripe (Payment Intents BRL) em `psp/adapters.server.ts`, com criação, consulta, cancelamento, estorno e verificação de credencial; webhooks reconhecidos em `psp/webhook.server.ts`.
- [x] Mercado Pago permanece o provedor principal em produção; os novos adaptadores ficam disponíveis como opção secundária na tela de PSPs.
- [x] Notificações push no PWA: service worker com eventos `push`/`notificationclick`, hook `usePushNotifications` e botão "Ativar notificações" na Central de notificações (notificação local sem VAPID; Web Push com `VITE_VAPID_PUBLIC_KEY`).
- [x] SEO revisado: `/cadastro` com `buildSeoHead` completo (canonical, OG, JSON-LD), incluído em `robots.txt` e `sitemap.xml`; imagem OG com dimensões e alt padrão.
- [x] LGPD e Termos de Uso revisados: papéis controlador/operadora, bases legais, segurança e incidentes (ANPD), seção de limites de responsabilidade da plataforma.
- [x] Base do aplicativo mobile: PWA instalável com atalhos rápidos, `display_override`, safe-area e navegação mobile (drawer lateral) prontos para empacotamento (Capacitor/WebView) ou uso como app instalado.
- [ ] Pendências externas: chave VAPID de produção para Web Push real; credenciais Pagar.me/Stripe por empresa; revisão jurídica dos documentos por profissional habilitado; Publish → Update no Lovable.

## Etapa 72 — Rate limit público persistente, saúde PWA/rate limit, testes Pagar.me/Stripe e bloqueio por plano
- [x] Rate limit persistente no endpoint público de promoções/indicações (`api.public.cf-promo.ts`): passa a usar o contador no banco (`cf_rate_limit_hit`) compartilhado entre instâncias, com fallback automático para memória.
- [x] Saúde do PWA/Web Push e do rate limit persistente no painel administrativo: `admin-health.server.ts` consulta `cf_push_subscriptions`, `cf_push_sent` e `cf_rate_limit_hits` e devolve os blocos `pwa` e `rate_limit`; `AdminHealthPanel.tsx` exibe assinaturas ativas, empresas com push, envios 24h, chaves VAPID e requisições contabilizadas por origem.
- [x] Testes automatizados dos adaptadores Pagar.me (API v5 / Orders) e Stripe (Payment Intents em BRL) em `src/test/psp-pagarme-stripe.test.ts`, cobrindo criação PIX/boleto, status pago, erros HTTP, consulta, cancelamento, estorno e verificação de credencial com respostas simuladas.
- [x] Bloqueio efetivo dos novos recursos por plano: `push` exige `pwa_push` no servidor; API v2 exige `int_api_v2`; fila offline do PWA respeita `pwa_offline`; 2FA na tela de segurança respeita `sec_2fa`; botão de notificações push oculto quando o recurso não está incluído.
- [x] Nova migration `20261029120000_etapa72_bloqueio_recursos_planos.sql`: `int_api_v2` bloqueado em Gratuito/Básico/Pro e incluído em Business/Vitalício; `pwa_push`, `pwa_offline` e `sec_2fa` incluídos em todos os planos; função de limpeza do rate limit reforçada.
- [x] Matriz pública de comparação de planos (`planComparison.ts`) atualizada com os novos recursos e suas categorias.
- [ ] Pendências externas: Publish → Update no Lovable; chaves VAPID de produção; credenciais reais dos PSPs secundários; revisão jurídica dos documentos.

## Etapa 71 — Auditoria final consolidada
- [x] Nova migration `20261028120000_etapa71_auditoria_final_consolidada.sql`: função somente leitura `cf_final_audit_consolidated()` (RLS, policies, chaves primárias, funções SECURITY DEFINER sem search_path, integridade financeira em centavos, vínculos órfãos, planos/catálogo, PWA/push, rate limit, integrações, webhooks, backup, privacidade e auditoria) e tabela `cf_final_audit_runs` para histórico, com acesso exclusivo do backend.
- [x] Novo `src/lib/cobra/advanced/final-audit.server.ts`: consolida a sonda do banco, o relatório de prontidão (Etapa 60) e o checklist de validação (Etapa 39) em um único relatório com bloqueadores, pendências externas e situação geral; ações `central-final-audit`, `central-final-audit-run` e `central-final-audit-history` roteadas em `cf-admin.server.ts`.
- [x] Novo painel `src/components/admin/AdminFinalAuditPanel.tsx` na seção "Publicação e qualidade → Auditoria final" (`adminSections.ts` e `administracao.index.tsx`), com métricas, itens por área, bloqueadores e histórico das execuções.
- [x] Textos desatualizados corrigidos: `LandingTrust.tsx`, `admin-launch.server.ts`, `validation-checks.server.ts` e `AdminValidationPanel.tsx` deixam de dizer "modelos estruturais" / "esta etapa não autoriza publicação" e passam a orientar a revisão profissional e a publicação manual no Lovable.
- [ ] Pendências externas que só o titular resolve: Publish → Update no Lovable; chaves VAPID de produção; credenciais reais dos PSPs secundários e homologação das integrações; revisão jurídica por profissional habilitado; backup verificado + teste de restauração; confirmação de e-mail/recuperação com caixa real.

## Etapa 69 — Web Push real, fila offline, rate limit persistente e limpeza
- [x] Web Push real (RFC 8291 + VAPID ES256) sem dependências externas em `src/lib/cobra/push.server.ts`: cifra `aes128gcm`, assinatura VAPID e envio para os endpoints inscritos.
- [x] Tabelas `cf_push_subscriptions` e `cf_push_sent` (migration `20261027120000_etapa69_push_offline_ratelimit.sql`), com RLS por usuário e controle de reenvio.
- [x] Endpoint autenticado `cf-collection → advanced → sub=push` (assinar, cancelar, testar e status) e endpoint público `GET /api/public/cf-push` (apenas chave pública VAPID).
- [x] Envio automático no cron (`api.public.cf-cron-collection.ts`): notificações novas da empresa são enviadas por push uma única vez, com desativação automática de assinaturas expiradas (404/410).
- [x] Botão "Testar" no `PushNotificationToggle` e leitura da chave VAPID pelo servidor (funciona com `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` ou `VITE_VAPID_PUBLIC_KEY`).
- [x] Fila offline do PWA (`src/lib/offlineQueue.ts` em IndexedDB): ações de escrita sem internet são guardadas e reenviadas ao voltar a conexão; indicador visual `OfflineQueueIndicator` no layout.
- [x] Rate limit persistente no banco (`cf_rate_limit_hit`) com fallback em memória e limite por plano: Gratuito 60/min, Básico 180/min, Pro 300/min, Business 600/min, Vitalício 1200/min.
- [x] Documentos jurídicos atualizados (v1.2) sem aviso de modelo estrutural, incluindo notificações push, uso offline e limites de responsabilidade.
- [x] Limpeza: texto morto removido de `credential-fields.ts`; roadmap atualizado (Evolution central já resolvida).
- [ ] Pendências externas: gerar par de chaves VAPID de produção (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`); Publish → Update no Lovable.

## Etapa 70 — Gestão de usuários pelo administrador e reformulação da área administrativa
- [x] Novo módulo de servidor `src/lib/cobra/advanced/admin-users.server.ts` (ações `central-users-list`, `central-create-user`, `central-user-update`), exclusivo do administrador global e com auditoria em `cf_platform_audit_logs`.
- [x] Cadastro direto de usuários pelo administrador: cria a conta com e-mail confirmado, empresa própria, vínculo de proprietário, configurações iniciais e assinatura no plano escolhido; senha gerada automaticamente quando não informada.
- [x] Listagem de todos os usuários da plataforma (incluindo os que compraram plano pelo checkout), com busca por nome, e-mail ou empresa, plano atual, situação da assinatura, último acesso e situação da empresa.
- [x] Ações por usuário: alterar plano e situação da assinatura, redefinir senha, suspender/reativar empresa e excluir conta.
- [x] Novo painel `src/components/admin/AdminUsersPanel.tsx` e item "Usuários e planos" na navegação administrativa.
- [x] Área administrativa reformulada: menu lateral agrupado por tema (Visão geral, Clientes e planos, Comercial e parceiros, White Label, Operação e suporte, Publicação e qualidade, Sistema) em `src/components/admin/adminSections.ts`, com busca visual mais limpa, cabeçalho da seção ativa e atalhos rápidos no dashboard global.
- [x] Seção "Planos e funcionalidades" (`section=plans`) concentra edição de preços, limites e recursos dos planos; "Assinaturas" mantém a gestão por empresa.
- [ ] Pendências externas: Publish → Update no Lovable para publicar a nova área administrativa.

## Correções de segurança selecionadas
- [x] Restringir cinco funções financeiras e alterações diretas de pagamentos ao servidor.
- [x] Remover credencial central do código, exigir token original no reaproveitamento de compra e proteger listagem global de empresas.
- [x] Impedir que licença suspensa seja reativada pelo fallback de aprovação.
- [x] Verificar 31 testes das correções, compilação e permissões reais; atualizar somente os achados selecionados corrigidos.
- [x] Revisão independente concluída sem achados críticos ou altos; testes antigos fora do escopo apresentaram 14 falhas e não foram alterados.
- [ ] Proprietário: substituir a credencial central da Evolution exposta anteriormente.

## Segurança — segunda seleção
- [x] Proteger gravações de históricos, bancos, automações, negociações e indicações; limitar consultas financeiras e bloquear empresa suspensa.
- [x] Restringir ações globais e funções sensíveis; proteger papéis e catálogo White Label.
- [x] Validar assinaturas de comunicação e PSP, permissões de convites, relatórios e histórico do simulador.
- [x] Concluir comprovantes por cobrança sem bloquear anexos gerais, pesquisa privada, respostas uniformes e 63 testes pontuais.
- [x] Conferir no navegador pesquisa por envio privado, download CSV e rejeição de consultas públicas às notificações.
- [x] Revisão independente: corrigir os dois achados sobre anexos gerais e campos de autenticação dos provedores; verificar compilação e testes.
- [x] Atualizar a seleção na Segurança: 33 problemas agrupados corrigidos, nenhum ignorado, dois pendentes.
- [ ] Proprietário: conferir configuração das assinaturas de comunicação/pagamentos antes de publicar; notificações sem autenticação ficam bloqueadas e testes reais não foram executados.
- [ ] Proprietário: substituir chave Evolution; decidir restrição de destinatários dos convites, que é uma função comercial existente.
