# Fase 16 — Central Administrativa Avançada do Connect Finance

Evolução da Central Administrativa existente (`/administracao`), sem criar uma segunda central.
Tudo é aditivo: os cinco planos oficiais, preços, limites, assinaturas existentes, Mercado Pago,
Evolution API, Portal do Cliente e dados das empresas não foram alterados.

## Arquitetura

```
Administrador global (user_roles.global_admin)
  └─ Central Administrativa (/administracao) — todas as seções
       ├─ Dashboard global (receita da plataforma)
       ├─ Empresas (busca, detalhe com justificativa, suspender/reativar)
       ├─ Assinaturas (plano, situação, histórico, alteração justificada)
       ├─ Financeiro da plataforma (receita, comissões, repasses, inadimplência)
       ├─ Parceiros e revendedores (aprovação, carteira, comissões, repasses)
       ├─ White label e domínios (marcas, domínios, SSL, validação)
       ├─ Operações e suporte (hub que integra as telas existentes)
       └─ Acessos a dados de clientes (log de consultas justificadas)
```

- **Receita da plataforma** = `cf_subscription_payments` + `cf_plan_purchases` aprovados e
  assinaturas ativas (`cf_workspace_subscriptions`). A movimentação financeira das empresas
  clientes (`cf_charges`) nunca entra nesses totais.
- **Segurança**: todas as ações passam por `requireGlobalAdmin` (valida `global_admin` no
  servidor) em `src/lib/cobra/cf-admin.server.ts`; o backend usa o cliente de serviço somente
  depois dessa validação. Nenhuma policy de escrita foi criada nas tabelas novas — escrita só
  pelo backend.
- **Auditoria**: ações registradas em `cf_platform_audit_logs` (global) e
  `cf_admin_company_actions` (por empresa); acessos a dados financeiros de clientes em
  `cf_admin_access_logs` com justificativa obrigatória (mínimo 10 caracteres).

## Migração

`supabase/migrations/20260915120000_etapa16_central_administrativa_avancada.sql`
- `cf_workspaces`: `admin_status` (`active`/`suspended`), `suspended_at`, `suspended_reason`, `suspended_by`.
- `cf_partners`: `approval_status` (`pending`/`approved`/`rejected`), `approved_at`, `approved_by`, `approval_note`.
- `cf_partner_commissions`: `payout_id`, `paid_at`.
- Novas tabelas: `cf_partner_payouts`, `cf_admin_access_logs`, `cf_admin_company_actions`.
- RLS: leitura apenas para `global_admin`; escrita exclusiva do backend (`service_role`).

## Backend

- `src/lib/cobra/advanced/admin-central.server.ts` — ações `central-dashboard`,
  `central-companies`, `central-company-detail`, `central-company-status`,
  `central-subscriptions`, `central-subscription-update`, `central-finance`,
  `central-whitelabel`, `central-ops-hub`, `central-access-logs`.
- `src/lib/cobra/advanced/admin-partners.server.ts` — novas ações `partner-approval` e
  `partner-payout` (registro administrativo de repasse; nenhuma transferência real).
- `src/lib/cobra/cf-admin.server.ts` — roteia `central-*` para o novo handler.
- `src/lib/cobra/supabase.server.ts` — empresa com `admin_status = 'suspended'` é bloqueada no
  backend para seus usuários; o administrador global mantém acesso (duplo contexto preservado).

## Frontend

- `src/components/admin/AdminGlobalDashboard.tsx` — dashboard global.
- `src/components/admin/AdminCompaniesPanel.tsx` — busca, detalhe com justificativa, suspender/reativar.
- `src/components/admin/AdminPartnersHub.tsx` — aprovação de parceiros e registro de repasses.
- `src/components/admin/AdminSubscriptionsPanel.tsx` — gestão de assinaturas com justificativa.
- `src/components/admin/AdminPlatformFinancePanel.tsx` — financeiro da plataforma.
- `src/components/admin/AdminWhiteLabelPanel.tsx` — marcas, domínios e SSL.
- `src/components/admin/AdminOpsHubPanel.tsx` — hub de operações e suporte.
- `src/routes/administracao.index.tsx` — novas seções no menu: Dashboard global, Gestão de
  assinaturas, Financeiro da plataforma, Parceiros e revendedores, White label e domínios,
  Operações e suporte, Acessos a dados de clientes.

## Validação (cenários)

| Cenário | Resultado esperado |
| --- | --- |
| Usuário comum chama `/api/cf-admin?action=central-*` | 403 (validação `global_admin` no servidor) |
| Administrador global acessa dashboard | Totais da plataforma, sem dados financeiros das empresas |
| Consulta a detalhe de empresa sem justificativa | 400 |
| Consulta com justificativa | Detalhe exibido + registro em `cf_admin_access_logs` |
| Suspender empresa de administrador global | 409 (proteção do duplo contexto) |
| Empresa suspensa tenta operar | 403 no backend para usuários da empresa |
| Alterar assinatura sem justificativa | 400 |
| Aprovar/rejeitar parceiro | Status atualizado + auditoria |
| Registrar repasse sem comissões pendentes | 400 |
| Registrar repasse | `cf_partner_payouts` criado, comissões marcadas como pagas + auditoria |

## Pendências externas

- Emissão real de SSL e roteamento de domínio próprio continuam dependendo do provedor de
  hospedagem (o administrador global registra o status de SSL).
- Repasses de comissão são apenas registros administrativos; pagamento real (PIX/transferência)
  permanece manual fora do sistema.
- Envio de e-mails transacionais depende de provedor configurado no ambiente.
