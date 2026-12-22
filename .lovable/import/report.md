# Connect Finance 2.0 — relatório da preparação inicial

## Situação

A infraestrutura e a adaptação de código foram preparadas e os testes disponíveis passaram. A etapa não está integralmente concluída: a conta principal ainda não existe, entrega/confirmação/recuperação reais por e-mail dependem do proprietário e as integrações externas não foram exercitadas.

## 1. Arquitetura encontrada

CobraFlow.zip contém aplicação Vite SPA com React Router (HashRouter), React 19, TypeScript e Tailwind 4. Não contém TanStack Start, React Query, Recharts ou migrações Drizzle como o texto inicial descrevia. A origem correta e a adaptação ao TanStack Start foram confirmadas pelo proprietário. Nenhum AGENTS.md foi encontrado no ZIP. O AGENTS.md criado pela plataforma foi respeitado e recebeu regras técnicas da adaptação.

## 2. Tecnologias

Origem: React ^19.0.1, React Router ^7.18.7, Vite ^8.3.0, TypeScript ^7.0.2, Tailwind ^4.3.3, cliente Supabase ^2.119.2, GSAP, Lucide, QRCode, Motion e @google/genai. Algumas bibliotecas eram declaradas sem uso detectado.

Destino: TanStack Start e Router nas versões fixadas pela plataforma, React 19, Tailwind 4, React Query e Lovable Cloud PostgreSQL. Serviços cf-* foram preservados como módulos de servidor e endpoints JSON; os dois callbacks externos ficam sob /api/public. Não foram criadas novas Edge Functions.

## 3. Banco configurado

Lovable Cloud conectado. Consulta real confirmou 18 tabelas públicas, todas com RLS. Bucket cf-media privado, limite de 5 MB, PNG/JPEG/WEBP/PDF. Política de leitura por associação à empresa verificada.

## 4. Migrações

Quatro SQLs originais analisados e aplicados em ordem: esquema inicial, CPF criptografado, quebras de linha e idempotência de confirmação. O SQL inicial foi adaptado antes da aplicação: sem controle de transação nem criação de bucket via SQL, com grants explícitos, perfis e vínculos compatíveis, índices e validação de referências entre empresas. Os outros três SQLs foram aplicados preservando seus bytes. Duas migrações adicionais prepararam administração global/bootstrap atômico e leitura de arquivos privados. Histórico Drizzle é gerenciado pelo Lovable, não editado manualmente.

## 5. Tabelas

Originais preservadas: cf_workspaces, cf_workspace_members, cf_clients, cf_charges, cf_transactions, cf_leads, cf_appointments, cf_mp_credentials, cf_evolution_config, cf_ai_agent_config, cf_knowledge_base, cf_workflows, cf_conversation_sessions, cf_messages e cf_audit_logs.

Adicionadas por necessidade: profiles, user_roles e cf_platform_audit_logs. Não foram inventadas tabelas de planos, assinaturas ou estruturas comerciais paralelas ausentes da origem.

## 6. Segurança

18 políticas públicas e uma de Storage verificadas. Dados empresariais limitados à associação do usuário. Credenciais sem acesso direto de usuários; mutações empresariais validadas no servidor. Triggers bloqueiam clientes, cobranças e leads de empresas distintas no mesmo registro. Segredo de webhook não é devolvido no perfil da empresa. Documentos privados usam links temporários renovados com permissões do usuário. Evolution exige segredo e Mercado Pago exige assinatura configurada; nenhum callback público retorna dados pessoais.

## 7. Autenticação

E-mail/senha habilitado com confirmação obrigatória. Cadastro mantém estado de confirmação pendente e usa retorno à origem. Login/logout, preparação automática e atômica da empresa e proteção das áreas foram implementados. Recuperação tem formulário e página pública /reset-password, que exige fluxo de recuperação e não solicita senha atual. Sessões são verificadas no servidor com getUser. Testes usaram contas temporárias confirmadas, não credenciais fictícias ou conta do proprietário.

## 8. Administrador principal

Consulta real: zero contas com suporteconnectasolutions@gmail.com e zero papéis globais atribuídos. Trigger instalado concede global_admin apenas após confirmação do e-mail autorizado e registra auditoria. RPC permite adicionar outros administradores somente por administrador global, exigindo conta confirmada e registrando ação. Escrita direta de papéis e tentativa de promoção por usuário comum foram rejeitadas. O proprietário precisa criar e confirmar a própria conta; nenhuma senha foi inventada.

