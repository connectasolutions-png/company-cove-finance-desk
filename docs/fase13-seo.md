# Fase 13 — SEO técnico e posicionamento orgânico do Connect Finance

Relatório de diagnóstico, implementação e pendências de configuração externa.
Nenhuma integração financeira, preço ou limite de plano foi alterado.

## 1. Diagnóstico inicial

| Item | Situação encontrada | Ação |
| --- | --- | --- |
| Página institucional | `LoginPage` (rota `/` quando não autenticado) com `ssr: false` e metadados básicos | Metadados completos via `buildSeoHead`, links para Soluções e Blog |
| Rotas públicas | Apenas `/`, `/guia.html`, `/portal/$token` e `/reset-password` | Criadas `/solucoes`, `/solucoes/$slug`, `/blog`, `/blog/$slug`, `/blog/categoria/$slug` |
| Metadados | Title/description genéricos, sem canonical, sem OG completo | Helper central `src/lib/seo.ts` com title, description, canonical, OG, Twitter e JSON-LD |
| Sitemap | Inexistente | Rota dinâmica `/sitemap.xml` gerada a partir do conteúdo |
| robots.txt | Apenas `Allow: /` para todos os agentes | Reescrito com allowlist pública e bloqueio das áreas privadas |
| 404 | Componente em inglês, sem links de navegação | Página 404 em português, com links para início, soluções e blog |
| Indexação de áreas privadas | Sem `noindex` explícito | `noindex, nofollow` no portal, no reset de senha e injeção de meta `robots` nas rotas privadas |
| Performance | Fontes do Google sem `display=swap` explícito no root | Mantido o carregamento atual; ver pendências |

## 2. SEO técnico implementado

### 2.1 Helper central — `src/lib/seo.ts`
- `buildSeoHead()` monta `title`, `description`, `robots`, `canonical`, Open Graph
  (`og:site_name`, `og:locale`, `og:type`, `og:title`, `og:description`, `og:url`, `og:image`),
  Twitter Cards e blocos JSON-LD.
- `getSiteUrl()` lê `VITE_SITE_URL` (ou `SITE_URL` no servidor). Sem a variável, o canonical
  usa caminho relativo — não há domínio fictício embutido.
- Geradores de dados estruturados: `organizationJsonLd`, `websiteJsonLd`,
  `softwareApplicationJsonLd`, `breadcrumbJsonLd`, `faqJsonLd`, `articleJsonLd`.
- `isPrivatePath()` lista os prefixos privados usados para `noindex`.

### 2.2 Metadados por página
- `/` — title, description, keywords e JSON-LD de Organization, WebSite e SoftwareApplication.
- `/solucoes` — title, description, keywords, breadcrumb e Organization.
- `/solucoes/$slug` — title e description próprios, breadcrumb, FAQPage e Organization.
- `/blog` — title, description, keywords, breadcrumb e Organization.
- `/blog/$slug` — metadados de artigo (`article:published_time`, `article:author`,
  `article:section`), BlogPosting e breadcrumb.
- `/blog/categoria/$slug` — title e description da categoria, breadcrumb.
- `/portal/$token` — mantido `noindex, nofollow`.
- `/reset-password` — mantido `noindex` via rota e meta global de área privada.
- Rotas privadas — `AccessGate` injeta `<meta name="robots" content="noindex, nofollow">`
  no `<head>` enquanto a rota privada estiver ativa.

### 2.3 URLs, canonical e redirecionamentos
- URLs amigáveis em português: `/solucoes/sistema-de-cobranca`, `/blog/como-montar-regua-de-cobranca-que-funciona`.
- Canonical absoluto quando `VITE_SITE_URL` está definido; relativo caso contrário.
- Slugs inexistentes em `/solucoes/$slug`, `/blog/$slug` e `/blog/categoria/$slug` disparam
  `notFound()` e caem na página 404 amigável (sem canonical, com `noindex`).
- Não foram criados redirecionamentos artificiais: as rotas antigas do app continuam iguais.

### 2.4 Sitemap e robots
- `src/routes/sitemap[.]xml.ts` gera `/sitemap.xml` com `loc`, `lastmod`, `changefreq` e
  `priority` para `/`, `/solucoes`, todas as soluções, `/blog`, categorias e artigos.
  Cache de 1 hora na borda.
- `public/robots.txt` libera `/`, `/solucoes`, `/blog` e `/guia.html` e bloqueia
  `/administracao`, `/portal/`, `/convite`, `/reset-password`, todas as rotas do app
  autenticado e `/api/`. Aponta para `/sitemap.xml`.

### 2.5 Hierarquia de headings e imagens
- Cada página pública tem um único `<h1>`, com `<h2>` por seção e `<h3>` nos cards.
- As páginas públicas novas não usam imagens decorativas; o logotipo é textual com
  `aria-label`. O ícone da marca permanece em `/favicon.svg`.

