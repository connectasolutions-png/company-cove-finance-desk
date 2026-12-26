import {
  Activity,
  BarChart3,
  BellRing,
  Building2,
  CalendarClock,
  CreditCard,
  FileSignature,
  FileText,
  Landmark,
  LayoutDashboard,
  Plug,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingDown,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export const SUPPORT_EMAIL = "suporteconnectasolutions@gmail.com";

export interface LandingBenefit {
  icon: LucideIcon;
  title: string;
  text: string;
}

export const BENEFITS: LandingBenefit[] = [
  {
    icon: LayoutDashboard,
    title: "Controle financeiro centralizado",
    text: "Recebimentos, em aberto, vencidos e previsão de receita em um único painel gerencial.",
  },
  {
    icon: RefreshCw,
    title: "Automação de cobranças",
    text: "Régua de cobrança com lembretes e campanhas agendadas, respeitando consentimento e limites de envio.",
  },
  {
    icon: TrendingDown,
    title: "Redução da inadimplência",
    text: "Acompanhe vencidos, clientes inadimplentes e a evolução da inadimplência ao longo do tempo.",
  },
  {
    icon: Users,
    title: "Gestão de clientes",
    text: "Cadastro completo, histórico financeiro, documentos e acompanhamento de relacionamento em cada cliente.",
  },
  {
    icon: FileSignature,
    title: "Contratos e recorrências",
    text: "Contratos com histórico e geração automática de cobranças recorrentes conforme a periodicidade.",
  },
  {
    icon: Wallet,
    title: "Acompanhamento de pagamentos",
    text: "Status de cada cobrança, pagamentos parciais, encargos, descontos e segunda via.",
  },
  {
    icon: BarChart3,
    title: "Relatórios financeiros",
    text: "Fluxo de caixa, DRE gerencial, relatórios de planejamento e exportação em PDF e planilha.",
  },
  {
    icon: Smartphone,
    title: "Atendimento e autoatendimento",
    text: "Portal do Cliente com faturas, pagamentos e solicitações de desconto, parcelamento e vencimento.",
  },
  {
    icon: Building2,
    title: "Gestão de parceiros e revendedores",
    text: "Carteira de empresas vinculadas, ofertas comerciais, comissões, carteira e solicitações de repasse.",
  },
];

export interface LandingFeature {
  icon: LucideIcon;
  title: string;
  text: string;
  note?: string;
}

export const FEATURES: LandingFeature[] = [
  {
    icon: LayoutDashboard,
    title: "Dashboard financeiro",
    text: "Indicadores, gráficos, recebimentos, inadimplência e próximos vencimentos em uma visão gerencial por período.",
  },
  {
    icon: Users,
    title: "Gestão de clientes",
    text: "Cadastro, histórico financeiro, documentos e acompanhamento de relacionamento com cada cliente.",
  },
  {
    icon: Receipt,
    title: "Cobranças inteligentes",
    text: "Criação, acompanhamento, encargos, descontos, pagamentos parciais e segunda via da cobrança.",
  },
  {
    icon: BellRing,
    title: "Régua de cobrança",
    text: "Automação de lembretes e campanhas, respeitando consentimento, opt-out e limites de envio.",
  },
  {
    icon: FileSignature,
    title: "Contratos e recorrência",
    text: "Gestão de contratos, histórico e geração automática de cobranças recorrentes.",
  },
  {
    icon: CreditCard,
    title: "Pagamentos",
    text: "Integração com Mercado Pago, Pagar.me e Stripe, geração de PIX e boleto, baixa automática e acompanhamento de pagamentos conforme os recursos habilitados.",
    note: "Disponível após configurar as credenciais da empresa.",
  },
  {
    icon: Landmark,
    title: "Conciliação financeira",
    text: "Conferência de recebimentos, divergências e histórico de movimentações.",
  },
  {
    icon: Wallet,
    title: "Gestão financeira",
    text: "Contas a pagar, fluxo de caixa, DRE gerencial e relatórios.",
  },
  {
    icon: Sparkles,
    title: "Inteligência artificial e agente de ajuda",
    text: "Agente de ajuda com IA dentro do sistema, análises de inteligência financeira, padrões de recebimento, recomendações e identificação de variações incomuns.",
    note: "O agente de ajuda funciona em todos os planos; a IA generativa depende de provedor configurado.",
  },
  {
    icon: Plug,
    title: "API e Webhooks",
    text: "Integração com sistemas externos, documentação e gerenciamento de entregas.",
  },
  {
    icon: Smartphone,
    title: "Aplicativo instalável (PWA)",
    text: "Instale no celular ou computador, receba notificações push de cobranças e vencimentos e registre ações mesmo sem internet, com sincronização automática.",
  },
];

export interface LandingIntegration {
  icon: LucideIcon;
  title: string;
  text: string;
  benefit: string;
}

export const INTEGRATIONS: LandingIntegration[] = [
  {
    icon: CreditCard,
    title: "Mercado Pago, Pagar.me e Stripe",
    text: "Geração de PIX e boleto e confirmação de pagamento pelo webhook do provedor escolhido.",
    benefit: "Baixa automática da cobrança quando o pagamento é confirmado.",
  },
  {
    icon: Smartphone,
    title: "Evolution API / WhatsApp",
    text: "Envio de lembretes, campanhas e mensagens da régua de cobrança pela sua instância.",
    benefit: "Relacionamento e cobrança no canal em que seu cliente já está.",
  },
  {
    icon: Plug,
    title: "API e Webhooks",
    text: "API pública v1 e v2 com escopos, limites por plano e webhooks de saída para eventos do workspace.",
    benefit: "Conecte o Connect Finance aos seus sistemas e ERPs.",
  },
  {
    icon: Sparkles,
    title: "Inteligência artificial",
    text: "Agente de ajuda com IA dentro do sistema e análises de inteligência financeira, com provedor configurado pela empresa (OpenAI, Gemini ou Anthropic).",
    benefit: "Respostas e recomendações sobre a sua operação, quando habilitada.",
  },
];

export const PORTAL_ITEMS: Array<{ icon: LucideIcon; label: string }> = [
  { icon: FileText, label: "Consulta de faturas" },
  { icon: CalendarClock, label: "Visualização de vencimentos" },
  { icon: Wallet, label: "Consulta de pagamentos" },
  { icon: CreditCard, label: "Geração de PIX quando habilitado" },
  { icon: FileSignature, label: "Acompanhamento de contratos" },
  { icon: CalendarClock, label: "Solicitação de alteração de vencimento" },
  { icon: Receipt, label: "Solicitação de desconto e parcelamento" },
  { icon: Activity, label: "Atendimento e acompanhamento de solicitações" },
];

export const PARTNER_ITEMS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: Building2, title: "Programa de parceiros", text: "Vínculo de empresas à sua carteira por convite." },
  { icon: Users, title: "Revenda da plataforma", text: "Ofertas comerciais próprias para os planos." },
  { icon: Building2, title: "Sub-revendedores", text: "Gestão de parceiros vinculados ao seu escopo." },
  { icon: LayoutDashboard, title: "Empresas vinculadas", text: "Acompanhe apenas as empresas da sua carteira." },
  { icon: Receipt, title: "Comissões e carteira", text: "Comissões registradas e saldo da carteira." },
  { icon: Wallet, title: "Solicitações de repasse", text: "Peça o repasse do saldo disponível para análise." },
  { icon: Sparkles, title: "Identidade visual personalizada", text: "Marca, cores e textos próprios no white label." },
  { icon: ShieldCheck, title: "Domínio próprio", text: "Sujeito à configuração de DNS e emissão de SSL." },
];

