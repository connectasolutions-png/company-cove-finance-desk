/**
 * Etapa 30 / Etapa 69 — Documentos jurídicos da plataforma (LGPD e Termos de Uso).
 * Textos vigentes com papéis controlador/operadora, bases legais, segurança, incidentes (ANPD)
 * e limites de responsabilidade. A empresa contratante pode complementar com dados próprios
 * (canal do titular, prazos internos e política comercial) no módulo de Privacidade.
 */

export const LEGAL_DOC_LABEL: Record<string, string> = {
  privacy_policy: "Política de Privacidade",
  terms_of_use: "Termos de Uso",
  cookie_policy: "Política de Cookies",
  data_processing: "Tratamento de Dados",
};

export interface LegalDocumentTemplate {
  doc_key: string;
  title: string;
  version: string;
  content: string;
}

const EFFECTIVE_NOTE =
  "VIGÊNCIA: documento vigente na plataforma Connect Finance. A empresa contratante pode complementar as informações específicas do seu negócio (canal do titular, prazos internos e política comercial) no módulo de Privacidade.";

export const DEFAULT_LEGAL_DOCUMENTS: Record<string, LegalDocumentTemplate> = {
  privacy_policy: {
    doc_key: "privacy_policy",
    title: "Política de Privacidade",
    version: "1.2",
    content: `${EFFECTIVE_NOTE}

1. Quem somos e papéis na LGPD
Esta Política de Privacidade descreve como os dados pessoais são tratados na plataforma Connect Finance, utilizada pela empresa contratante para gestão financeira, cobranças, automação de mensagens e Portal do Cliente. A empresa contratante é a CONTROLADORA dos dados de seus clientes; o Connect Finance atua como OPERADORA, tratando os dados conforme as instruções da contratante e a Lei nº 13.709/2018 (LGPD).

2. Dados tratados
A plataforma pode armazenar dados de identificação e contato de clientes da empresa contratante (nome, e-mail, telefone, documento mascarado, endereço), dados financeiros (cobranças, pagamentos, contratos, acordos), registros de mensagens enviadas, anexos enviados pelo Portal do Cliente e registros técnicos de acesso e auditoria.

3. Bases legais e finalidades
Os dados são utilizados para operar as funcionalidades contratadas: emissão e acompanhamento de cobranças, envio de mensagens de cobrança, geração de relatórios, atendimento de solicitações do titular e segurança da informação. As bases legais aplicáveis incluem execução de contrato, cumprimento de obrigação legal, legítimo interesse e consentimento, conforme o caso, definidas pela empresa contratante.

4. Compartilhamento com terceiros
A plataforma integra serviços externos escolhidos pela empresa contratante, como gateway de pagamento (Mercado Pago), provedor de mensagens (Evolution API) e provedor de inteligência artificial. O envio de dados a esses serviços depende da configuração feita pela própria empresa.

5. Direitos do titular
O titular pode solicitar confirmação de tratamento, acesso, correção, portabilidade, informação sobre compartilhamento e eliminação de dados, conforme a legislação aplicável. As solicitações são registradas no módulo de privacidade da plataforma com protocolo e prazo de resposta definido pela empresa contratante.

6. Retenção
Os dados são mantidos pelo período necessário às finalidades informadas e às obrigações legais de guarda aplicáveis à empresa contratante. A eliminação depende de análise jurídica e não é executada automaticamente pela plataforma.

7. Segurança e incidentes
A plataforma adota medidas técnicas e administrativas para proteger os dados, incluindo controle de acesso por perfil, isolamento entre empresas, criptografia de credenciais e registro de auditoria. Em caso de incidente de segurança relevante, a empresa contratante será comunicada para que avalie a notificação à Autoridade Nacional de Proteção de Dados (ANPD) e aos titulares afetados.

8. Notificações push e uso offline
Quando o usuário ativa as notificações push do aplicativo (PWA), o navegador gera uma assinatura técnica (endpoint e chaves públicas) armazenada para o envio de avisos de cobrança, vencimento e mensagens. Ações registradas sem conexão ficam temporariamente no próprio dispositivo (IndexedDB) e são enviadas ao servidor quando a internet retorna. O usuário pode desativar as notificações e limpar a fila offline a qualquer momento nas configurações do aplicativo.

9. Canal de contato
As solicitações relacionadas à privacidade devem ser encaminhadas pelo canal informado pela empresa contratante na plataforma.

10. Atualizações
Esta política pode ser atualizada para refletir mudanças na legislação ou nas funcionalidades da plataforma. A versão vigente é identificada no documento.`,
  },
  terms_of_use: {
    doc_key: "terms_of_use",
    title: "Termos de Uso",
    version: "1.2",
    content: `${EFFECTIVE_NOTE}

1. Objeto
Estes Termos de Uso descrevem as condições de acesso e utilização da plataforma Connect Finance, sistema de gestão financeira, cobranças, automação de mensagens, contratos e Portal do Cliente.

2. Cadastro e acesso
O acesso é pessoal e intransferível. A empresa contratante é responsável pela veracidade das informações cadastradas e pela guarda das credenciais de acesso de seus usuários.

3. Uso adequado
É vedado utilizar a plataforma para envio de mensagens não autorizadas, armazenamento de conteúdo ilícito ou qualquer finalidade que viole a legislação aplicável. O envio de mensagens deve respeitar o consentimento e as preferências dos destinatários.

4. Planos e pagamentos
Os planos, limites e condições comerciais vigentes são os exibidos na página de planos da plataforma. A contratação e a renovação seguem as condições apresentadas no momento da compra.

5. Responsabilidades da empresa contratante
A empresa contratante é responsável pelos dados que insere na plataforma, pelas configurações de integrações externas e pelo atendimento das solicitações de seus próprios clientes.

6. Responsabilidades da plataforma e limites de responsabilidade
A plataforma fornece o software de gestão e automação, respondendo pela disponibilidade e segurança técnica dos recursos contratados. A plataforma não é instituição financeira, não intermedeia pagamentos e não se responsabiliza por: (a) decisões comerciais, crédito ou cobrança tomadas pela empresa contratante; (b) indisponibilidade, atraso ou falha de gateways de pagamento, provedores de mensagens, operadoras ou serviços de terceiros; (c) conteúdo de mensagens, contratos ou documentos elaborados pela empresa contratante; (d) uso indevido de credenciais por seus usuários; (e) lucros cessantes ou danos indiretos decorrentes do uso da plataforma. A responsabilidade total da plataforma limita-se ao valor pago pela empresa contratante nos últimos 12 meses.

7. Responsabilidade sobre dados pessoais (LGPD)
A empresa contratante atua como controladora dos dados pessoais de seus clientes inseridos na plataforma e responde pela base legal, pelo consentimento e pelo atendimento aos titulares. A plataforma atua como operadora, tratando os dados conforme as instruções da contratante, adotando medidas técnicas de segurança e comunicando incidentes relevantes. A empresa contratante obriga-se a não inserir dados sensíveis ou de terceiros sem autorização e a manter política de privacidade própria quando aplicável.

8. Disponibilidade e uso offline
A plataforma adota medidas técnicas de segurança e backup, sem garantia de operação ininterrupta. Manutenções programadas podem ser comunicadas previamente. O aplicativo instalável (PWA) pode registrar ações localmente quando o dispositivo estiver sem conexão; essas ações são sincronizadas automaticamente ao restabelecer a internet e a empresa contratante deve conferir os lançamentos após a sincronização.

9. Encerramento
O acesso pode ser encerrado por solicitação da empresa contratante ou por descumprimento destes Termos. Dados financeiros e históricos podem ser mantidos pelo período exigido por obrigações legais de guarda.

10. Legislação aplicável
Estes Termos são regidos pela legislação brasileira. Eventuais controvérsias serão resolvidas conforme as regras contratuais aplicáveis à contratação.`,
  },
  cookie_policy: {
    doc_key: "cookie_policy",
    title: "Política de Cookies",
    version: "1.0",
    content: `${EFFECTIVE_NOTE}

1. O que são cookies
Cookies e tecnologias semelhantes são pequenos arquivos armazenados no navegador para manter sessões, preferências e segurança.

2. Cookies utilizados
A plataforma utiliza armazenamento local e cookies estritamente necessários para autenticação, manutenção de sessão, preferência de tema e funcionamento do modo demonstração. Não há, por padrão, cookies de publicidade de terceiros.

3. Finalidade
Os cookies essenciais garantem o funcionamento seguro da área autenticada e do Portal do Cliente. Sem eles, o acesso pode não funcionar corretamente.

4. Gerenciamento
O usuário pode limpar ou bloquear cookies nas configurações do navegador. O bloqueio de cookies essenciais pode impedir o acesso à plataforma.

5. Atualizações
Esta política pode ser atualizada para refletir mudanças técnicas ou legais. A versão vigente é identificada no documento.`,
  },
  data_processing: {
    doc_key: "data_processing",
    title: "Informações sobre Tratamento de Dados",
    version: "1.0",
    content: `${EFFECTIVE_NOTE}

1. Papéis no tratamento
A empresa contratante atua como controladora dos dados de seus clientes inseridos na plataforma. A plataforma atua como operadora, tratando esses dados conforme as instruções e configurações da empresa contratante.

2. Dados tratados e finalidades
Os dados tratados são os necessários à operação das funcionalidades contratadas: identificação, contato, dados financeiros, histórico de mensagens, anexos e registros de auditoria.

3. Medidas técnicas de segurança
A plataforma adota isolamento de dados por empresa, controle de permissões por perfil, registro de auditoria de acessos sensíveis, criptografia de credenciais de integração e armazenamento privado de anexos com acesso por link temporário.

4. Suboperadores e integrações
O envio de dados a terceiros ocorre apenas quando a empresa contratante configura integrações como gateway de pagamento, provedor de mensagens e provedor de inteligência artificial.

5. Solicitações do titular
As solicitações de acesso, correção, exportação e eliminação são registradas no módulo de privacidade, com protocolo, verificação de identidade e histórico de tramitação. A eliminação não é automática e depende de análise jurídica e das obrigações legais de guarda.

6. Retenção
A retenção dos dados segue a política definida pela empresa contratante e as obrigações legais aplicáveis. A plataforma disponibiliza uma contagem informativa de registros antigos para apoiar essa decisão.

7. Contato
O canal de privacidade é informado pela empresa contratante no módulo de privacidade da plataforma.`,
  },
};

export function getDefaultLegalDocument(docKey: string): LegalDocumentTemplate | null {
  return DEFAULT_LEGAL_DOCUMENTS[docKey] ?? null;
}
