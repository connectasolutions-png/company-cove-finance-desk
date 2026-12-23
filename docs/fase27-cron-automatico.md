# Etapa 27 — Configuração e validação do cron automático

Documento operacional do agendamento das automações do Connect Finance. Nenhum agendador foi ativado automaticamente e nenhuma mensagem real foi disparada durante a validação.

## 1. Diagnóstico do que já existia

| Item | Situação encontrada |
|---|---|
| Endpoint | `GET` e `POST /api/public/cf-cron-collection` (`src/routes/api.public.cf-cron-collection.ts`) — já existia, não foi criado segundo worker. |
| Autenticação | `Authorization: Bearer <LOVABLE_CRON_SECRET>` via `src/integrations/supabase/cron-auth.ts`. Comparação em tempo constante (SHA-256 + `timingSafeEqual`). Aceita `LOVABLE_CRON_SECRET_PREVIOUS` para rotação. Sem a variável configurada responde `500 Server configuration error`; token ausente ou inválido responde `401 Unauthorized`. |
| Régua de cobrança | `processDueScheduledMessages` (`src/lib/cobra/collection.server.ts`) — fila `cf_scheduled_messages` com `dedupe_key` único, limite de 25 itens por empresa por execução, link individual do portal obrigatório e limite de mensagens do plano. |
| Campanhas | `processDueCampaignItems` (`src/lib/cobra/campaign-processing.server.ts`) — consumidas no mesmo ciclo do cron, com reivindicação atômica (`claimed_at`). |
| Recorrência de contratos | `generateDueContractCharges` (`src/lib/cobra/advanced/contract-billing.server.ts`) — idempotente por `charge_code` (`CT-<contrato>-<competência>`). |
| Retentativa de webhooks | `retryDueWebhookDeliveries` (`src/lib/cobra/advanced/webhooks.server.ts`) — até 4 tentativas com backoff. |
| Registro de execução | `cf_automation_runs` (trigger `cron`/`campaign`/`manual`/`recovery`) e eventos operacionais em `cf_ops_events` (`source = cron.collection`). |
| Agendador no provedor | Não há configuração de agendamento versionada neste projeto. O agendamento precisa ser criado pelo titular da conta em um serviço externo. |

## 2. Lacunas encontradas e corrigidas nesta etapa

1. **Execuções concorrentes** — a régua (`cf_scheduled_messages`) não tinha reivindicação atômica; duas chamadas simultâneas do cron poderiam enviar a mesma mensagem duas vezes. Foi criada a trava por empresa `cf_cron_locks` com as funções `cf_cron_try_lock` / `cf_cron_unlock` (migração `supabase/migrations/20260922120000_etapa27_cron_agendamento.sql`), usada pelo endpoint. Se outra execução estiver processando a empresa, ela é ignorada com `reason: "lock_busy"` e a trava expira sozinha em 5 minutos (lease).
2. **Empresa com envio automático desligado não deixava registro** — agora o endpoint grava `cf_automation_runs` com `trigger = 'cron'` e `details.reason = 'auto_send_disabled'`, incluindo o resultado da recorrência de contratos e da retentativa de webhooks.
3. **Resultado da recorrência e dos webhooks fora do histórico** — o endpoint passa `contract_billing` e `webhook_retry` em `details` do registro da execução da régua.
4. **Mensagem descartada quando a Evolution API está temporariamente sem configuração** — antes a régua marcava `failed` na primeira tentativa; agora mantém `pending` com backoff de 15 minutos até 3 tentativas (mesmo comportamento das campanhas). Cliente sem WhatsApp continua sendo encerrado como `failed` (defeito permanente).
5. **Trava indisponível** — se a função de trava não existir no banco, o endpoint registra evento `cron.lock` (warn) e segue processando, sem interromper a automação.

## 3. Configuração necessária

### Variáveis de ambiente (somente servidor — Project Settings → Secrets)

| Variável | Obrigatória | Uso |
|---|---|---|
| `LOVABLE_CRON_SECRET` | Sim | Segredo enviado no header `Authorization: Bearer ...`. Sem ele o endpoint responde `500`. |
| `LOVABLE_CRON_SECRET_PREVIOUS` | Não | Segredo anterior aceito durante rotação. |
| `PUBLIC_APP_URL` | Recomendada | URL pública usada para montar o link do Portal do Cliente quando a empresa não tem `portal_base_url` salvo. |

