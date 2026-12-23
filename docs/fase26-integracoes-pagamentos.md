# Etapa 26 — Validação das Integrações e Pagamentos

Data: 2026-12-23 · Escopo: inspeção estática do código (sem execução de runner, sem chamadas reais ao Mercado Pago, Evolution API ou OpenAI).

## 1. Mercado Pago

### 1.1 Credenciais
| Item | Onde está | Situação |
|---|---|---|
| Credenciais por empresa | `cf_mp_credentials` (access token e webhook secret em AES-256-GCM via `crypto.server.ts`, domínio `mercadopago`) | Implementado |
| Credenciais da plataforma (assinaturas e compra pública) | `cf_platform_mp_credentials` (id = `global`) → fallback workspace do `global_admin` → variáveis `MERCADO_PAGO_ACCESS_TOKEN` / `MP_ACCESS_TOKEN` | Implementado em `subscription.server.ts` |
| RLS das credenciais | `cf_mp_credentials` com policy `deny_all`; `cf_platform_mp_credentials` só `service_role` | Implementado |
| Máscara na API | `GET /api/cf-pix?action=config` devolve apenas `last4` mascarado | Implementado |
| Tela de configuração da plataforma | Não há endpoint/tela que grave `cf_platform_mp_credentials`; hoje só é preenchida por SQL/seed | **Lacuna** |

### 1.2 Webhook e assinatura
- URL: `/api/public/cf-webhook-mp` (cobranças, assinaturas e compras públicas no mesmo endpoint).
- Assinatura HMAC-SHA256 (`x-signature` = `ts` + `v1`, manifesto `id:{dataId};request-id:{xRequestId};ts:{ts};`) validada em tempo constante (`verifyMercadoPagoSignature`).
- **Cobranças da empresa:** sem `webhook_secret` cadastrado o webhook responde **401** (obrigatório).
- **Assinaturas e compras públicas:** a assinatura só é exigida se `creds.webhookSecret` existir; sem segredo o webhook é aceito, porém o pagamento é sempre reconfirmado por `GET /v1/payments/{id}` e validado (valor, moeda, referência, recebedor). Recomendação: tornar o segredo obrigatório também nesses fluxos.

### 1.3 Integridade financeira
| Validação | Cobrança (`verifyAndSyncChargePayment`) | Assinatura (`subscription-webhook`) | Compra pública (`public-plan-checkout`) |
|---|---|---|---|
| Reconsulta oficial `GET /v1/payments/{id}` | Sim | Sim | Sim |
| Método = `pix` | Sim | Não verificado | Não verificado |
| Moeda BRL | Sim | Sim | Sim |
| Valor em centavos idêntico | Sim | Sim | Sim |
| `external_reference` idêntica | Sim (ausente também é divergência) | Só se vier preenchida | Só se vier preenchida |
| Recebedor (`collector_id` = `mp_user_id`) | Sim | Sim (quando há workspace de origem) | Sim (quando há workspace de origem) |
| Idempotência | RPC `cf_apply_mp_payment_status` com `FOR UPDATE` | Pagamento já `approved` nunca é rebaixado nem reaplicado | Idem |
| Status pendente / aprovado / recusado / cancelado / estornado | Mapeados (`mapMercadoPagoStatusToChargeStatus`) | Mapeados (`mapMpStatusToPaymentStatus`) | Mapeados |
| Estorno/chargeback | Status `refunded` | Reverte comissão de parceiro | Reverte comissão de parceiro |
| Downgrade / Vitalício | — | Bloqueado (`downgrade_blocked`) | — |
| Confirmação só pelo navegador | Nunca: polling e webhook usam a mesma reconsulta oficial | Idem | Idem |

### 1.4 Ambiente teste x produção
- O campo `environment` (`sandbox`/`production`) é gravado e exibido, mas a URL da API é sempre `api.mercadopago.com` (o Mercado Pago usa o mesmo host para credenciais de teste `TEST-...` e de produção `APP_USR-...`).
- **Lacuna:** não há validação cruzada entre o prefixo do token e o ambiente selecionado. Recomendação: alertar no salvamento quando `environment = production` e o token começar com `TEST-` (ou o inverso).

### 1.5 Cenários de teste (checklist para execução em sandbox)
Nenhum cenário foi executado nesta etapa (sem credenciais de teste e sem autorização para transações reais).

