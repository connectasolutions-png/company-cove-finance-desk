# Etapa 29 — White label, domínios, SSL e configuração de produção

Diagnóstico feito por inspeção estática do código e das migrações. **Nenhum domínio foi cadastrado, nenhum registro DNS foi criado e nenhum certificado SSL foi emitido** — essas ações dependem do titular da conta e do provedor de hospedagem. O que depende do painel do provedor está marcado como **não confirmado**.

## 1. Diagnóstico do que já existia

| Item | Situação encontrada |
| --- | --- |
| `cf_partners` | Marca white label do parceiro/revendedor: nome comercial, logo, favicon, 3 cores, textos institucionais, textos do portal, remetente e rodapé de e-mail. |
| `cf_partner_domains` | Domínio por parceiro com `verification_token`, `status`, `ownership_verified`, `ssl_status`, `is_primary`. |
| `cf_workspace_branding` | Marca por empresa cliente (nome comercial, logo, cores, textos do portal, rodapé de documento, assinatura de mensagem, cabeçalho de recibo). |
| `cf_workspace_domains` | Domínio por empresa com token, status, propriedade e SSL. |
| Resolução de domínio | `cf_resolve_partner_domain(p_domain)` (Etapa 19) — só devolve marca de parceiro com `status='verified'`, `ownership_verified=true`, `ssl_status='issued'`, parceiro `active` e `approval_status='approved'`. |
| Aplicação da marca | `usePublicBrand` → `/api/public/cf-brand` → `resolveBrandForHost(Host)`; usado em `PublicShell`, `LandingPage`, `LandingHeader`, `LandingFooter`. Portal do Cliente (`cf-portal.server.ts`) aplica a marca do parceiro sobre a marca da empresa. |
| Verificação de propriedade | Consulta TXT em `_cf-verify.<domínio>` via DNS-over-HTTPS (`dns.google`). |
| SSL | Parceiro: administrador global marca `ssl_status` (`partner-domain-ssl`), bloqueando `issued` sem propriedade confirmada. Empresa: **não havia** ação administrativa para marcar o SSL. |
| SEO | `VITE_SITE_URL` → canonical/OG/JSON-LD; `sitemap.xml` dinâmico; `robots.txt` estático em `public/` com `Sitemap: /sitemap.xml` (relativo); `noindex` automático em rotas privadas via `AccessGate` em `__root.tsx`. |

### Lacunas encontradas

1. **Domínio próprio de empresa cliente não resolvia marca.** Só existia resolução para parceiro; `cf_workspace_domains` era cadastrado e verificado, mas a marca da empresa nunca era aplicada pelo Host.
2. **Sem histórico das verificações.** Nem a checagem DNS nem a marcação de SSL deixavam registro consultável.
3. **Sem visão de saúde dos domínios.** A Central Administrativa listava domínios, mas não mostrava quantos estão ativos, aguardando DNS ou aguardando SSL.
4. **SSL de domínio de empresa sem ação administrativa.** Não havia como o administrador global registrar a emissão do certificado para `cf_workspace_domains`.
5. **`robots.txt` estático com sitemap relativo.** O endereço do sitemap não acompanhava o domínio oficial configurado em `VITE_SITE_URL`.
6. **`PUBLIC_APP_URL` não era considerado pelo SEO.** Só `VITE_SITE_URL` e `SITE_URL`.

## 2. O que foi implementado

### Migração `supabase/migrations/20260924120000_etapa29_white_label_dominios_ssl.sql` (aditiva, idempotente)

1. **`cf_domain_verification_logs`** — histórico de verificações (`scope` parceiro/empresa, domínio, tipo `dns_txt`/`ssl`/`manual`, sucesso, detalhe, autor). RLS: escrita apenas por `service_role`; leitura por `global_admin`.
2. **`cf_resolve_workspace_domain(p_domain)`** — marca da empresa cliente pelo domínio próprio, exigindo `status='verified'`, `ownership_verified=true`, `ssl_status='issued'` e empresa com `admin_status='active'`.
3. **`cf_resolve_brand_for_host(p_domain)`** — resolução unificada em JSON: primeiro parceiro aprovado e ativo; se não houver, empresa cliente ativa. Retorna `scope = 'partner' | 'workspace'`.
4. **`cf_domain_health()`** — inventário em JSON: totais, ativos, aguardando DNS e aguardando SSL para domínios de parceiros e de empresas. Executável apenas por `service_role`.

### Código

- **`src/lib/cobra/advanced/partner.server.ts`** — `resolveBrandForHost` passa a usar `cf_resolve_brand_for_host` (com fallback para `cf_resolve_partner_domain`); a verificação DNS de domínio de parceiro grava em `cf_domain_verification_logs`.
- **`src/lib/cobra/advanced/commercial.server.ts`** — a verificação DNS de domínio de empresa grava em `cf_domain_verification_logs`.
- **`src/lib/cobra/advanced/admin-partners.server.ts`** — a marcação de SSL de parceiro grava em `cf_domain_verification_logs`.
- **`src/lib/cobra/advanced/admin-central.server.ts`** — `central-whitelabel` passa a devolver `domain_health` e `verification_logs`; nova ação `central-workspace-domain-ssl` (somente `global_admin`) para registrar o SSL de domínio de empresa, bloqueando `issued` sem propriedade confirmada e auditando em `cf_platform_audit_logs`.
- **`src/services/admin.ts`** — tipos `CentralDomainHealth`, campos novos em `CentralWhiteLabel` e método `setWorkspaceDomainSsl`.
- **`src/components/admin/AdminWhiteLabelPanel.tsx`** — painel com saúde dos domínios, marcas de parceiros, domínios de parceiros, domínios de empresas com seletor de SSL, histórico de verificações e marcas de empresas.
- **`src/hooks/usePublicBrand.ts`** — tipo `PublicBrand` com `scope` e `workspace_id`; o título da aba passa a refletir o nome comercial da marca resolvida.
- **`src/lib/seo.ts`** — `getSiteUrl()` considera `VITE_SITE_URL` → `PUBLIC_APP_URL` → `SITE_URL`.
- **`src/routes/robots[.]txt.ts`** (novo) — `robots.txt` gerado no servidor com `Sitemap: <endereço oficial>/sitemap.xml`; `public/robots.txt` foi removido para não haver duas respostas para o mesmo caminho.
- **`.env.example`** — documenta `VITE_SITE_URL` e `PUBLIC_APP_URL`.