Nenhum desses valores deve ser exposto em variáveis `VITE_*` nem no navegador.

### Endpoint

```
GET  ou POST  https://<seu-dominio>/api/public/cf-cron-collection
Authorization: Bearer <LOVABLE_CRON_SECRET>
```

Exemplo de chamada:

```bash
curl -sS -X POST "https://<seu-dominio>/api/public/cf-cron-collection" \
  -H "Authorization: Bearer $LOVABLE_CRON_SECRET" \
  -H "Content-Type: application/json"
```

Resposta esperada (`200`):

```json
{
  "data": {
    "processed_workspaces": 1,
    "executed_at": "2026-01-01T12:00:00.000Z",
    "results": [
      {
        "workspace_id": "…",
        "processed": 0, "sent": 0, "failed": 0, "skipped": 0,
        "autoSendEnabled": true,
        "campaigns": { "processed": 0, "sent": 0, "failed": 0, "skipped": 0 },
        "contract_billing": { "contracts_checked": 0, "charges_created": 0, "contracts_advanced": 0, "skipped_existing": 0, "errors": 0 },
        "webhook_retry": { "retried": 0, "delivered": 0, "failed": 0 },
        "duration_ms": 120
      }
    ]
  },
  "error": null
}
```

## 4. Serviço de agendamento recomendado

O projeto não traz agendador próprio. Escolha **um** serviço externo e aponte para o endpoint publicado (o endereço da prévia do Lovable não é adequado para produção; use o domínio publicado):

| Opção | Como configurar | Observação |
|---|---|---|
| **cron-job.org** (recomendado para começar) | Criar job do tipo POST, URL do endpoint, header `Authorization: Bearer <segredo>`, intervalo de 10 minutos, alerta por e-mail em falha. | Simples, sem código; guarda o segredo no painel do serviço. |
| **GitHub Actions (schedule)** | Workflow com `on: schedule: - cron: "*/10 * * * *"` chamando o endpoint com `secrets.LOVABLE_CRON_SECRET`. | O cron do GitHub pode atrasar alguns minutos em horários de pico. |
| **Cloudflare Workers Cron Trigger** | Worker agendado que faz `fetch` no endpoint com o segredo em variável secreta. | Requer conta Cloudflare. |
| **Upstash QStash / EasyCron** | Agendamento HTTP com header customizado. | Verificar se o plano gratuito atende à frequência. |

**Frequência recomendada:** a cada **5 a 15 minutos** (10 minutos é um bom padrão). O processamento é idempotente e limitado a 25 itens por empresa por execução, então execuções mais frequentes apenas distribuem melhor a fila.

**Evitar concorrência desnecessária:** use apenas **um** agendador apontando para o endpoint. A trava por empresa (`cf_cron_locks`) impede duplicidade mesmo se dois agendadores chamarem ao mesmo tempo, mas chamadas extras só geram carga.

**Monitoramento:** acompanhar `cf_automation_runs` (tela de Monitoramento da Automação), eventos `cf_ops_events` com `source = 'cron.collection'` / `'cron.lock'` e configurar alerta de falha no próprio agendador (resposta diferente de `200`).

## 5. Testes — cenários e resultado

**Importante:** esta sessão não tem terminal/runner. Os cenários abaixo foram validados por **inspeção estática do código** e estão descritos para execução controlada pelo titular. Nenhuma mensagem real foi enviada e nenhum agendador foi ativado. Não foram criados arquivos de teste (regra do projeto).