## 9. Arquivos

Oito telas originais tornaram-se arquivos em src/routes. Componentes compartilhados, contexto, tipos, serviços e utilitários preservados. Estilos originais incorporados a src/styles.css; guia público preservado. Adaptados __root.tsx, serviços de autenticação/HTTP e src/lib/cobra/*.server.ts. Adicionados recuperação, renovação de mídia privada, testes de segurança e mídia, favicon, .env.example, inventário e ledger. tsconfig mantém strictNullChecks e relaxa apenas regras adicionais de registros/objetos para preservar o código de origem. eslint ignora arquivos gerados, sem alterar seu conteúdo. Entradas SPA e lockfiles antigos não substituíram os arquivos gerenciados da plataforma.

## 10. Dependências

Instaladas GSAP 3.15.1, QRCode 1.5.4, Motion 15.0.3, @google/genai 3.12.0 e @types/qrcode 1.5.6. Versões TanStack da plataforma preservadas. Bibliotecas de teste do navegador foram alinhadas somente em /tmp, não incorporadas ao app. Um postinstall foi bloqueado pelo gerenciador e não autorizado.

## 11. Testes e resultados

- bun run test --maxWorkers=2: 27 testes em seis arquivos, todos passaram.
- bun run lint: saída 0, nenhum erro, 11 avisos não bloqueantes de atualização rápida.
- bun run build: saída 0 na versão final.
- Typecheck automático mais recente: build OK.
- Navegador: acesso original, recuperação e rejeição de redefinição sem link; oito áreas autenticadas; logout e bloqueio após recarregar.
- Duas contas/empresas: cliente criado/lido pela conta A; conta B não leu via servidor nem via RLS, não editou, não vinculou cobrança ao cliente de A, não promoveu administrador nem gravou papel diretamente.
- Cliente e empresas dos testes removidos e remoção conferida por consulta.
- Não executados: cadastro/confirmacão real do proprietário, recebimento de e-mail, uso de link real de redefinição, upload de arquivo real, pagamento, estorno, disparo de WhatsApp e callback real dos provedores.

A origem tinha testes node:test, mas não tinha script test. Foram adaptados para o runner do projeto de destino. Os comandos lint e build existiam na origem; os scripts compatíveis da plataforma foram mantidos.

## 12. Pendências externas

Cadastro e confirmação do administrador; o proprietário confirmou não haver dados/usuários anteriores a importar; início com banco vazio, sem dados ilustrativos persistidos; credenciais de Mercado Pago, Evolution API e OpenAI por empresa e atualização dos callbacks após publicação. Segredos não devem ser enviados no chat. A funcionalidade de integrações foi preservada; nenhuma conexão anterior foi presumida. Upload real e recuperação por e-mail aguardam interação do proprietário.

## 13. Riscos e observações

- O painel original limita algumas consultas a 200 cobranças/300 transações; volumes maiores podem produzir totais incompletos. Não foi feita melhoria funcional de relatórios nesta etapa.
- A criptografia herdada deriva chave do segredo de serviço; dados criptografados antigos exigem tratamento de migração se existirem, e rotação de chave demanda cuidado.
- Links privados duram uma hora e são renovados ao reabrir os registros; manter um registro aberto além disso pode exigir recarregá-lo.
- .env gerado pelo Lovable contém somente configuração pública e deve ser versionado para publicação. Arquivos privados .env.* são ignorados, exceto .env.example vazio. O .env do ZIP foi excluído.
- Publicação e serviços externos reais ainda não verificados. O modo demonstração original continua separado e identificado, sem gravar dados fictícios no banco.

## 14. Preservação e limite de conclusão

Oito módulos, componentes, identidade visual e lógica de origem foram preservados ou adaptados com autorização; navegação foi exercitada. Não se afirma validação integral de todos os fluxos comerciais: pagamentos, WhatsApp, IA e uploads reais continuam pendentes. Não houve reformulação visual completa, dados demonstrativos inseridos no banco, operação destrutiva em dados reais ou avanço para a Fase 0. A etapa somente pode ser encerrada integralmente após suas validações externas.
