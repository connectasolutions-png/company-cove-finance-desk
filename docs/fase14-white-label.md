# Fase 14 — White label e infraestrutura multi-revenda

## 1. Diagnóstico arquitetural (estado anterior)

- **Multi-tenant por empresa**: `cf_workspaces` é a empresa; `cf_workspace_members` liga usuários à empresa (`role` owner/admin/operator + `job_role`/`permissions`). Todo dado operacional tem `workspace_id` e RLS por `cf_user_workspace_ids()` ou `has_role(uid,'global_admin')`.
- **Assinatura e pagamento**: `cf_workspace_subscriptions` (1 por empresa) → `cf_platform_plans` (5 planos oficiais); pagamentos em `cf_subscription_payments` / `cf_plan_purchases` via Mercado Pago da plataforma.
- **Papéis**: `user_roles` com `global_admin` (administrador global) e papéis por empresa em `cf_workspace_members`.
- **White label existente**: `cf_workspace_branding` e `cf_workspace_domains` (Fase 10) são por **empresa** e afetam apenas o Portal do Cliente daquela empresa.
- **Não existia** hierarquia de parceiros/revendedores, carteira, comissões, ofertas de revenda nem domínio próprio de parceiro. Multi-tenant por si só não cria hierarquia: foi necessário um novo nível acima da empresa.

## 2. Arquitetura implementada

```
Administrador global (user_roles.global_admin)
        │  cria/edita condições comerciais, autoriza preços, ofertas, sub-revendedores
        ▼
Parceiro / revendedor (cf_partners.kind = 'partner')
        │  cf_partner_members (owner | manager | viewer)
        ├── Sub-revendedor (cf_partners.kind = 'sub_reseller', parent_partner_id)
        │        └── (mesmo escopo de leitura do parceiro principal, sem criar novos sub-revendedores)
        └── Empresa cliente (cf_partner_workspaces: 1 empresa → no máximo 1 parceiro)
                 └── Usuários da empresa (cf_workspace_members — inalterado)
```

- **Escopo de leitura**: `cf_user_partner_scope()` (recursivo) devolve o parceiro do usuário + sub-revendedores descendentes. RLS de leitura usa esse escopo ou `global_admin`.
- **Escrita**: nenhuma policy de escrita para `authenticated` nas tabelas de parceiro. Toda alteração passa pelo backend (`/api/cf-partner`, `/api/cf-admin?action=partner*`), que valida vínculo, papel e regras comerciais e só então usa o cliente de serviço. Isso impede escalonamento de privilégios pelo navegador.
- **Resolução de tenant**: a marca white label é resolvida **no servidor** pelo cabeçalho `Host` (`cf_resolve_partner_domain`), e só para domínio com `status='verified'`, `ownership_verified=true` e `ssl_status='issued'`. Nenhum parâmetro de URL define o tenant.
- **Compatibilidade**: empresas sem parceiro continuam iguais; `cf_workspace_branding` e o Portal do Cliente seguem funcionando (a marca do parceiro só é sobreposta quando o domínio está validado).

## 3. Migração

`supabase/migrations/20260913120000_etapa14_white_label_multirevenda.sql` (aditiva, idempotente):

| Objeto | Função |
|---|---|
| `cf_partners` | parceiro/sub-revendedor, condições comerciais, identidade white label |
| `cf_partner_members` | usuários do parceiro (owner/manager/viewer) |
| `cf_partner_workspaces` | carteira (empresa única por parceiro) |
| `cf_partner_domains` | domínios próprios, token TXT, status, SSL, principal/aliases |
| `cf_partner_offers` | ofertas comerciais próprias do parceiro |
| `cf_partner_commissions` | comissões e histórico financeiro do parceiro |
| `cf_partner_company_invites` | convites de empresas clientes emitidos pelo parceiro |
| `cf_user_partner_ids()`, `cf_user_partner_scope()` | escopo de leitura (SECURITY DEFINER) |
| `cf_resolve_partner_domain(text)` | resolução de marca por domínio validado |

RLS habilitada nas 7 tabelas; leitura por escopo/global_admin; escrita apenas via backend.

## 4. Recursos implementados

