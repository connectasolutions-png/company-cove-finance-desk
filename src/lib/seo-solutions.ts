/**
 * Conteúdo das páginas públicas de solução (Fase 13).
 * Cada página responde a uma intenção de busca real e aponta para recursos
 * que existem no Connect Finance — sem promessas de posicionamento.
 */

export interface SolutionFeature {
  title: string;
  text: string;
}

export interface SolutionFaq {
  question: string;
  answer: string;
}

export interface Solution {
  slug: string;
  name: string;
  title: string;
  description: string;
  kicker: string;
  h1: string;
  intro: string;
  problem: string;
  features: SolutionFeature[];
  steps: SolutionFeature[];
  faq: SolutionFaq[];
  related: string[];
  keywords: string[];
}

export const SOLUTIONS: Solution[] = [
  {
    slug: "sistema-de-cobranca",
    name: "Sistema de cobrança",
    title: "Sistema de cobrança com PIX e régua automática",
    description:
      "Organize cobranças recorrentes e avulsas, gere PIX com QR Code e Copia e Cola pelo Mercado Pago e acompanhe cada vencimento em um só painel.",
    kicker: "COBRANÇA ORGANIZADA",
    h1: "Sistema de cobrança para quem precisa receber no prazo",
    intro:
      "O Connect Finance centraliza clientes, cobranças e vencimentos. Cada cobrança gera um PIX com QR Code e código Copia e Cola, com status atualizado conforme o pagamento é identificado.",
    problem:
      "Planilhas e mensagens soltas fazem a cobrança depender da memória de alguém. Quando o vencimento passa, ninguém sabe quem já pagou, quem precisa de lembrete e qual valor está em aberto.",
    features: [
      {
        title: "Cobranças avulsas e recorrentes",
        text: "Crie uma cobrança pontual ou vincule a um contrato com periodicidade mensal, bimestral, trimestral, semestral ou anual.",
      },
      {
        title: "PIX via Mercado Pago",
        text: "A cobrança gera QR Code e PIX Copia e Cola com as credenciais da sua empresa. A confirmação chega pelo webhook do Mercado Pago.",
      },
      {
        title: "Status claro por cobrança",
        text: "Pendente, paga, vencida ou cancelada — com histórico de pagamentos parciais e comprovantes enviados pelo cliente.",
      },
      {
        title: "Régua de lembretes",
        text: "Mensagens antes do vencimento, no dia e após o atraso, com modelos editáveis e envio pelo WhatsApp conectado à sua empresa.",
      },
    ],
    steps: [
      { title: "Cadastre o cliente", text: "Nome, telefone com DDD e e-mail opcional. O telefone é validado antes de qualquer envio." },
      { title: "Crie a cobrança", text: "Defina valor, vencimento e descrição. O PIX é gerado na hora e pode ser enviado por WhatsApp ou link." },
      { title: "Acompanhe o recebimento", text: "O painel mostra o que vence hoje, o que está em atraso e o que já foi confirmado." },
    ],
    faq: [
      {
        question: "Preciso de conta no Mercado Pago para gerar PIX?",
        answer:
          "Sim. As credenciais do Mercado Pago são configuradas por empresa em Integrações. Sem credenciais válidas, a cobrança fica registrada, mas o PIX não é emitido.",
      },
      {
        question: "O pagamento é confirmado automaticamente?",
        answer:
          "A confirmação depende do webhook do Mercado Pago configurado para a sua conta. Também é possível registrar a conferência manual de um comprovante enviado pelo cliente.",
      },
      {
        question: "Posso cobrar de clientes diferentes com valores diferentes?",
        answer:
          "Sim. Cada cobrança tem valor, vencimento e descrição próprios, e pode ser vinculada a um contrato quando for recorrente.",
      },
    ],
    related: ["automacao-de-cobranca", "controle-de-inadimplencia", "portal-do-cliente"],
    keywords: ["sistema de cobrança", "cobrança PIX", "gerar PIX", "cobrança recorrente"],
  },
  {
    slug: "gestao-financeira",
    name: "Gestão financeira",
    title: "Gestão financeira com fluxo de caixa e despesas",
    description:
      "Acompanhe receitas, despesas, contas a pagar, centros de custo e fluxo de caixa em um painel único, com relatórios e conciliação bancária manual.",
    kicker: "VISÃO FINANCEIRA COMPLETA",
    h1: "Gestão financeira conectada à sua cobrança",
    intro:
      "Receber é só metade do trabalho. O Connect Finance reúne o que entrou, o que saiu e o que ainda vai vencer, para você decidir com números do próprio negócio.",
    problem:
      "Quando o financeiro vive em abas separadas, o caixa de hoje não conversa com o contas a pagar de amanhã. O resultado aparece tarde, quando já não dá para agir.",
    features: [
      {
        title: "Fluxo de caixa",
        text: "Entradas confirmadas, saídas pagas e saldo projetado por período, com comparativo entre meses.",
      },
      {
        title: "Despesas e contas a pagar",
        text: "Cadastre despesas fixas e variáveis, categorize, anexe comprovantes e marque como pagas.",
      },
      {
        title: "Planejamento e orçamento",
        text: "Defina metas, orçamentos por categoria, centros de custo e simule cenários antes de assumir um compromisso.",
      },
      {
        title: "Relatórios e conciliação",
        text: "DRE simplificado, relatórios por período e conciliação entre lançamentos e extratos importados.",
      },
    ],
    steps: [
      { title: "Registre o que entra", text: "Cobranças pagas alimentam o financeiro automaticamente, sem digitação duplicada." },
      { title: "Lance o que sai", text: "Despesas, fornecedores e impostos com categoria e centro de custo." },
      { title: "Leia o resultado", text: "Compare receita, despesa e margem por período e ajuste o planejamento." },
    ],
    faq: [
      {
        question: "O Connect Finance substitui a contabilidade?",
        answer:
          "Não. Ele organiza a gestão financeira do dia a dia e gera relatórios de apoio. A escrituração contábil e obrigações fiscais continuam com o seu contador.",
      },
      {
        question: "Consigo importar extratos?",
        answer:
          "A conciliação permite confrontar lançamentos com um extrato importado em formato CSV, apontando divergências para conferência manual.",
      },
      {
        question: "Os dados financeiros de uma empresa aparecem para outra?",
        answer:
          "Não. Cada empresa tem seu próprio espaço, com isolamento por empresa nas políticas de acesso do banco de dados.",
      },
    ],
    related: ["inteligencia-financeira-com-ia", "sistema-de-cobranca", "contratos-e-recorrencia"],
    keywords: ["gestão financeira", "fluxo de caixa", "contas a pagar", "controle financeiro empresarial"],
  },
  {
    slug: "automacao-de-cobranca",
    name: "Automação de cobrança",
    title: "Automação de cobrança no WhatsApp com régua e anti-ban",
    description:
      "Configure lembretes automáticos antes e depois do vencimento, com intervalos seguros, horário permitido, opt-out e histórico de cada envio.",
    kicker: "COBRANÇA NO PILOTO AUTOMÁTICO",
    h1: "Automação de cobrança que fala com o cliente na hora certa",
    intro:
      "A régua de cobrança envia lembretes por WhatsApp conforme o vencimento de cada cobrança. Você define as regras; o sistema enfileira, respeita os limites e registra o resultado de cada mensagem.",
    problem:
      "Lembrar manualmente de cada cliente consome tempo e ainda gera cobranças fora de hora, mensagens repetidas e risco de bloqueio do número.",
    features: [
      {
        title: "Régua por vencimento",
        text: "Mensagens X dias antes, no dia do vencimento e X dias depois, com modelos com variáveis como nome, valor e link do portal.",
      },
      {
        title: "Fila com idempotência",
        text: "Cada lembrete é agendado uma única vez por cobrança e regra, com até três tentativas em caso de falha.",
      },
      {
        title: "Proteção do número",
        text: "Intervalo aleatório entre envios, limite por hora, horário silencioso e pausa automática em caso de erro de conexão.",
      },
      {
        title: "Opt-out e consentimento",
        text: "Clientes que pediram para não receber mensagens são respeitados em todos os envios.",
      },
    ],
    steps: [
      { title: "Conecte o WhatsApp", text: "Use sua instância Evolution API 2.x com QR Code pareado pela própria empresa." },
      { title: "Escolha os modelos", text: "Edite o texto de cada etapa da régua e teste o envio para o seu próprio número." },
      { title: "Ative a régua", text: "O processamento agendado envia os lembretes vencidos e registra sucesso ou falha." },
    ],
    faq: [
      {
        question: "O envio automático funciona sem o WhatsApp conectado?",
        answer:
          "Não. A régua depende de uma instância Evolution API conectada e com o número pareado. Sem conexão, as mensagens ficam pendentes ou falham com registro do motivo.",
      },
      {
        question: "Existe risco de bloqueio do número?",
        answer:
          "As proteções reduzem o risco, mas não eliminam. O WhatsApp pode bloquear números por denúncias de destinatários. Use linguagem respeitosa e respeite o opt-out.",
      },
      {
        question: "Posso pausar a automação de uma empresa?",
        answer:
          "Sim. A automação pode ser pausada a qualquer momento, e a fila deixa de processar novos envios enquanto estiver pausada.",
      },
    ],
    related: ["sistema-de-cobranca", "controle-de-inadimplencia", "portal-do-cliente"],
    keywords: ["automação de cobrança", "cobrança automática WhatsApp", "régua de cobrança", "lembrete de vencimento"],
  },
  {
    slug: "controle-de-inadimplencia",
    name: "Controle de inadimplência",
    title: "Controle de inadimplência com recuperação e acordos",
    description:
      "Identifique clientes em atraso, priorize a recuperação por risco e registre acordos, parcelamentos e promessas de pagamento.",
    kicker: "RECUPERE SEM DESGASTAR O RELACIONAMENTO",
    h1: "Controle de inadimplência com ação antes do prejuízo",
    intro:
      "O Connect Finance mostra quanto está vencido, quem está atrasado e há quanto tempo. A partir daí, organiza a recuperação com mensagens, acordos e acompanhamento.",
    problem:
      "Inadimplência não é só um número no relatório. Sem saber quem atrasou, por quanto tempo e qual o histórico, a cobrança vira insistência e o acordo vira promessa esquecida.",
    features: [
      {
        title: "Aging de vencidos",
        text: "Cobranças em atraso agrupadas por faixa de dias, com valor total e cliente responsável.",
      },
      {
        title: "Segmentação para recuperação",
        text: "Clientes separados por perfil de recorrência e risco, para escolher a abordagem certa em cada caso.",
      },
      {
        title: "Acordos e parcelamentos",
        text: "Registre propostas, parcelas, vencimentos e situação do acordo, com histórico de negociação.",
      },
      {
        title: "Monitoramento de falhas",
        text: "Mensagens que falharam podem ser reenfileiradas, e o monitor mostra o que está pendente ou atrasado.",
      },
    ],
    steps: [
      { title: "Veja o que está vencido", text: "O painel separa vencido, em aberto e recebido, com taxa de inadimplência do período." },
      { title: "Defina a abordagem", text: "Escolha o tom da mensagem conforme o tempo de atraso e o histórico do cliente." },
      { title: "Feche o acordo", text: "Registre o parcelamento e acompanhe cada parcela até a quitação." },
    ],
    faq: [
      {
        question: "O sistema negativa clientes automaticamente?",
        answer:
          "Não. O Connect Finance não consulta bureaus de crédito nem inclui nomes em cadastros de inadimplentes. Ele organiza a recuperação dentro do seu relacionamento.",
      },
      {
        question: "Como funciona o acordo?",
        answer:
          "O acordo registra as condições combinadas e gera as parcelas com vencimentos. O acompanhamento é feito pelo próprio painel de negociações.",
      },
      {
        question: "Consigo ver quais mensagens de cobrança falharam?",
        answer:
          "Sim. O histórico de mensagens mostra o status de cada envio e o motivo da falha quando informado pela integração.",
      },
    ],
    related: ["automacao-de-cobranca", "sistema-de-cobranca", "inteligencia-financeira-com-ia"],
    keywords: ["controle de inadimplência", "recuperação de crédito", "acordo de pagamento", "cobrança de vencidos"],
  },
  {
    slug: "portal-do-cliente",
    name: "Portal do cliente",
    title: "Portal do cliente para PIX, contratos e comprovantes",
    description:
      "Ofereça um portal com link seguro para o cliente consultar cobranças em aberto, pagar via PIX, baixar contratos e enviar comprovantes.",
    kicker: "AUTOSSERVIÇO PARA O SEU CLIENTE",
    h1: "Portal do cliente: menos ida e volta no WhatsApp",
    intro:
      "Cada cliente recebe um link próprio e seguro para acompanhar o que deve, o que já pagou e os contratos vigentes. O portal usa a identidade visual da sua empresa.",
    problem:
      "Boa parte das mensagens recebidas é a mesma pergunta: “qual é o meu saldo?”, “me manda o PIX de novo?”, “já pagou?”. Responder uma a uma consome o time e atrasa o resto.",
    features: [
      {
        title: "Link seguro por cliente",
        text: "Acesso por token opaco, sem senha para decorar, com registro de acesso e possibilidade de revogação.",
      },
      {
        title: "Cobranças e PIX",
        text: "O cliente vê o que está em aberto, copia o código PIX ou abre o QR Code e consulta o histórico de pagamentos.",
      },
      {
        title: "Contratos e comprovantes",
        text: "Contratos ficam disponíveis para leitura e o cliente pode enviar comprovante de pagamento pelo próprio portal.",
      },
      {
        title: "Identidade da sua empresa",
        text: "Nome comercial, logotipo, cor e mensagens de boas-vindas configuráveis no plano com recursos de personalização.",
      },
    ],
    steps: [
      { title: "Gere o link", text: "O link do portal pode ser criado por cliente e enviado junto com a cobrança." },
      { title: "O cliente consulta", text: "Ele vê pendências, vencidos, pagos, contratos e histórico em uma página responsiva." },
      { title: "Você é avisado", text: "Comprovantes enviados e solicitações de suporte aparecem para a sua equipe." },
    ],
    faq: [
      {
        question: "O portal expõe dados de outros clientes?",
        answer:
          "Não. O token é único por cliente e o portal só retorna os dados vinculados àquele token. As páginas do portal também não são indexadas por mecanismos de busca.",
      },
      {
        question: "O cliente precisa criar conta?",
        answer:
          "Não. O acesso é feito pelo link seguro enviado pela empresa, o que reduz atrito para quem só quer pagar ou consultar um contrato.",
      },
      {
        question: "Posso revogar o acesso?",
        answer:
          "Sim. Os links do portal podem ser revogados, e um link revogado deixa de abrir os dados do cliente.",
      },
    ],
    related: ["sistema-de-cobranca", "contratos-e-recorrencia", "automacao-de-cobranca"],
    keywords: ["portal do cliente", "autoatendimento financeiro", "link de pagamento PIX", "segunda via de cobrança"],
  },
  {
    slug: "contratos-e-recorrencia",
    name: "Contratos e recorrência",
    title: "Gestão de contratos, recorrência e documentos",
    description:
      "Padronize contratos com modelos e variáveis, controle vigência, gere cobranças recorrentes e guarde documentos assinados com segurança.",
    kicker: "CONTRATOS QUE GERAM COBRANÇA",
    h1: "Gestão de contratos e recorrência sem planilha de controle",
    intro:
      "Modelos de contrato com variáveis preenchidas a partir do cadastro, controle de vigência e geração de cobranças conforme a periodicidade contratada.",
    problem:
      "Contrato assinado em pasta compartilhada, vencimento anotado em agenda e cobrança criada à mão. Quando um dos três falha, o cliente usa o serviço sem pagar ou paga sem contrato.",
    features: [
      {
        title: "Modelos com variáveis",
        text: "Monte o texto do contrato com variáveis de cliente, valor, periodicidade e datas, e reutilize em novos contratos.",
      },
      {
        title: "Vigência e renovação",
        text: "Acompanhe início, fim, periodicidade e situação de cada contrato, com alerta de contratos próximos do vencimento.",
      },
      {
        title: "Cobrança recorrente",
        text: "Contratos ativos podem originar cobranças conforme a periodicidade definida, mantendo o histórico vinculado.",
      },
      {
        title: "Documentos e anexos",
        text: "Upload privado de documentos com tipos de arquivo permitidos e acesso controlado por empresa.",
      },
    ],
    steps: [
      { title: "Crie o modelo", text: "Escreva o contrato uma vez com as variáveis disponíveis e valide antes de usar." },
      { title: "Vincule ao cliente", text: "Gere o contrato preenchido, defina vigência e periodicidade." },
      { title: "Cobre conforme o contrato", text: "As cobranças seguem a periodicidade e ficam vinculadas ao contrato e ao cliente." },
    ],
    faq: [
      {
        question: "O Connect Finance assina contratos eletronicamente?",
        answer:
          "Não. O sistema gera e armazena o documento e registra o status de assinatura. A assinatura eletrônica com validade jurídica depende de um serviço externo especializado, que não está integrado por padrão.",
      },
      {
        question: "Onde os contratos ficam armazenados?",
        answer:
          "Os documentos ficam em armazenamento privado, acessíveis apenas para a empresa responsável e para o cliente pelo link do portal quando disponibilizado.",
      },
      {
        question: "Posso usar meu contrato atual?",
        answer:
          "Sim. Basta cadastrá-lo como modelo e substituir os trechos variáveis pelas variáveis disponíveis no editor.",
      },
    ],
    related: ["portal-do-cliente", "sistema-de-cobranca", "gestao-financeira"],
    keywords: ["gestão de contratos", "contrato recorrente", "cobrança recorrente", "modelo de contrato"],
  },
  {
    slug: "inteligencia-financeira-com-ia",
    name: "Inteligência financeira com IA",
    title: "Inteligência financeira com IA, previsões e alertas",
    description:
      "Use indicadores, previsões de recebimento, análise de risco e um assistente com IA opcional para entender o seu financeiro em linguagem natural.",
    kicker: "DADOS QUE EXPLICAM O SEU CAIXA",
    h1: "Inteligência financeira com IA para decidir com antecedência",
    intro:
      "O Connect Finance transforma cobranças, despesas e contratos em indicadores, previsões e alertas. O assistente com IA responde perguntas sobre os dados da própria empresa, quando configurado.",
    problem:
      "Ter muitos números não é o mesmo que entender o negócio. Sem previsão de recebimento e sem sinal de risco, o problema só aparece no extrato.",
    features: [
      {
        title: "Previsão de recebimento",
        text: "Projeção de entrada de caixa por cenário, considerando histórico de pagamentos e inadimplência.",
      },
      {
        title: "Risco por cliente",
        text: "Classificação de risco de atraso com base no comportamento de pagamento e no valor em aberto.",
      },
      {
        title: "Alertas e relatórios inteligentes",
        text: "Avisos de variação relevante, concentração de vencidos e relatórios prontos por período.",
      },
      {
        title: "Assistente com IA opcional",
        text: "Perguntas em linguagem natural sobre os dados da empresa, com chave de provedor configurada por você e registro de uso.",
      },
    ],
    steps: [
      { title: "Alimente os dados", text: "Cobranças, pagamentos, despesas e contratos já registrados formam a base da análise." },
      { title: "Leia os indicadores", text: "Veja previsão, risco e tendências no painel de inteligência." },
      { title: "Pergunte ao assistente", text: "Se configurar um provedor de IA, faça perguntas sobre o seu próprio financeiro." },
    ],
    faq: [
      {
        question: "A IA usa dados de outras empresas?",
        answer:
          "Não. As consultas do assistente são restritas aos dados da empresa autenticada. O uso de IA é opcional e depende de uma chave de provedor configurada pela própria empresa.",
      },
      {
        question: "As previsões são garantia de recebimento?",
        answer:
          "Não. Previsões são estimativas baseadas no histórico e em cenários definidos por você. Elas apoiam a decisão, mas não garantem resultado.",
      },
      {
        question: "Preciso contratar IA para usar o sistema?",
        answer:
          "Não. Indicadores, previsões e relatórios funcionam sem IA. O assistente é um recurso adicional e opcional.",
      },
    ],
    related: ["gestao-financeira", "controle-de-inadimplencia", "sistema-de-cobranca"],
    keywords: ["inteligência financeira", "IA para finanças", "previsão de recebimento", "análise de risco de clientes"],
  },
];

export function getSolution(slug: string): Solution | null {
  return SOLUTIONS.find((item) => item.slug === slug) ?? null;
}