export const SECURITY_ITEMS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: ShieldCheck, title: "Separação de dados por empresa", text: "Cada workspace acessa apenas os próprios dados, com políticas de acesso no banco." },
  { icon: Users, title: "Controle de permissões", text: "Papéis e permissões por módulo e ação para cada membro da equipe." },
  { icon: Smartphone, title: "Proteção do Portal do Cliente", text: "Acesso por link com token, limite de tentativas e escopo restrito ao cliente." },
  { icon: CalendarClock, title: "Links de acesso temporários", text: "Links do portal podem ser revogados e têm validade controlada." },
  { icon: Activity, title: "Registro de eventos e auditoria", text: "Eventos operacionais e acessos registrados para consulta." },
  { icon: Plug, title: "Proteção de integrações", text: "Credenciais de integração armazenadas de forma cifrada." },
  { icon: ShieldCheck, title: "Controle administrativo", text: "Área administrativa restrita a perfis autorizados da plataforma." },
  { icon: Smartphone, title: "Autenticação em dois fatores (2FA)", text: "Código TOTP adicional para administradores e donos de empresa." },
  { icon: Activity, title: "Limite de requisições (rate limit)", text: "Contador persistente por IP e por plano na API e nos endpoints públicos." },
  { icon: ShieldCheck, title: "Validação de arquivos enviados", text: "Uploads conferem o tipo real do arquivo e ficam restritos à pasta da própria empresa." },
];