## 3. Conteúdo público criado

### 3.1 Páginas de solução (`src/lib/seo-solutions.ts`)
Sete páginas, cada uma com problema, recursos, passo a passo, FAQ e soluções relacionadas:
1. Sistema de cobrança — `/solucoes/sistema-de-cobranca`
2. Gestão financeira — `/solucoes/gestao-financeira`
3. Automação de cobrança — `/solucoes/automacao-de-cobranca`
4. Controle de inadimplência — `/solucoes/controle-de-inadimplencia`
5. Portal do cliente — `/solucoes/portal-do-cliente`
6. Contratos e recorrência — `/solucoes/contratos-e-recorrencia`
7. Inteligência financeira com IA — `/solucoes/inteligencia-financeira-com-ia`

O texto descreve apenas recursos existentes no produto e evita promessas de resultado.

### 3.2 Blog (`src/lib/seo-blog.ts`)
- Estrutura com categorias (Cobrança, Gestão financeira, Automação, Produto), autoria,
  data de publicação, tempo de leitura e palavras-chave.
- Três artigos iniciais com conteúdo próprio:
  - `como-montar-regua-de-cobranca-que-funciona`
  - `fluxo-de-caixa-para-pequenas-empresas`
  - `whatsapp-na-cobranca-como-evitar-bloqueio`
- Rotas: `/blog`, `/blog/$slug`, `/blog/categoria/$slug`.
- O blog é estático no código (sem CMS): novos artigos entram em `BLOG_POSTS` e aparecem
  automaticamente no índice, nas categorias e no sitemap.

### 3.3 Navegação e conversão
- `PublicShell` (`src/components/public/PublicShell.tsx`) oferece cabeçalho, menu, alternância
  de tema e rodapé com links para soluções, blog, planos e guia.
- CTAs preservados: "Iniciar teste gratuito" (leva à página inicial com o fluxo de cadastro
  existente) e "Comparar planos" (âncora `#planos` da página institucional).
- O fluxo de compra antes do cadastro (`PublicPlanPurchaseModal` → `PlanCheckoutGate`) não foi
  alterado; apenas recebeu eventos de conversão.
- A página institucional (`LoginPage`) ganhou links para `/solucoes` e `/blog` no menu e no rodapé.

## 4. Análise e métricas

### 4.1 Coleta no navegador — `src/lib/analytics.ts`
- Eventos anônimos: `page_view`, `signup_started`, `signup_completed`, `trial_started`,
  `checkout_started`, `purchase_completed`, `cta_click`.
- Campos: caminho, referrer, origem classificada (google, bing, instagram, whatsapp, direto…),
  `utm_source`, `utm_medium`, `utm_campaign`, identificador anônimo de sessão e data/hora.
- Nenhum dado pessoal (nome, e-mail, CPF, telefone) é coletado.
- Buffer local em `localStorage` (últimos 300 eventos) para resumo no painel.
- Envio opcional para endpoint próprio quando `VITE_ANALYTICS_ENDPOINT` está definido
  (ex.: `/api/public/cf-analytics`). Sem a variável, nada sai do navegador.

### 4.2 Endpoint público — `/api/public/cf-analytics`
- Aceita apenas `POST` e apenas os nomes de evento da allowlist.
- Valida e trunca os campos; aplica limite simples de 60 eventos por sessão por hora.
- Grava em `cf_seo_events` via service role; a tabela tem RLS e leitura apenas para
  `global_admin`.

### 4.3 Migração — `supabase/migrations/20260912120000_etapa13_seo_analytics.sql`
- Tabela aditiva `cf_seo_events` com índices por data, evento, origem e caminho.
- RLS habilitada; `SELECT` apenas para `global_admin`; escrita apenas por `service_role`.
- Função `cf_seo_events_prune()` para retenção de 180 dias (executável por `service_role`).

### 4.4 Painel administrativo
- Nova seção "SEO e aquisição orgânica" na Central Administrativa (`AdminSeoPanel`),
  alimentada por `action=seo` em `cf-admin` (`admin-seo.server.ts`).
- Mostra visitas, sessões únicas, origem do tráfego, páginas mais acessadas, campanhas,
  funil de conversão (cadastro, teste, checkout, compra, CTA) e taxas de conversão.
- Exibe também o resumo local do navegador atual.

### 4.5 Google Search Console e ferramentas externas
- Não foram inseridas credenciais fictícias nem IDs de rastreamento inventados.
- A verificação do Search Console pode ser feita por registro DNS TXT do domínio ou por
  arquivo HTML em `public/` (ver pendências). O sitemap a enviar é `https://<domínio>/sitemap.xml`.
- Para Google Analytics 4 ou outra ferramenta, basta inserir o script oficial no `__root.tsx`
  ou apontar `VITE_ANALYTICS_ENDPOINT` para um coletor próprio.

