# Fase 0 — Central Administrativa e Evolution API

## Entrega

- Central em `/administracao`, com menu exclusivo para quem possui papel global persistido; confirmação da sessão e papel revalidados no servidor.
- Administrador principal `suporteconnectasolutions@gmail.com` autenticado e testado na prévia.
- Áreas: visão geral, empresas, usuários e vínculos, planos e assinaturas administrativas, utilização de limites, integrações, configurações gerais e histórico.
- Contagens agregadas no banco, listas paginadas, limites informativos sem alterar os bloqueios existentes.
- Evolution em `/administracao/integracoes/evolution`, com ambiente global e seleção por empresa, sem herança automática de credenciais.
- Ações: salvar, verificar, atualizar/consultar estado, desconectar, QR Code e configurar webhook da empresa no servidor.
- Nenhum envio de WhatsApp ou operação financeira executado.

## Campos

Evolution: URL base, nome da instância, token de autenticação criptografado, API Key criptografada, versão 2, URL de webhook opcional, estado, última verificação, último erro, revisão, responsável e atualização.

Planos: nome, valor mensal em centavos, limites de usuários/clientes/mensagens e situação ativa.
Assinaturas: empresa, plano, situação, início/fim e atualização.
Configurações gerais: e-mail de suporte e observação da plataforma.

Configuração Evolution de cada empresa reaproveita `cf_evolution_config`; configuração global usa tabela separada com acesso exclusivo do servidor. Novas tabelas têm RLS; planos, assinaturas e configurações gerais exigem papel global. Nenhum segredo ou fragmento é devolvido na consulta.

## Arquivos e módulos

- `src/components/Layout.tsx`, `GlobalAdminAccess.tsx`: menu e consulta de autorização.
- `src/routes/administracao.tsx`, `administracao.index.tsx`, `administracao.integracoes.evolution.tsx`: acesso, central e Evolution.
- `src/routes/api.cf-admin.ts`, `src/lib/cobra/cf-admin.server.ts`, `admin-access.server.ts`: protocolo administrativo e autorização.
- `src/lib/cobra/evolution-control.server.ts`, `integration-secrets.server.ts`, `evolution-webhook-setup.server.ts`: endpoints v2, criptografia e callback autenticado entre servidores.
- `src/lib/cobra/cf-evolution.server.ts`, `evolution.server.ts`: compatibilidade da configuração antiga, criptografia nova com leitura legada, indicadores sem fragmentos de segredos, registro de responsável.
- `src/routes/integracoes.tsx`, `automacao.tsx`, `src/services/api.ts`: configuração segura do webhook sem copiar segredo para o navegador.
- `src/services/admin.ts`, `src/test/phase0.test.ts`: comunicação e testes pontuais.
- Duas novas migrações aditivas: `0006_phase0_administration_evolution`, `0007_phase0_integration_audit`; tipos e árvore de rotas gerados automaticamente.
- `AGENTS.md`, `roadmap.md`: regras técnicas e pendências.

## Verificações

- 14 testes específicos e 6 de segurança existentes: 20 passaram; nenhuma suíte completa, lint ou build manual executados.
- Verificação automática mais recente sem erros.
- Navegador: acesso do administrador principal, oito áreas, indicadores reais, Evolution global e celular, rejeição de URL local.
- Conta temporária: menu/página bloqueados, API 403, leitura de tabelas administrativas/segredos negada ou vazia pelas políticas.
- Conta temporária com papel global: configuração de empresa salva e reaberta sem token visível; ambiente global separado; revisão antiga rejeitada; plano/assinatura administrativa gravados; utilização real exibida.
- Auditoria das gravações conferida. Empresa/plano/papel/históricos temporários removidos, com contagens de remoção verificadas. Conta temporária é removida pelo mecanismo de teste ao finalizar a sessão.
- Revisão independente identificou quebra potencial do webhook ao retirar segredo da URL. Corrigida por configuração autenticada entre servidores; callbacks antigos continuam exigindo e validando o segredo existente.

## Dependências externas e limitações

- Informar URL HTTPS pública, nome exato da instância e token/API Key reais na tela. A chave interna de criptografia já foi preparada, sem exposição.
- Estado real, QR Code real e desconexão real não foram exercitados contra o servidor do proprietário: os endpoints foram testados com respostas simuladas.
- Publicar o aplicativo antes de receber callbacks. O botão de configuração do webhook só confirma sucesso quando Evolution devolve a configuração esperada; não foi acionado contra servidor real.
- URL de webhook opcional no formulário é informação administrativa; seu salvamento isolado não instala webhook externo. Para callback deste aplicativo, usar a ação explícita de configuração por empresa.
- Assinaturas são registros administrativos, sem gateway de cobrança; limites são informativos nesta fase.
- Alteração de papéis operacionais e promoção de novos administradores não foi adicionada: a central mostra as distinções e mantém a autorização global preexistente.
- Não foi verificada entrega de e-mail ou recuperação real nesta fase.

## Fontes de endpoints

- Estado v2: https://evolution-74046672.mintlify.app/v2/api-reference/instance-controller/connection-state
- QR v2: https://evolution-74046672.mintlify.app/v2/api-reference/instance-controller/instance-connect
- Logout: https://evolution.mintlify.app/api-reference/instance-controller/logout-instance
- Webhook: https://evolution.mintlify.app/api-reference/webhook/set
