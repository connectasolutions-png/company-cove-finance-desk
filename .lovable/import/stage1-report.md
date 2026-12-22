# Etapa 1 — Evolution API e apresentação Connect Finance

## Diagnóstico confirmado

A leitura do banco e a reprodução no navegador confirmaram que a configuração real estava gravada exclusivamente no ambiente global (`cf_platform_evolution_config`, revisão 5, URL, instância e duas credenciais configuradas). A empresa atual tinha uma linha vazia em `cf_evolution_config`, revisão 0. O envio consulta exclusivamente a configuração da própria empresa, por `workspace_id`: não consulta nem herda a global. Esse desencontro de ambientes explica a solicitação de configuração ao enviar. Não havia evidência de falha de persistência das credenciais globais.

A ausência original de qualquer mensagem não foi reproduzida. O formulário da empresa usava apenas notificações transitórias e validação nativa de URL, capaz de impedir a submissão antes do callback. Agora o retorno permanece ao lado do formulário e a validação segura no servidor fornece a causa. Não atribuímos o incidente original a uma requisição ou exceção sem registro.

## Correções

- `src/lib/cobra/evolution-config.server.ts`: validação comum dos campos obrigatórios, URL HTTPS pública, preservação de credenciais em branco, AES-GCM existente, revisão para concorrência, escrita com retorno da linha persistida, estado invalidado somente quando a conexão muda, controle de estado/QR/desconexão e registro da tentativa.
- `src/lib/cobra/cf-admin.server.ts`: usa o mesmo salvamento confirmado e controle para global/empresa, preservando autorização global e verificação da empresa.
- `src/lib/cobra/cf-evolution.server.ts`: usa o mesmo salvamento e controle para a empresa autenticada, preserva modelos e Anti-Ban omitidos, lê erros explicitamente e devolve indicadores seguros. A referência de callback calculada pela tela de automação não é tratada como URL editável.
- `src/lib/cobra/evolution.server.ts`: recuperação pela empresa exata; preferência de token da instância, ou API Key; erros de consulta/decriptação distinguíveis de campos ausentes; descoberta de instâncias antes da seleção; respostas de erro do provedor nunca retornadas ou armazenadas literalmente; redirecionamentos de envios bloqueados.
- `src/lib/cobra/mercadopago.server.ts`: a confirmação de WhatsApp é opcional; ausência da configuração não converte um pagamento confirmado em erro. Nenhuma operação financeira foi executada.
- `src/routes/integracoes.tsx`: ambiente da empresa explícito, alerta sobre global separada, token da instância, feedback persistente, indicador de processamento, confirmação após releitura, ações de estado/QR/desconexão, confirmação antes de desconectar.
- `src/routes/administracao.integracoes.evolution.tsx`: alerta global, atalho “Configurar minha empresa”, cache atualizado com a linha confirmada, resultados anteriores removidos no início de nova ação, link para histórico existente.
- `src/components/EvolutionPairingQR.tsx`: mesma apresentação do QR em ambas as áreas, apenas na tela e após ação explícita.
- `src/services/api.ts`, `src/types/index.ts`: contrato de token, revisão, estado e controle por empresa; nenhum segredo recuperado pelo navegador.
- `src/routes/automacao.tsx`: confirmação explícita do destinatário/conteúdo antes de envio individual manual.

## Como verificar sem enviar mensagens

1. Em Administração → Integrações → Evolution, use “Configurar minha empresa”, ou selecione nominalmente a empresa. A configuração global permanece independente.
2. Preencha URL HTTPS, nome da instância e token da instância ou API Key. Campo de credencial vazio mantém o valor já salvo **naquele ambiente**.
3. Salve e aguarde a confirmação. Atualize a página: URL e instância permanecem; o campo de segredo fica vazio, com indicação de que está salvo.
4. Abra Integrações da empresa: os mesmos dados e estado são recuperados. Não existe cache de credencial em memória para o envio; cada chamada lê a empresa atual.
5. Use “Verificar conexão” ou “Consultar estado”. “Conectada” só aparece quando a API informa `open` para a instância solicitada. “Obter QR Code” usa `/instance/connect/{instance}` e não equivale a conexão confirmada. Consulte novamente depois de escanear. “Desconectar” exige confirmação e usa DELETE logout.
6. Consulte Administração → Histórico para as tentativas registradas por ambiente, sem segredos. Erros de envio guardam mensagem sanitizada e tentativas no histórico de mensagens existente.
7. O teste manual de envio deve ser iniciado pelo operador na Automação, com destinatário conferido e confirmação explícita. Não foi executado nesta etapa.

## Apresentação pública

`src/components/LoginPage.tsx`, `src/styles.css`, `src/routes/index.tsx` e `src/assets/connect-finance-demo.asset.json` modernizam a apresentação mantendo o formulário/cadastro existente. Cabeçalho, navegação, mensagem principal exigida, benefícios, funcionalidades, captura real do painel no modo demonstração, seção de planos sem preços inventados, perguntas frequentes, acesso e rodapé. Nenhum cliente, depoimento ou indicador comercial inventado. Os dados da captura são claramente ilustrativos. Nomes/preços/condições comerciais aguardam resposta do proprietário.

## Verificações pontuais

- 23 testes relacionados: 9 da Etapa 1 e 14 da Fase 0. Gravação com leitura de volta, credencial recuperada pela mesma empresa, falta de campos, erro de leitura, escrita não confirmada, revisão antiga, preservação de estado, isolamento e confirmação financeira sem WhatsApp opcional. Chamadas ao provedor nos testes unitários são simuladas; não representam conexão real.
- Navegador, proprietário: distinção global/empresa, gravação real em empresa temporária, reabertura após recarregar, credencial não exposta, erro de URL inválida sem sucesso anterior.
- Navegador, administrador temporário de empresa: leitura do mesmo token/instância gravados pela Administração, gravação pelo formulário Integrações, reabertura, falha real de rede no domínio de teste tratado como erro de conexão (não como configuração inexistente), plataforma negada com HTTP 403.
- Banco: linha temporária com token protegido, instância esperada e revisão confirmados; auditoria de inserção/atualização/erro confirmada. Empresa, configuração e auditoria temporárias removidas. Revisões originais preservadas: global 5, empresa real 0.
- Página pública: acesso/cadastro original, imagem real, perguntas frequentes e largura de celular exercitados; capturas inspecionadas.
- Revisão independente: corrigida a dependência da confirmação financeira opcional; sem execução de pagamentos.
- Checagem automática sem erros. Não foram executados testes completos, lint ou build manual.

## Limites e pendências

Nenhuma credencial real foi copiada entre ambientes; nenhum dado real foi apagado; nenhuma mensagem ou operação financeira foi enviada; nenhuma publicação foi feita. Conexão bem-sucedida, QR e desconexão no servidor real aguardam a configuração correta da empresa pelo proprietário. Ausência original de feedback não teve causa de execução confirmada, mas agora falhas e sucesso têm retorno permanente e a gravação não retorna sucesso sem linha confirmada. Preços/condições aguardam resposta. Não houve avanço para outras etapas.