## 5. Performance e Core Web Vitals

- As páginas públicas novas são leves: sem imagens pesadas, sem bibliotecas adicionais e com
  CSS reaproveitado do tema existente (`cf-public`, `cf-card`, `cf-btn-*`).
- O blog e as soluções são renderizados no servidor (sem `ssr: false`), o que entrega HTML
  completo para rastreadores.
- A rota `/` continua com `ssr: false` porque depende da sessão do usuário; o HTML inicial
  traz os metadados do `head()` e o conteúdo institucional é montado no cliente.
- Fontes: o `__root.tsx` já carrega Outfit, Urbanist e JetBrains Mono via Google Fonts com
  `display=swap` na URL. Não foi adicionado pré-carregamento de fontes para não competir com
  o CSS crítico.
- Sitemap com cache de 1 hora na borda; eventos de analytics não bloqueiam a navegação
  (`sendBeacon`/`keepalive`).
- Prerenderização: a arquitetura TanStack Start já renderiza as rotas públicas no servidor.
  Não foi adicionada etapa de prerender estático para não alterar o pipeline de build.

## 6. Validação

| Verificação | Resultado |
| --- | --- |
| Title e description exclusivos por página pública | Sim — via `buildSeoHead` em cada rota |
| Canonical | Emitido em todas as páginas públicas indexáveis; ausente em 404 e `noindex` |
| Open Graph e Twitter Cards | Presentes em todas as páginas públicas |
| JSON-LD | Organization, WebSite, SoftwareApplication, BreadcrumbList, FAQPage, BlogPosting |
| Sitemap | `/sitemap.xml` dinâmico com todas as rotas públicas |
| robots.txt | Allowlist pública + bloqueio das áreas privadas + referência ao sitemap |
| `noindex` em áreas privadas | Meta `robots` no portal/reset e injeção via `AccessGate` nas rotas privadas |
| Hierarquia de headings | Um `<h1>` por página; `<h2>` por seção; `<h3>` nos cards |
| 404 amigável | Página em português com links para início, soluções e blog |
| Rotas públicas acessíveis sem login | `/solucoes`, `/solucoes/$slug`, `/blog`, `/blog/$slug`, `/blog/categoria/$slug` |
| Fluxo de compra antes do cadastro | Preservado sem alterações de regra |
| Preços, limites e integrações financeiras | Não alterados |

Observação: a validação foi feita por inspeção de código e revisão dos arquivos gerados.
Não foi executado build nem teste automatizado neste ambiente; a suíte existente não foi
modificada.

## 7. Pendências de configuração externa

| Pendência | Responsável | Como resolver |
| --- | --- | --- |
| Definir `VITE_SITE_URL` com o domínio público | Cliente / operação | Inserir a variável no projeto (ex.: `https://app.seudominio.com.br`) para canonical, OG e sitemap absolutos |
| Publicar o site (Publish → Update) | Cliente | As rotas novas só ficam disponíveis no domínio após publicar |
| Verificar propriedade no Google Search Console | Cliente | Registro DNS TXT ou arquivo HTML em `public/`; enviar `/sitemap.xml` |
| Verificar no Bing Webmaster Tools (opcional) | Cliente | Importar do Search Console ou registrar o domínio |
| Definir `VITE_ANALYTICS_ENDPOINT` (opcional) | Cliente | Apontar para `/api/public/cf-analytics` ou para um coletor próprio |
| Inserir script de GA4/Plausible (opcional) | Cliente | Adicionar o snippet oficial no `__root.tsx` com o ID real |
| Agendar `cf_seo_events_prune()` (opcional) | Cliente / operação | Job periódico via `service_role` para manter a retenção de 180 dias |
| Imagem Open Graph dedicada (opcional) | Cliente | Criar `public/og-connect-finance.png` (1200×630) e informar `image` nas chamadas de `buildSeoHead` |
| Revisão jurídica de textos e LGPD | Cliente | Validar política de privacidade e termos antes de campanhas pagas |

## 8. Riscos e limitações

- SEO orgânico depende de rastreamento, indexação e concorrência; nenhuma posição no Google
  é prometida ou garantida.
- Sem `VITE_SITE_URL`, canonical e sitemap usam o domínio da requisição; em ambientes de
  prévia isso pode gerar URLs de prévia. Configure a variável antes de divulgar.
- O blog é estático no código; publicar novos artigos exige alterar `src/lib/seo-blog.ts`.
- A coleta de analytics no navegador depende de consentimento e das regras de privacidade
  aplicáveis; o envio externo é opcional e desligado por padrão.
- A rota `/` não é renderizada no servidor (`ssr: false`); o HTML inicial traz os metadados,
  mas o conteúdo institucional completo depende de JavaScript.

