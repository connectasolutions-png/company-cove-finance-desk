# Fase 15 — Portal do Cliente Avançado e Autoatendimento Financeiro

Evolução do Portal do Cliente existente (`/portal/$token`), sem criar outro portal, outra autenticação ou outra estrutura de cobranças. Planos, preços, limites, Mercado Pago, Evolution API e dados existentes não foram alterados.

## 1. O que foi implementado

### Página inicial do cliente (`/portal/$token` → aba Início)
- Total em aberto, faturas vencidas, próximos vencimentos, pagamentos realizados, acordos pendentes e solicitações em análise.
- Avisos recentes (notificações registradas pelo portal) e listas de próximos vencimentos e vencidas.
- Layout responsivo reaproveitando o tema e a marca (white label do parceiro/empresa) já aplicados ao portal.

### Minhas faturas
- Filtros: Todas, Em aberto, Pendentes, Vencidas, Pagas, Canceladas.
- Cada fatura mostra descrição, valor, vencimento, situação, empresa responsável, histórico e botão para abrir os detalhes.
- Detalhe individual (`PortalInvoiceDetail`): valores, situação, empresa, condição aprovada, pagamentos da fatura, solicitações da fatura e ações.

### Pagamento (reutiliza a integração Mercado Pago existente)
- Gera PIX pelo próprio portal (`generate-pix`) usando as credenciais da empresa, com QR Code, Pix copia e cola, link de pagamento e expiração.
- Consulta o status oficial (`verify-pix`) via `verifyAndSyncChargePayment` — o mesmo mecanismo seguro do webhook/painel.
- O valor é sempre lido do banco; o navegador só informa o CPF do pagador (validado e armazenado cifrado).
- Abrir a tela, gerar o PIX ou enviar comprovante **não** confirma pagamento. Comprovante continua entrando como `pending_review`.
- Cartão/boleto aparecem quando o Mercado Pago retorna `ticket_url` para a cobrança.

### Solicitação de desconto, parcelamento, vencimento e acordo
- Ação "Solicitar desconto" (e demais tipos) no detalhe da fatura, quando a cobrança permite (`portal_requests_enabled`).
- Formulário: valor original, desconto solicitado, parcelas, nova data, justificativa, proposta de pagamento e anexo opcional (PNG/JPG/WEBP/PDF até 5 MB).
- Validação no servidor: desconto não negativo, não superior ao saldo em aberto, respeitando o percentual máximo configurado pela empresa; parcelas dentro do limite; nova data posterior a hoje.
- A solicitação **não** altera a fatura nem gera pagamento.
- Índice único parcial impede duas solicitações abertas do mesmo tipo para a mesma fatura (concorrência/repetição).

### Aprovação de descontos (fluxo administrativo)
- Nova rota `/solicitacoes-portal` e item "Solicitações do Portal" no menu (módulo Cobranças).
- Lista com filtros por situação, detalhe com cliente, fatura, justificativa, anexo (URL assinada) e histórico.
- Ações: iniciar análise, pedir informação, aprovar (permissão `charges:approve`) e recusar.
- Ao aprovar: registra valor original, desconto aprovado, valor final, responsável, data e justificativa; grava histórico imutável (trigger bloqueia UPDATE/DELETE); aplica a condição na fatura (valor, vencimento, desconto aprovado) e invalida o PIX anterior para que o cliente gere um novo com o valor aprovado; parcelas adicionais viram cobranças próprias (`-P2`, `-P3`…), sem duplicar a dívida original.
- Bloqueia aprovação se a fatura já estiver paga ou cancelada.
- Regras de autoatendimento por empresa (`cf_portal_settings`): permite desconto, % máximo, parcelamento, máximo de parcelas, alteração de vencimento, acordo e anexo.

### Histórico e notificações
- Histórico de solicitações e decisões no portal (aba Solicitações) e no painel administrativo.
- Notificações registradas em `cf_portal_request_notifications` (canal portal) e tentativa de envio por WhatsApp via Evolution API respeitando consentimento/opt-out (`whatsapp_opt_out`, `contact_consent`).
- Eventos: solicitação recebida, em análise, necessita de informações, aprovada, recusada.

### Segurança
- Token opaco, hash, validade e revogação preservados (`resolvePortalToken`).
- Toda consulta do portal filtra por `workspace_id` + `client_id` do token; vínculo token ↔ cliente ↔ cobrança ↔ empresa validado no servidor.
- Valores nunca vêm do navegador: saldo, desconto máximo e valor final são recalculados no servidor.
- Anexos em bucket privado (`cf-media`), caminho prefixado por workspace e acesso por URL assinada.
- RLS: leitura apenas por membros da empresa ou `global_admin`; escrita exclusiva do backend (`service_role`).
- Auditoria: `cf_access_audit_logs` (portal.view, portal.pix_generated, portal.request_created) e `cf_charge_history`.

## 2. Migração
`supabase/migrations/20260914120000_etapa15_portal_avancado_autoatendimento.sql` (aditiva):
- `cf_portal_settings`, `cf_portal_requests`, `cf_portal_request_history` (com trigger de imutabilidade), `cf_portal_request_notifications`.
- Colunas em `cf_charges`: `approved_discount_cents`, `portal_requests_enabled`, `portal_request_id`.
- Índices e índice único parcial de solicitação aberta por fatura/tipo.
- RLS de leitura por empresa/global_admin e grants para `authenticated`/`service_role`.

## 3. Arquivos
- Backend: `src/lib/cobra/portal-pix.server.ts`, `src/lib/cobra/portal-requests.server.ts`, `src/lib/cobra/advanced/portal-requests.server.ts`, alterações em `src/lib/cobra/cf-portal.server.ts` e `src/lib/cobra/cf-collection.server.ts`.
- Serviços: `src/services/collection.ts`, `src/services/advanced.ts`.
- Portal: `src/routes/portal.$token.tsx`, `src/components/portal/PortalInvoiceDetail.tsx`, `src/components/portal/PortalRequestForm.tsx`.
- Administrativo: `src/components/portal/PortalRequestsAdminPanel.tsx`, `src/routes/solicitacoes-portal.tsx`, `src/components/Layout.tsx`, `src/lib/seo.ts`.

## 4. Validação (cenários cobertos pelo código)
- Faturas abertas, vencidas, pagas e canceladas: ações de pagamento e solicitação só aparecem para abertas/vencidas; aprovação é bloqueada para pagas/canceladas.
- Solicitações repetidas: índice único parcial + verificação prévia retornam mensagem clara.
- Aprovação/recusa: exigem `charges:approve`; atualização condicionada ao status aberto (concorrência).
- Pagamento após aprovação: PIX anterior é invalidado; novo PIX usa o valor aprovado; confirmação só pelo Mercado Pago.
- Token inválido/expirado/revogado: 401 com auditoria de acesso negado.
- Nenhuma cobrança ou pagamento real é criado nos testes de código.

## 5. Pendências externas
- Cartão e boleto dependem de habilitar esses meios na conta Mercado Pago da empresa (o portal exibe quando o Mercado Pago retorna o link).
- Envio de e-mail das notificações depende de provedor de e-mail configurado (hoje o registro é no portal + WhatsApp quando consentido).
- Testes automatizados de integração com o Mercado Pago exigem credenciais sandbox reais.