| Cenário | Resultado esperado | Como validar | Situação |
|---|---|---|---|
| Chamada sem token | `401 Unauthorized` (texto simples) | `curl -i -X POST <url>` sem header | Validado por inspeção (`cron-auth.ts`: sem `Bearer` → 401) — não executado |
| Chamada com token inválido | `401 Unauthorized` | `curl -i -H "Authorization: Bearer errado"` | Validado por inspeção (comparação em tempo constante → 401) — não executado |
| Chamada autorizada | `200` com JSON `{ data: { processed_workspaces, results }, error: null }` | `curl` com o segredo correto | Validado por inspeção — não executado |
| Segredo não configurado no servidor | `500 Server configuration error` | Chamar sem `LOVABLE_CRON_SECRET` definido | Validado por inspeção — não executado |
| Campanha vencida | Item `queued` com `scheduled_for <= agora` é enviado e marcado `sent` | Criar campanha ativa com item vencido em empresa de teste com `auto_send_enabled = true` | Coberto por `src/test/campaign-processing.test.ts` (não executado nesta sessão) |
| Campanha inativa | Nenhum item processado | Campanha com `status != 'active'` | Coberto por teste existente (não executado) |
| Empresa com automação desligada | `skipped: true, reason: "auto_send_disabled"`; sem envios; registro em `cf_automation_runs` com `trigger = 'cron'` | Empresa com `auto_send_enabled = false` | Validado por inspeção — não executado |
| Recorrência de contrato | Cobrança criada uma única vez por competência (`charge_code = CT-<contrato>-<AAAA-MM>`) | Contrato ativo com `next_billing_date <= hoje` | Validado por inspeção (`generateDueContractCharges` idempotente) — não executado |
| Retentativa de webhook | Entrega `pending` com `next_attempt_at <= agora` é reenviada; sucesso → `delivered`; falha → `pending` com novo backoff ou `failed` após 4 tentativas | Entrega pendente vencida em `cf_webhook_deliveries` | Validado por inspeção — não executado |
| Execução repetida sem duplicidade | Segunda chamada não reenvia mensagens já `sent`; itens de campanha já reivindicados não são reenviados; cobranças recorrentes já existentes são contadas em `skipped_existing` | Chamar o endpoint duas vezes seguidas | Validado por inspeção (`dedupe_key` único, `claimed_at`, `charge_code`) — não executado |
| Execuções simultâneas | Uma execução processa; a outra retorna `reason: "lock_busy"` para a empresa | Duas chamadas em paralelo | Validado por inspeção (trava `cf_cron_locks`) — não executado |
| Registro em `cf_automation_runs` | Linha com `trigger = 'cron'` por empresa processada, com `details` contendo `campaigns`, `contract_billing` e `webhook_retry` | Consultar a tabela ou a tela de Monitoramento | Validado por inspeção — não executado |

## 6. Instruções para ativação pelo titular da conta

1. Publicar o projeto no Lovable (botão **Publish → Update**) para que o endpoint exista no domínio público.
2. Em **Project Settings → Secrets**, cadastrar `LOVABLE_CRON_SECRET` com um valor aleatório longo (ex.: 32+ caracteres) e, se desejado, `PUBLIC_APP_URL` com o domínio oficial.
3. Confirmar que a migração `20260922120000_etapa27_cron_agendamento.sql` foi aplicada (tabela `cf_cron_locks` e funções `cf_cron_try_lock` / `cf_cron_unlock`).
4. Testar manualmente com `curl` (seção 3): sem token deve retornar `401`; com token deve retornar `200`.
5. Criar o agendamento no serviço escolhido (seção 4) apontando para `https://<domínio>/api/public/cf-cron-collection`, método `POST`, header `Authorization: Bearer <LOVABLE_CRON_SECRET>`, frequência de 10 minutos.
6. Acompanhar as primeiras execuções em `cf_automation_runs` e `cf_ops_events`.
7. Para rotacionar o segredo: cadastrar o novo em `LOVABLE_CRON_SECRET_PREVIOUS`, trocar `LOVABLE_CRON_SECRET`, atualizar o agendador e, depois, remover o anterior.

## 7. Pendências externas

- Configurar o agendador externo (não é possível ativar pelo código; depende do titular).
- Cadastrar `LOVABLE_CRON_SECRET` no ambiente de produção (não foi possível verificar o valor nem a existência no painel).
- Executar os cenários da seção 5 em ambiente de teste com o runner disponível (`bunx vitest run`).
- Confirmar no painel do provedor se há recurso nativo de agendamento; caso exista, ele pode substituir o serviço externo.