export const FAQ_ITEMS: Array<{ question: string; answer: string }> = [
  {
    question: "O que é o Connect Finance?",
    answer:
      "É uma plataforma de gestão financeira e cobranças: organiza clientes, cobranças, contratos, pagamentos, régua de cobrança, portal do cliente, relatórios e parceiros em um único ambiente.",
  },
  {
    question: "Como funciona o período gratuito?",
    answer:
      "O plano Gratuito oferece 7 dias de teste com até 10 clientes, 50 cobranças, 100 mensagens e 1 usuário. Depois do período, você escolhe um plano pago para continuar.",
  },
  {
    question: "Como contratar um plano?",
    answer:
      "Escolha um plano na seção Planos. A compra abre com pagamento PIX (Mercado Pago, Pagar.me ou Stripe, conforme a configuração da plataforma) e a conta da sua empresa é criada logo após a confirmação do pagamento.",
  },
  {
    question: "Quais formas de pagamento estão disponíveis?",
    answer:
      "A contratação dos planos é feita por PIX (Mercado Pago, Pagar.me ou Stripe, conforme a configuração da plataforma). O Vitalício é pagamento único, sem mensalidade e sem renovação.",
  },
  {
    question: "O Connect Finance tem inteligência artificial?",
    answer:
      "Sim. O sistema tem duas camadas de IA: o Agente de ajuda, um chat dentro do sistema que responde dúvidas de uso com passo a passo e link para a tela certa (disponível em todos os planos pela base de conhecimento oficial), e a Inteligência financeira, que analisa MRR, inadimplência, ticket médio, tendências e padrões de recebimento. A IA generativa é opcional: a partir do plano Pro, a empresa pode conectar OpenAI, Gemini ou Anthropic com a própria chave, dentro dos limites mensais do plano e com consentimento registrado.",
  },
  {
    question: "O Connect Finance ajuda a economizar com a regra 50/30/20?",
    answer:
      "Sim. Em Planejamento → Regra 50/30/20 o sistema divide a renda em 50% para necessidades essenciais, 30% para desejos e crescimento e 20% para reserva, investimentos e dívidas. O painel compara a regra com as receitas e despesas reais do mês, mostra a aderência de cada faixa, classifica as categorias (e permite reclassificar), apresenta a evolução dos últimos 6 meses, sugere ações práticas para economizar e cria uma meta de reserva com um clique. O agente de ajuda com IA também explica a regra e dá dicas.",
  },
  {
    question: "Posso automatizar cobranças pelo WhatsApp?",
    answer:
      "Sim. Com a sua instância Evolution API configurada, a régua de cobrança e as campanhas enviam mensagens respeitando consentimento, opt-out e limites de envio do seu plano.",
  },
  {
    question: "Existe Portal do Cliente?",
    answer:
      "Sim. Seu cliente acessa por um link próprio para consultar faturas, vencimentos, pagamentos, contratos e abrir solicitações de desconto, parcelamento ou alteração de vencimento.",
  },
  {
    question: "Posso trabalhar com várias empresas?",
    answer:
      "Sim. Cada empresa tem seu próprio workspace, com dados isolados. O plano Business permite até 5 usuários e o Vitalício é ilimitado.",
  },
  {
    question: "Como funciona o programa de parceiros?",
    answer:
      "Parceiros autorizados recebem uma carteira de empresas vinculadas, ofertas comerciais próprias, comissões e solicitações de repasse. O cadastro é feito pelo contato com a equipe.",
  },
  {
    question: "Posso utilizar minha própria marca?",
    answer:
      "Sim. O white label permite nome, logotipo, cores e textos próprios. O domínio próprio depende da configuração de DNS e da emissão do SSL.",
  },
  {
    question: "Como entrar em contato com o suporte?",
    answer: `Pelo e-mail ${SUPPORT_EMAIL}. Respondemos em horário comercial.`,
  },
];

/** Dados exclusivamente ilustrativos para a composição visual do hero. */
export const DEMO_SERIES = [
  { label: "Jan", value: 18200, secondary: 21000 },
  { label: "Fev", value: 21400, secondary: 22500 },
  { label: "Mar", value: 19800, secondary: 23000 },
  { label: "Abr", value: 24600, secondary: 24000 },
  { label: "Mai", value: 27100, secondary: 25500 },
  { label: "Jun", value: 29800, secondary: 27000 },
];

export const DEMO_STATUS = [
  { label: "Pagas", value: 42 },
  { label: "Pendentes", value: 14 },
  { label: "Vencidas", value: 6 },
];

export const DEMO_CHARGES = [
  { client: "Cliente Exemplo A", title: "Mensalidade", due: "10/06", amount: 1290, status: "Pago" },
  { client: "Cliente Exemplo B", title: "Serviço recorrente", due: "15/06", amount: 890, status: "Pendente" },
  { client: "Cliente Exemplo C", title: "Parcela 2/3", due: "05/06", amount: 450, status: "Vencido" },
];