| Cenário | Como validar | Status |
|---|---|---|
| Geração de PIX | `POST /api/cf-pix?action=create` com token `TEST-` | Não testado |
| Pagamento aprovado | Pagar PIX de teste no sandbox e aguardar webhook | Não testado |
| Pagamento pendente | Consultar antes do pagamento (`action=verify`) | Não testado |
| Pagamento recusado | Usar cartão/PIX de teste de recusa do MP | Não testado |
| Webhook repetido | Reenviar mesma notificação; deve responder 200 sem duplicar | Não testado |
| Webhook fora de ordem | Enviar `pending` após `approved`; não pode rebaixar | Não testado |
| Compra abandonada | Criar compra e não pagar; `action=status` deve seguir `pending` | Não testado |
| Recuperação da compra | Reabrir checkout com mesmo e-mail/plano reutiliza o PIX válido | Não testado |
| Ativação do plano correto | Pagar assinatura e conferir `cf_workspace_subscriptions` | Não testado |
| Bloqueio de downgrade | Pagar plano inferior com plano superior ativo | Não testado |
| Proteção do Vitalício | Pagar mensal com Vitalício ativo | Não testado |
| Conciliação após confirmação | Conferir `cf_transactions` / `cf_charges` após webhook | Não testado |

## 2. Evolution API
| Item | Situação |
|---|---|
| URL da instância | Validada (`safeEvolutionUrl`, HTTPS obrigatório, sem redirecionamento) |
| API Key / token da instância | Criptografados com `sealIntegration` (AES-GCM, chave `CF_INTEGRATION_ENCRYPTION_KEY`); nunca retornam ao navegador |
| Nome da instância | Validado (`/^[\w.-]*$/`, até 80 caracteres) |
| Configuração por empresa | `cf_evolution_config` por `workspace_id`; ambiente global separado (`cf_platform_evolution_config`) e não usado no envio da empresa |
| Segredos no servidor | Sim, somente `service_role` |
| Consentimento e opt-out | `whatsapp_opt_out` e `contact_consent` respeitados em régua, campanhas e notificações do portal |
| Janela de envio / limites | `evaluateAntiBanGuard` (horário silencioso, limite por hora/dia, deduplicação) + `assertWithinLimit` do plano |
| Histórico e erros | `cf_messages` com `status`, `attempts`, `error_detail`, `antiban_reason` |
| Teste controlado | **Não realizado** — depende de número autorizado e de credencial válida |

## 3. Inteligência artificial
| Item | Situação |
|---|---|
| Chave por empresa (agente WhatsApp) | `cf_ai_agent_config.openai_key_ciphertext` (AES-GCM, domínio `openai`) |
| Chave por empresa (provedor de inteligência) | `cf_ai_provider_config.api_key_ciphertext` (AES-GCM, domínio `cf_ai_provider`), com `last4` mascarado |
| Proteção das credenciais | Criptografadas; API devolve só `has_key` e `last4` |
| Tratamento de falhas | `logUsage` registra `error` e gera evento de ops; respostas determinísticas como fallback |
| Limites de uso / custo | `monthly_request_limit` e `cache_ttl_minutes` são gravados e exibidos, mas **não são aplicados** no fluxo do assistente (hoje a resposta é determinística e não chama o provedor) — **lacuna** |
| Dados enviados aos modelos | O assistente atual não envia dados a modelos externos. O agente WhatsApp envia nome do cliente, cobranças em aberto e chave PIX ao provedor configurado pela própria empresa — recomenda-se aviso de consentimento na configuração |

## 4. Correções aplicadas nesta etapa
- `src/lib/cobra/cf-pix.server.ts`: `POST ?action=verify` e `POST ?action=send-whatsapp` passaram a exigir permissão de edição de cobranças (`assertCan(..., "charges", "edit")`), alinhando-os ao `action=create`. Antes, qualquer membro autenticado da empresa podia disparar mensagens de cobrança e sincronizar pagamentos.

## 5. Pendências externas
- Credenciais de teste do Mercado Pago (sandbox) para executar os 12 cenários acima.
- Número de WhatsApp autorizado para o teste controlado da Evolution API.
- Chave de provedor de IA, se a empresa quiser ativar respostas generativas.
- Definir se o webhook secret será obrigatório também em assinaturas e compras públicas.
