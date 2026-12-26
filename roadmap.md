# Connect Finance 2.0 — preparação inicial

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

## Fase 0 — Administração e Evolution API
- [x] Central global com autorização de servidor e políticas, visão geral, empresas, acessos, planos, limites, configurações e histórico.
- [x] Configuração Evolution segura global e por empresa; estados e auditoria.
- [x] Ações Evolution 2.x implementadas e testadas com respostas simuladas conforme documentação, sem envios.
- [ ] Proprietário: informar URL/instância/credenciais reais na tela Evolution e verificar seu servidor; publicar antes de configurar recepção de webhooks.
- [x] Verificações pontuais: 20 testes relacionados, navegador com administrador e conta comum, gravação temporária/limites/auditoria e revisão de segurança. Registros temporários removidos.

## Etapa 1 — Evolution e apresentação pública
- [x] Corrigir divergências entre ambiente global e empresa, confirmar gravação e recuperação com retorno visível.
- [x] Unificar validação/credenciais, verificar estado/QR e erros sem segredos, preservar isolamento.
- [x] Modernizar apresentação Connect Finance com demonstração das telas reais e acesso/cadastro existentes.
- [x] Executar verificações pontuais e documentar causa, serviços corrigidos e pendências, sem publicar.

- [ ] Proprietário: configurar a empresa correta com credenciais reais e confirmar conexão/QR no servidor Evolution; nenhum envio real executado.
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