### Regras preservadas

- A marca só é aplicada quando o domínio está **verificado**, com **propriedade confirmada** e **SSL emitido**; para parceiro, exige ainda parceiro **ativo e aprovado**; para empresa, empresa **não suspensa**.
- O tenant é resolvido exclusivamente pelo cabeçalho `Host` no servidor — nunca por parâmetro de URL enviado pelo navegador.
- Nenhum preço, plano ou condição comercial foi alterado.

## 3. Domínios — o que o titular precisa fazer

Os valores de DNS **não são inventados aqui**: use somente os que o provedor de hospedagem (Lovable Cloud / provedor do domínio) informar no painel de domínios personalizados.

1. **Cadastrar o domínio** no painel do provedor (domínio raiz ou subdomínio, ex.: `app.suamarca.com.br`).
2. **Criar os registros DNS** exatamente como o provedor indicar (normalmente um `CNAME` ou registros `A`/`AAAA` para o subdomínio, e o que o provedor pedir para o domínio raiz).
3. **Confirmar a propriedade no Connect Finance** (obrigatório para a marca valer):
   - Parceiro: painel do parceiro → Identidade → Domínios próprios → cadastrar o domínio → publicar o registro `TXT _cf-verify.<domínio> = <token>` → **Verificar DNS**.
   - Empresa: Comercial → Identidade visual → Domínio próprio → cadastrar → publicar o mesmo tipo de `TXT` → **Verificar DNS**.
4. **Emitir o SSL** no provedor de hospedagem. Depois que o certificado estiver emitido, o administrador global registra a situação:
   - Parceiro: Administração → Parceiros → domínio → SSL = **Emitido**.
   - Empresa: Administração → White label e domínios → coluna SSL → **Emitido**.
   - O sistema bloqueia `Emitido` enquanto a propriedade não estiver confirmada.
5. **Testar o acesso** pelo domínio próprio: a página inicial, `/solucoes`, `/blog`, `/sitemap.xml`, `/robots.txt` e o Portal do Cliente devem abrir com a marca correspondente.
6. **Renovação e monitoramento**: o certificado é renovado pelo provedor; confira periodicamente a seção **Saúde dos domínios** na Central Administrativa (ativos x aguardando DNS x aguardando SSL) e o histórico de verificações.

> **Não confirmado:** a emissão e a renovação automática do certificado dependem do provedor de hospedagem e não foram verificadas nesta etapa. O registro do SSL no Connect Finance é uma conferência administrativa, não substitui a emissão real no provedor.

## 4. SEO e endereço oficial

- **Variável:** `VITE_SITE_URL` (pública, embutida no build) com o endereço oficial, sem barra no final — ex.: `https://app.suamarca.com.br`. Alternativa somente servidor: `PUBLIC_APP_URL`.
- **Onde é usada:** canonical, `og:url`, `og:image`, JSON-LD (`Organization`, `WebSite`, `SoftwareApplication`, `BlogPosting`), `sitemap.xml` e `robots.txt`.
- **Sitemap:** `/sitemap.xml` lista `/`, `/solucoes`, `/blog`, todas as soluções, categorias e artigos.
- **Robots:** `/robots.txt` libera as áreas públicas e bloqueia todas as áreas privadas e `/api/`.
- **Noindex:** `AccessGate` em `src/routes/__root.tsx` injeta `noindex, nofollow` em qualquer rota privada listada em `isPrivatePath`.
- **Após mudar `VITE_SITE_URL`:** é necessário **publicar novamente** (Publish → Update) para o novo endereço entrar no build.

### Checklist do titular

- [ ] Definir o domínio oficial e cadastrá-lo no provedor de hospedagem.
- [ ] Publicar os registros DNS indicados pelo provedor.
- [ ] Configurar `VITE_SITE_URL` com o domínio oficial (sem barra final) e republicar.
- [ ] Confirmar que `/robots.txt` e `/sitemap.xml` respondem com o domínio oficial.
- [ ] Enviar o `sitemap.xml` ao Google Search Console.
- [ ] Para cada domínio próprio de parceiro/empresa: TXT publicado, **Verificar DNS** concluído, SSL emitido no provedor e registrado no Connect Finance.
- [ ] Conferir a seção **Saúde dos domínios** na Central Administrativa.

## 5. Pendências e limitações conhecidas

- **DNS e SSL reais:** não foram executados; dependem do provedor e do titular.
- **Domínio raiz (apex):** alguns provedores exigem registros específicos para o domínio raiz; siga somente o que o provedor informar.
- **Verificação de SSL:** o sistema registra a situação informada pelo administrador global; não consulta o certificado no ar. Uma checagem automática de TLS poderia ser adicionada em etapa futura.
- **Marca em e-mails:** `email_sender_name` e `email_footer` do parceiro já existem no cadastro; o envio de e-mail transacional continua dependendo do provedor configurado.
