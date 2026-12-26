# Fase 58 — Homologação das integrações do Connect Finance

## 1. O que foi implementado

- **Painel consolidado de status** (`src/components/integrations/IntegrationStatusPanel.tsx`) na rota `/integracoes`, com filtro por categoria (Financeiro, Fiscal, ERP, Comunicação, Automação, Produtividade, CRM), resumo numérico e detalhes por integração.
- **Catálogo único de integrações** (`src/lib/cobra/advanced/integrations/catalog.ts`): 29 conectores com credenciais exigidas, requisito externo, limitações conhecidas e link da documentação.
- **Derivação de status** (`status.server.ts`): separa **conexão técnica** (credencial salva + teste aceito) de **homologação funcional** (teste real registrado). Status: não configurada, configuração incompleta, aguardando autorização, conectada, homologação pendente, homologada, erro de autenticação, indisponível, desativada.
- **Endpoint de homologação** (`homologation.server.ts`, sub-recurso `homologation` em `/api/cf-collection`):
  - `GET` → painel consolidado + resumo.
  - `POST ?action=homologate-test` → executa teste real de leitura no provedor com as credenciais da empresa e grava evidência em `cf_integration_homologations` + auditoria. Sem credencial ou sem resposta real, **não** marca como homologada.
- **Tratamento padronizado de erros** (`integrations/errors.ts`): códigos internos `CF-INT-400/401/403/404/409/422/429/502/503/504`, status HTTP correspondente, mensagens sanitizadas (sem segredos). Aplicado aos handlers de integrações, fiscal e conciliação bancária.
- **CNAB 240/400 evoluído** (`bank/cnab.ts` + `bank/parsers.ts`): identificação automática do banco (001, 033, 104, 237, 341, 077, 260, 290, 380, 756, 748 etc.), detecção da finalidade (extrato / cobrança / pagamento), validação de tamanho e código do banco por linha, erros estruturados por linha. Arquivos de cobrança/pagamento são recusados com mensagem clara em vez de interpretados como extrato. CSV e OFX permanecem inalterados.
- **Relatório de importação**: `cf_bank_statements` passa a guardar `bank_code`, `bank_name`, `file_purpose`, `layout` e `line_errors`; a resposta da importação devolve banco, finalidade e erros por linha.
- **Migration aditiva** `supabase/migrations/20261019120000_etapa58_homologacao_integracoes.sql`: tabela `cf_integration_homologations` com RLS por empresa e colunas novas em `cf_bank_statements`.

## 2. Dependências externas (credenciais ainda não fornecidas)

Nenhuma integração é marcada como homologada sem credencial da empresa e resposta real do provedor. Para homologar, configure em **Integrações** e clique em **Testar homologação**:

| Categoria | Integração | Credencial necessária |
|---|---|---|
| Financeiro | Mercado Pago | Access Token |
| Financeiro | Asaas | API Key |
| Financeiro | Efí | Client ID + Client Secret |
| Financeiro | PagBank | Token |
| Financeiro | Open Finance | Credencial Pluggy/Belvo/Quanto + consentimento do titular |
| Fiscal | Focus NFe / PlugNotas / eNotas | Token ou API Key (+ empresa_id no eNotas) |
| ERP | Omie / Conta Azul / Bling / Tiny / Sankhya | App Key+Secret / OAuth / Token / Bearer |
| Comunicação | Resend / SES / SendGrid / WhatsApp Cloud / Evolution / Twilio | Chaves do provedor |
| Automação | n8n / Make / Zapier | URL do webhook |
| Produtividade | Google Calendar / Sheets / Outlook / Slack / Telegram | OAuth ou Bot token |
| CRM | RD Station / Pipedrive / HubSpot | Token de API |

## 3. Limitações técnicas conhecidas

- Tokens OAuth (Google, Microsoft, Conta Azul, Bling) expiram e precisam de renovação manual ou fluxo OAuth dedicado.
- WhatsApp Cloud API exige templates aprovados pela Meta para mensagens fora da janela de 24h.
- Emissão fiscal real depende de certificado digital A1 e habilitação municipal/SEFAZ no provedor.
- CNAB: layouts variam por banco; o importador cobre o layout padrão FEBRABAN de extrato (240 segmento E, 400 tipo 1) e recusa explicitamente arquivos de cobrança/pagamento.
- PIX Automático depende de habilitação na conta do PSP (Asaas/Efí).

## 4. Segurança

- Credenciais permanecem criptografadas no backend (`credentials_ciphertext`), nunca no frontend.
- RLS por empresa em `cf_integration_homologations`; acesso via `service_role` no backend.
- Testes de homologação exigem permissão `developer` (view/edit) e geram registro em `cf_audit_logs`.
- Mensagens de erro passam por `sanitizeErrorText` antes de qualquer resposta.