**Backend**
- `src/lib/cobra/advanced/partner-rules.ts` — regras puras: validação de oferta (piso = custo de licença e desconto máximo), comissão, resumo de carteira/comissões, limite de empresas, domínio ativo só com propriedade + SSL.
- `src/lib/cobra/advanced/partner.server.ts` — `/api/cf-partner`: visão geral, identidade, domínios (adicionar/verificar DNS via TXT/principal/remover), ofertas, carteira (convidar, revogar convite, suspender/ativar, comissão), sub-revendedores.
- `src/lib/cobra/advanced/partner-invite.server.ts` — `/api/cf-partner-invite`: aceite do convite pelo e-mail convidado, com empresa própria.
- `src/lib/cobra/advanced/admin-partners.server.ts` — `/api/cf-admin?action=partner*`: criar/editar parceiro, vincular usuário, vincular/transferir/desvincular empresa, domínios e SSL, comissões.
- `src/routes/api.public.cf-brand.ts` — marca por `Host` (público, somente leitura).
- `src/lib/cobra/cf-portal.server.ts` — Portal do Cliente aplica a marca do parceiro quando o domínio está validado.

**Frontend**
- `/parceiro` (`src/routes/parceiro.tsx`) — painel do parceiro com abas Carteira, White label e domínios, Planos de revenda.
- `src/components/partner/PartnerPortfolioPanel.tsx`, `PartnerBrandingPanel.tsx`, `PartnerOffersPanel.tsx`.
- `src/components/AdminPartnersPanel.tsx` + seção "Parceiros e white label" na Central Administrativa.
- `/convite-parceiro` — aceite do convite de empresa cliente.
- `src/hooks/usePublicBrand.ts` + `PublicShell.tsx` — nome, logotipo, cores e textos do parceiro nas páginas públicas quando o domínio está validado.
- Menu lateral exibe "Painel do Parceiro" apenas para membros de parceiro ativo.
- `robots.txt` e `isPrivatePath` incluem `/parceiro` e `/convite-parceiro` (noindex).

## 5. Cenários de validação (matriz)

| Cenário | Resultado esperado | Onde é garantido |
|---|---|---|
| Administrador global cria parceiro e define custo/comissão/planos liberados | Permitido | `admin-partners.server.ts` (requireGlobalAdmin) |
| Parceiro vê apenas sua carteira e sub-revendedores | Permitido | `partnerScopeIds` + RLS `cf_user_partner_scope()` |
| Parceiro tenta acessar empresa de outro parceiro | 404/403 | consultas filtram por `partner_id IN (scope)` |
| Parceiro tenta alterar preço oficial sem autorização | 400 | `validateOffer` (`canSetPrices=false` exige preço oficial) |
| Parceiro com preço próprio abaixo do custo/desconto máximo | 400 | `validateOffer` (piso) |
| Parceiro tenta criar sub-revendedor sem autorização | 403 | `canCreateSubReseller` |
| Parceiro suspenso tenta operar | 403 | `requirePartnerSession` (`isPartnerActive`) |
| Domínio não verificado / sem SSL | Marca não resolvida | `cf_resolve_partner_domain` + `isDomainLive` |
| Domínio duplicado | 409 | `UNIQUE(domain)` |
| Definir domínio principal sem SSL emitido | 409 | `partner.server.ts` (`isDomainLive`) |
| SSL emitido sem propriedade verificada | 409 | `admin-partners.server.ts` |
| Transferência de carteira entre parceiros | Permitido só ao global_admin, com auditoria | `partner-transfer-company` |
| Empresa já vinculada a outro parceiro aceitar novo convite | 409 | `partner-invite.server.ts` |
| Convite aceito por e-mail diferente do convidado | 403 | `partner-invite.server.ts` |
| Escrita direta nas tabelas de parceiro pelo navegador | Bloqueada | RLS sem policy de escrita |
| Empresa sem parceiro / sem white label | Funciona igual | nenhuma alteração em tabelas existentes |

**Limitação de execução**: o ambiente desta extensão não executa a suíte de testes nem o build; os cenários acima foram verificados por revisão de código e devem ser executados no ambiente do cliente (`bunx vitest run`). Não foram criados arquivos de teste, conforme regra do projeto.

## 6. Pendências externas

- **DNS e SSL reais**: a verificação de propriedade consulta o DNS público (`dns.google`, registro TXT `_cf-verify.<domínio>`). A emissão do certificado e o roteamento do domínio próprio dependem do provedor de hospedagem (Lovable/Supabase) — o administrador global marca o SSL como emitido após configurar o domínio na plataforma. Não há deploy nem alteração de domínios de produção nesta fase.
- **Cobrança automática de comissões**: as comissões são registradas manualmente pelo parceiro/administrador; o cálculo automático a partir de pagamentos aprovados do Mercado Pago não foi ligado para não alterar o fluxo financeiro existente.
- **Preços de revenda no checkout**: as ofertas do parceiro são cadastradas e exibidas, mas o checkout público continua usando os cinco planos oficiais (preços e limites preservados).
- **E-mails transacionais com marca do parceiro**: o remetente exibido depende do provedor de e-mail configurado; o texto do convite já usa o nome comercial do parceiro.
