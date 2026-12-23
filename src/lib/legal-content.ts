/**
 * Etapa 30 — Estrutura inicial dos documentos jurídicos.
 * Estes textos são MODELOS DE ESTRUTURA, não declarações jurídicas prontas:
 * não definem bases legais, prazos de retenção, compromissos contratuais nem
 * afirmam conformidade automática. Cada empresa deve revisar com profissional
 * habilitado antes de publicar.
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

const REVIEW_NOTE =
  "AVISO DE REVISÃO: este documento é um modelo estrutural. A empresa deve completar as informações aplicáveis ao seu negócio e submetê-lo a revisão por profissional jurídico antes de publicar.";

export const DEFAULT_LEGAL_DOCUMENTS: Record<string, LegalDocumentTemplate> = {
  privacy_policy: {
    doc_key: "privacy_policy",
    title: "Política de Privacidade",
    version: "1.0",
    content: `${REVIEW_NOTE}

1. Quem somos
Esta Política de Privacidade descreve como os dados pessoais são tratados na plataforma Connect Finance, utilizada pela empresa contratante para gestão financeira, cobranças, automação de mensagens e Portal do Cliente.

2. Dados tratados
A plataforma pode armazenar dados de identificação e contato de clientes da empresa contratante (nome, e-mail, telefone, documento mascarado, endereço), dados financeiros (cobranças, pagamentos, contratos, acordos), registros de mensagens enviadas, anexos enviados pelo Portal do Cliente e registros técnicos de acesso e auditoria.

3. Finalidades
Os dados são utilizados para operar as funcionalidades contratadas: emissão e acompanhamento de cobranças, envio de mensagens de cobrança, geração de relatórios, atendimento de solicitações do titular e segurança da informação.

4. Compartilhamento com terceiros
A plataforma integra serviços externos escolhidos pela empresa contratante, como gateway de pagamento (Mercado Pago), provedor de mensagens (Evolution API) e provedor de inteligência artificial. O envio de dados a esses serviços depende da configuração feita pela própria empresa.

5. Direitos do titular
O titular pode solicitar confirmação de tratamento, acesso, correção, portabilidade, informação sobre compartilhamento e eliminação de dados, conforme a legislação aplicável. As solicitações são registradas no módulo de privacidade da plataforma com protocolo e prazo de resposta definido pela empresa contratante.

6. Retenção
Os dados são mantidos pelo período necessário às finalidades informadas e às obrigações legais de guarda aplicáveis à empresa contratante. A eliminação depende de análise jurídica e não é executada automaticamente pela plataforma.

7. Canal de contato
As solicitações relacionadas à privacidade devem ser encaminhadas pelo canal informado pela empresa contratante na plataforma.

8. Atualizações
Esta política pode ser atualizada para refletir mudanças na legislação ou nas funcionalidades da plataforma. A versão vigente é identificada no documento.`,
  },
  terms_of_use: {
    doc_key: "terms_of_use",
    title: "Termos de Uso",
    version: "1.0",
    content: `${REVIEW_NOTE}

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

6. Disponibilidade
A plataforma adota medidas técnicas de segurança e backup, sem garantia de operação ininterrupta. Manutenções programadas podem ser comunicadas previamente.

7. Encerramento
O acesso pode ser encerrado por solicitação da empresa contratante ou por descumprimento destes Termos. Dados financeiros e históricos podem ser mantidos pelo período exigido por obrigações legais de guarda.

8. Legislação aplicável
Estes Termos são regidos pela legislação brasileira. Eventuais controvérsias serão resolvidas conforme as regras contratuais aplicáveis à contratação.`,
  },
  cookie_policy: {
    doc_key: "cookie_policy",
    title: "Política de Cookies",
    version: "1.0",
    content: `${REVIEW_NOTE}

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
    content: `${REVIEW_NOTE}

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
