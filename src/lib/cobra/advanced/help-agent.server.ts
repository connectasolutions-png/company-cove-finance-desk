/**
 * Etapa 79 — Agente de ajuda do Connect Finance.
 * Responde dúvidas de uso do sistema em linguagem natural.
 * - Base de conhecimento determinística (sempre disponível, sem custo e sem depender de plano).
 * - Camada generativa OPCIONAL pelo serviço central de IA (quando o provedor da empresa estiver
 *   ativo, com consentimento e dentro dos limites). Em qualquer bloqueio ou falha, responde com a base.
 * - Nunca executa ações: apenas orienta e indica a tela correta do sistema.
 */
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { runCentralAiCall } from "./intelligence/ai-gateway.server";
import { loadProviderSettings } from "./intelligence/provider.server";

export interface HelpLink {
  label: string;
  to: string;
}

export interface HelpTopic {
  id: string;
  title: string;
  keywords: string[];
  answer: string;
  steps?: string[];
  links: HelpLink[];
}

export interface HelpAgentAnswer {
  answer: string;
  steps: string[];
  links: HelpLink[];
  topic: string;
  source: "knowledge_base" | "ai";
  suggestions: string[];
  generated_at: string;
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "primeiros_passos",
    title: "Primeiros passos",
    keywords: ["comecar", "comecar a usar", "primeiro acesso", "configurar", "configuracao inicial", "onboarding", "como usar", "tutorial", "guia", "demonstracao", "demo", "explorar", "menu lateral", "atalho", "navegacao", "celular", "mobile", "barra inferior"],
    answer:
      "Para começar, siga a ordem: 1) cadastre seus clientes; 2) conecte o WhatsApp (Evolution API) e o meio de pagamento PIX; 3) crie a primeira cobrança; 4) ative a régua de cobrança automática. O assistente de configuração no painel inicial mostra o progresso de cada etapa. Para testar antes, use 'Explorar Demonstração Interativa' na tela de login. No desktop, a tecla [ recolhe ou expande o menu lateral; no celular (telas menores que 768px), a barra inferior dá acesso rápido a Início, Cobranças, Caixa, CRM e ao menu 'Mais' (Agenda, WhatsApp IA e Integrações).",
    steps: [
      "Abra o painel inicial e siga o checklist de configuração.",
      "Cadastre clientes em Clientes (nome, telefone com DDD e e-mail).",
      "Conecte o WhatsApp em Integrações → Evolution API.",
      "Configure o PIX em Integrações → Mercado Pago, Pagar.me ou Stripe.",
      "Crie a primeira cobrança em Cobranças.",
    ],
    links: [
      { label: "Painel inicial", to: "/" },
      { label: "Clientes", to: "/clientes" },
      { label: "Integrações", to: "/integracoes" },
      { label: "Guia do usuário", to: "/guia.html" },
    ],
  },
  {
    id: "cobrancas",
    title: "Criar e acompanhar cobranças",
    keywords: ["cobranca", "cobrancas", "boleto", "pix", "criar cobranca", "emitir", "vencimento", "link de pagamento", "qr code", "parcelar", "parcelada", "copia e cola", "cpf do pagador", "baixa automatica", "recibo"],
    answer:
      "Em Cobranças & PIX você cria cobranças avulsas ou parceladas (até 24x), acompanha o status (pendente, paga, vencida, cancelada) e reenvia o link por WhatsApp. Para emitir o PIX oficial, o modal exige Nome + Sobrenome, CPF válido (com dígito verificador) e e-mail do pagador. A tela exibe o QR Code oficial (com geração local EMV como fallback), o botão de copiar o Copia e Cola, contagem regressiva e verificação automática a cada 5 segundos. O disparo no WhatsApp envia a imagem do QR Code seguida da chave Copia e Cola. Quando o cliente paga, o Webhook marca a cobrança como Pago, lança a entrada no Financeiro e dispara o recibo no WhatsApp.",
    steps: [
      "Abra Cobranças e clique em Nova Cobrança.",
      "Escolha o cliente, o valor, a data de vencimento e, se quiser, o parcelamento (até 24x).",
      "Confira Nome + Sobrenome, CPF válido e e-mail do pagador.",
      "Salve: o QR Code PIX, o Copia e Cola e o link do portal do cliente são gerados na hora.",
      "Use as ações da cobrança para enviar por WhatsApp, copiar o PIX ou cancelar.",
    ],
    links: [
      { label: "Cobranças", to: "/cobrancas" },
      { label: "Conciliação", to: "/conciliacao" },
    ],
  },
  {
    id: "clientes",
    title: "Clientes e histórico",
    keywords: ["cliente", "clientes", "cadastrar cliente", "cpf", "cnpj", "telefone", "historico do cliente"],
    answer:
      "Em Clientes você cadastra e edita contatos, com telefone normalizado no padrão +55, CPF/CNPJ e histórico completo de cobranças, pagamentos e mensagens. O botão de histórico abre a linha do tempo do cliente.",
    links: [
      { label: "Clientes", to: "/clientes" },
      { label: "Relacionamento", to: "/relacionamento" },
    ],
  },
  {
    id: "whatsapp",
    title: "Conectar o WhatsApp",
    keywords: ["whatsapp", "evolution", "conectar whatsapp", "qr code whatsapp", "instancia", "desconectou", "numero", "global api key", "listar instancias", "modo leitura"],
    answer:
      "A conexão do WhatsApp é feita pela Evolution API em Integrações → Evolution. Informe a URL HTTPS do seu servidor Evolution (v1 ou v2) e a Global API Key, clique em Listar Instâncias e selecione a instância já conectada — o Connect Finance nunca cria nem apaga instâncias remotas. Para conectar, gere o QR Code, leia no WhatsApp do celular (Aparelhos conectados) e aguarde o status ficar conectado. Se cair, basta gerar um novo QR Code na mesma tela.",
    steps: [
      "Abra Integrações → Evolution API.",
      "Informe a URL HTTPS do servidor Evolution e a Global API Key.",
      "Clique em Listar Instâncias e selecione a instância conectada.",
      "Se precisar conectar, clique em Conectar e leia o QR Code no celular.",
      "Confirme o status Conectado antes de disparar mensagens.",
    ],
    links: [
      { label: "Integrações", to: "/integracoes" },
      { label: "Mensagens", to: "/mensagens" },
    ],
  },
  {
    id: "automacao",
    title: "Automação e régua de cobrança",
    keywords: ["automacao", "regua", "disparo", "envio automatico", "anti-ban", "antiban", "spintax", "campanha", "lembrete", "simulador", "fluxo ia", "5 nos", "webhook entrada", "messages.upsert", "cadencia"],
    answer:
      "Em Automação (aba WhatsApp & IA) você configura a régua de cobrança (mensagens automáticas antes e depois do vencimento), disparos individuais, campanhas cadenciadas em massa com validação prévia de telefones, proteção anti-ban e templates. O Fluxo IA tem 5 nós: 1) Webhook Entrada (recebe messages.upsert da Evolution API); 2) Contexto Real (carrega cobranças abertas e Base de Conhecimento); 3) Agente OpenAI (gera resposta natural com 2ª via PIX ou qualificação); 4) Captura CRM (identifica interesse e cria lead no funil); 5) Resposta WhatsApp (envia cadenciada respeitando o Anti-Ban). Use o Simulador ao Vivo em WhatsApp & IA → Fluxo IA (5 Nós) para testar antes de ativar o webhook em produção. Em Mensagens ficam os agendamentos e o histórico de envios.",
    steps: [
      "Abra Automação e escolha a aba de disparo, régua ou Fluxo IA (5 Nós).",
      "Revise as regras anti-ban e a cadência antes de ativar.",
      "Teste as respostas no Simulador ao Vivo antes de ativar o webhook.",
      "Ative a régua e acompanhe os envios em Mensagens.",
    ],
    links: [
      { label: "Automação", to: "/automacao" },
      { label: "Mensagens", to: "/mensagens" },
      { label: "Recuperação", to: "/recuperacao" },
    ],
  },
  {
    id: "ia",
    title: "Inteligência artificial do sistema",
    keywords: ["ia", "inteligencia artificial", "assistente", "openai", "gemini", "anthropic", "gpt", "chave de ia", "provedor de ia", "agente de ajuda", "ajuda com ia", "chat de ajuda"],
    answer:
      "O Connect Finance tem duas camadas de IA: (1) o assistente financeiro em Inteligência, que responde em linguagem natural com dados reais da sua empresa (ex.: 'Quanto recebi neste mês?'); e (2) o Agente de ajuda com IA, botão flutuante 'Ajuda com IA' no canto inferior direito de todas as telas, que orienta sobre o uso do sistema usando a base de ajuda e o Guia de Uso oficial. A IA generativa é opcional: para ativá-la, configure o provedor (OpenAI, Gemini ou Anthropic) em Inteligência → Provedor de IA, registre o consentimento e informe a chave. Sem provedor, as respostas continuam funcionando por regras determinísticas.",
    steps: [
      "Abra Inteligência → Provedor de IA.",
      "Escolha o provedor, informe a chave e registre o consentimento.",
      "Clique em Testar conexão e ative o assistente generativo.",
      "Para dúvidas de uso, clique no botão flutuante 'Ajuda com IA' no canto inferior direito.",
    ],
    links: [
      { label: "Inteligência", to: "/inteligencia" },
      { label: "Minha assinatura", to: "/assinatura" },
    ],
  },
  {
    id: "planos",
    title: "Planos, limites e assinatura",
    keywords: ["plano", "planos", "assinatura", "limite", "upgrade", "downgrade", "mensalidade", "preco", "valor", "vitalicio", "white label", "acesso basico", "acesso completo", "administracao"],
    answer:
      "Os planos oficiais são Gratuito (7 dias), Básico, Pro, Business e Vitalício. Cada plano define limites de clientes, cobranças, mensagens, usuários, instâncias de WhatsApp e consumo de IA por mês. A IA está incluída a partir do Pro; API pública, webhooks e White Label (mediante liberação) a partir do Business; o Vitalício inclui tudo sem mensalidade. Na Administração, contas com White Label ativo têm acesso completo (usuários, planos, assinaturas, parceiros, campanhas, licenças, backup, publicação e SEO); as demais têm acesso básico à configuração da plataforma (visão geral, configurações gerais, integrações, suporte, auditoria, acessos, saúde e diagnóstico). Veja e troque o plano em Minha assinatura.",
    links: [
      { label: "Minha assinatura", to: "/assinatura" },
      { label: "Central comercial", to: "/comercial" },
      { label: "Administração", to: "/administracao?section=overview" },
    ],
  },
  {
    id: "portal_cliente",
    title: "Portal do cliente",
    keywords: ["portal", "portal do cliente", "link do cliente", "autoatendimento", "segunda via", "cliente pagar"],
    answer:
      "Cada cobrança pode gerar um link do Portal do Cliente. Por ele, o cliente consulta faturas, paga via PIX, baixa comprovantes e abre solicitações sem precisar de login. As solicitações recebidas aparecem em Solicitações do portal.",
    links: [
      { label: "Cobranças", to: "/cobrancas" },
      { label: "Solicitações do portal", to: "/solicitacoes-portal" },
    ],
  },
  {
    id: "financeiro",
    title: "Financeiro, despesas e fluxo de caixa",
    keywords: ["financeiro", "fluxo de caixa", "despesa", "despesas", "entrada", "saida", "dre", "contas a pagar", "lucro"],
    answer:
      "Em Financeiro você acompanha entradas, saídas, fluxo de caixa e DRE. Em Despesas ficam as contas a pagar, fornecedores e centros de custo. Em Planejamento você define orçamentos, metas e cenários.",
    links: [
      { label: "Financeiro", to: "/financeiro" },
      { label: "Despesas", to: "/despesas" },
      { label: "Planejamento", to: "/planejamento" },
    ],
  },
  {
    id: "regra_50_30_20",
    title: "Regra 50/30/20 e ajuda para economizar",
    keywords: ["50/30/20", "50 30 20", "regra 50", "regra do orcamento", "economizar", "economia", "poupar", "poupanca", "reserva de emergencia", "guardar dinheiro", "necessidades", "desejos", "dividir renda", "orcamento pessoal", "orcamento familiar", "educacao financeira", "reduzir gastos", "cortar gastos", "como economizar"],
    answer:
      "O Connect Finance tem a aba Planejamento → Regra 50/30/20, que aplica a regra popularizada por Elizabeth Warren e Amelia Warren Tyagi (livro 'All Your Worth', 2005): 50% da renda para necessidades essenciais (aluguel, folha, impostos, fornecedores, energia, internet, contabilidade), 30% para desejos e crescimento (lazer, eventos, marketing discricionário, equipamentos, assinaturas opcionais) e 20% para reserva, investimentos e pagamento de dívidas. O painel usa as receitas e despesas reais do mês (ou uma renda de referência que você informar), mostra a aderência em cada faixa, classifica as categorias automaticamente e permite reclassificar cada categoria entre Necessidades, Desejos e Reserva. Também traz uma lista de ações práticas para economizar, a evolução dos últimos 6 meses e o botão 'Criar meta de reserva', que gera uma meta na aba Metas. Para economizar mais: reduza a inadimplência com a régua de cobrança e o PIX com baixa automática, renegocie custos fixos, defina teto mensal para desejos e separe a reserva logo que o dinheiro entra.",
    steps: [
      "Abra Planejamento → Regra 50/30/20.",
      "Confira a base de cálculo: receitas do mês ou informe uma renda de referência.",
      "Veja a aderência de Necessidades (50%), Desejos (30%) e Reserva (20%).",
      "Reclassifique as categorias que estiverem no grupo errado e clique em Salvar regra.",
      "Siga as dicas de economia e clique em Criar meta de reserva para acompanhar a meta na aba Metas.",
    ],
    links: [
      { label: "Planejamento", to: "/planejamento" },
      { label: "Financeiro", to: "/financeiro" },
      { label: "Metas", to: "/planejamento" },
    ],
  },
  {
    id: "conciliacao",
    title: "Conciliação de pagamentos",
    keywords: ["conciliacao", "conciliar", "divergencia", "extrato", "ofx", "cnab", "baixa", "pagamento nao identificado"],
    answer:
      "Em Conciliação você cruza cobranças, pagamentos e extrato bancário (CSV, OFX ou CNAB) para encontrar divergências e sugerir baixas com confiança. Pagamentos PIX confirmados pelo webhook entram automaticamente.",
    links: [
      { label: "Conciliação", to: "/conciliacao" },
      { label: "Integrações", to: "/integracoes" },
    ],
  },
  {
    id: "contratos",
    title: "Contratos recorrentes",
    keywords: ["contrato", "contratos", "recorrente", "recorrencia", "assinatura do cliente", "renovacao"],
    answer:
      "Em Contratos você cria contratos com periodicidade (mensal, bimestral, trimestral, semestral ou anual) e o sistema gera as cobranças conforme a recorrência. Também é possível gerar documentos a partir de modelos.",
    links: [
      { label: "Contratos", to: "/contratos" },
      { label: "Clientes", to: "/clientes" },
    ],
  },
  {
    id: "crm",
    title: "CRM e agenda",
    keywords: ["crm", "kanban", "lead", "funil", "agenda", "compromisso", "agendamento", "follow-up"],
    answer:
      "O CRM organiza leads e clientes em um funil kanban com linha do tempo de interações. A Agenda concentra compromissos e lembretes vinculados aos clientes.",
    links: [
      { label: "CRM", to: "/crm" },
      { label: "Agenda", to: "/agenda" },
    ],
  },
  {
    id: "relatorios",
    title: "Relatórios e indicadores",
    keywords: ["relatorio", "relatorios", "indicador", "dashboard", "exportar", "csv", "pdf", "metas"],
    answer:
      "Em Relatórios você gera relatórios de recebimentos, inadimplência, régua de cobrança e financeiros, com exportação em CSV/PDF e agendamento de envio. Em Inteligência ficam os indicadores, previsões e alertas.",
    links: [
      { label: "Relatórios", to: "/relatorios" },
      { label: "Inteligência", to: "/inteligencia" },
      { label: "Executivo", to: "/executivo" },
    ],
  },
  {
    id: "integracoes",
    title: "Integrações e API",
    keywords: ["integracao", "integracoes", "api", "webhook", "token", "mercadopago", "mercado pago", "pagar.me", "stripe", "erp", "open finance"],
    answer:
      "Em Integrações você conecta WhatsApp (Evolution API), meios de pagamento (Mercado Pago, Pagar.me, Stripe), ERP e Open Finance, além de gerenciar credenciais e homologação. Em Desenvolvedor ficam a API pública v1/v2, webhooks e chaves de acesso.",
    links: [
      { label: "Integrações", to: "/integracoes" },
      { label: "Desenvolvedor", to: "/desenvolvedor" },
    ],
  },
  {
    id: "equipe",
    title: "Equipe e permissões",
    keywords: ["equipe", "usuario", "usuarios", "permissao", "convite", "membro", "acesso", "cargo"],
    answer:
      "Em Equipe você convida membros e define o cargo de cada um (proprietário, administrador, financeiro, cobrança, atendimento ou leitura). As permissões por módulo controlam o que cada pessoa pode ver e fazer.",
    links: [
      { label: "Equipe", to: "/equipe" },
      { label: "Segurança e privacidade", to: "/seguranca" },
    ],
  },
  {
    id: "seguranca",
    title: "Segurança, privacidade e auditoria",
    keywords: ["seguranca", "senha", "2fa", "lgpd", "privacidade", "auditoria", "log", "backup", "excluir conta", "dados"],
    answer:
      "Em Segurança e privacidade você ativa a verificação em duas etapas, revisa sessões e cuida dos pedidos de privacidade (LGPD). Em Auditoria ficam os registros de ações da empresa. Administradores também têm a Central de Backup.",
    links: [
      { label: "Segurança e privacidade", to: "/seguranca" },
      { label: "Auditoria", to: "/auditoria" },
    ],
  },
  {
    id: "white_label",
    title: "White Label e parceiros",
    keywords: ["white label", "whitelabel", "revenda", "parceiro", "parceiros", "comissao", "dominio proprio", "marca propria", "licenca"],
    answer:
      "O White Label permite revender o sistema com sua marca e domínio próprio. Contas com White Label ativo têm acesso completo à Administração (usuários, planos, parceiros, campanhas, licenças e backup). As demais contas têm acesso básico à configuração da plataforma. Parceiros acompanham carteira, comissões e hierarquia em Parceiro.",
    links: [
      { label: "Administração", to: "/administracao?section=overview" },
      { label: "Parceiro", to: "/parceiro?tab=portfolio" },
      { label: "Minha assinatura", to: "/assinatura" },
    ],
  },
  {
    id: "suporte",
    title: "Falar com o suporte",
    keywords: ["suporte", "ajuda", "problema", "erro", "bug", "nao funciona", "contato", "atendimento", "reclamacao", "sugestao"],
    answer:
      "Se algo não funcionar, abra Ajuda e suporte e descreva o que aconteceu (tela, horário e mensagem de erro). O guia completo do usuário também está disponível no botão de ajuda (?) do topo da tela.",
    links: [
      { label: "Ajuda e suporte", to: "/sugestoes" },
      { label: "Guia do usuário", to: "/guia.html" },
    ],
  },
];

/**
 * Etapa 80 — Guia de uso oficial (espelha public/guia.html) usado como contexto
 * obrigatório da IA para que as respostas fiquem alinhadas ao sistema real.
 */
export const GUIDE_SECTIONS: Array<{ id: string; title: string; content: string }> = [
  {
    id: "primeiros-passos",
    title: "Primeiros Passos & Navegação",
    content:
      "Você pode criar uma conta real para sua empresa ou usar 'Explorar Demonstração Interativa' na tela de login para testar o fluxo com dados de exemplo. No desktop, a tecla [ ou o botão do topo da barra lateral recolhe/expande o menu. Em telas menores que 768px, a barra inferior dá acesso rápido a Início, Cobranças, Caixa, CRM e ao menu 'Mais' (Agenda, WhatsApp IA e Integrações). O assistente de configuração no painel inicial mostra o progresso de cada etapa.",
  },
  {
    id: "integracoes",
    title: "Conexões Reais (Mercado Pago, Evolution API e OpenAI)",
    content:
      "Todas as chaves são inseridas no painel e armazenadas criptografadas (AES-256-GCM) no servidor. Mercado Pago: em Integrações informe Public Key e Access Token (produção ou sandbox), clique em Testar Conexão e copie a URL do Webhook para o painel do Mercado Pago (baixa automática). Evolution API: informe a URL HTTPS do servidor Evolution (v1 ou v2) e a Global API Key, clique em Listar Instâncias e selecione a instância conectada — o Connect Finance nunca cria nem apaga instâncias remotas. O logotipo salvo em Integrações → Empresa vai para o Storage seguro (bucket cf-media).",
  },
  {
    id: "cobrancas-pix",
    title: "Cobranças & Envio Automático de PIX no WhatsApp",
    content:
      "Em Cobranças & PIX você cria cobranças avulsas ou parceladas (até 24x) e emite o PIX oficial com 1 clique. O modal exige Nome + Sobrenome, CPF válido (dígito verificador) e e-mail do pagador. Exibe QR Code oficial (com geração local EMV como fallback), botão de cópia do Copia e Cola, contagem regressiva e verificação automática a cada 5 segundos. O disparo no WhatsApp envia a imagem do QR Code seguida da chave Copia e Cola. Quando o cliente paga, o Webhook marca a cobrança como Pago, lança a entrada no Financeiro e dispara o recibo no WhatsApp.",
  },
  {
    id: "clientes-financeiro",
    title: "Clientes & Financeiro (Entradas e Saídas)",
    content:
      "Clientes: cadastro com validação de CPF e higienização automática de DDD brasileiro (+55), com anexos de contratos ou comprovantes. Financeiro: entradas confirmadas, despesas por categoria, saldo líquido, DRE simplificado e exportação CSV com um clique. Despesas concentra contas a pagar, fornecedores e centros de custo; Planejamento traz orçamentos, metas e cenários.",
  },
  {
    id: "crm-agenda",
    title: "CRM Kanban & Agenda Conectada",
    content:
      "O CRM organiza oportunidades em 6 etapas: Novo, Em Contato, Proposta, Negociação, Ganho e Perdido. Clique em Converter no card do lead para criar o cadastro em Clientes e marcar o negócio como ganho. O ícone de calendário abre a Agenda já vinculada ao contato e permite enviar lembrete via WhatsApp.",
  },
  {
    id: "automacao-ia",
    title: "Automação WhatsApp, Anti-Ban e Fluxo IA (5 Nós)",
    content:
      "Na aba WhatsApp & IA você controla disparos individuais, campanhas cadenciadas em massa com validação prévia de telefones e o agente OpenAI. O Fluxo IA tem 5 nós: 1) Webhook Entrada (recebe messages.upsert da Evolution API); 2) Contexto Real (carrega cobranças abertas e Base de Conhecimento); 3) Agente OpenAI (gera resposta natural com 2ª via PIX ou qualificação); 4) Captura CRM (identifica interesse e cria lead no funil); 5) Resposta WhatsApp (envia cadenciada respeitando o Anti-Ban). Use o Simulador ao Vivo em WhatsApp & IA → Fluxo IA (5 Nós) para testar antes de ativar o webhook em produção.",
  },
  {
    id: "seguranca",
    title: "Segurança & Isolamento Multi-Tenant",
    content:
      "Zero segredos no navegador: tokens do Mercado Pago, Evolution API e OpenAI nunca retornam em texto puro para o frontend. RLS estrito: cada empresa enxerga apenas os dados do seu próprio workspace no PostgreSQL. Proteção SSRF e HMAC: URLs da Evolution API passam por validação de segurança e webhooks do Mercado Pago suportam assinatura criptográfica. Em Segurança e privacidade ficam verificação em duas etapas, sessões e pedidos LGPD; em Auditoria ficam os registros de ações.",
  },
  {
    id: "planos-acesso",
    title: "Planos, Limites e Níveis de Acesso",
    content:
      "Planos oficiais: Gratuito (7 dias), Básico, Pro, Business e Vitalício. Cada plano define limites de clientes, cobranças, mensagens, usuários, instâncias de WhatsApp e consumo de IA por mês. A IA está incluída a partir do Pro; API pública, webhooks e White Label (mediante liberação) a partir do Business; o Vitalício inclui tudo sem mensalidade. Na Administração, contas com White Label ativo têm acesso completo (usuários, planos, assinaturas, parceiros, campanhas, licenças, backup, publicação, SEO); as demais têm acesso básico à configuração da plataforma (visão geral, configurações gerais, integrações, suporte, auditoria, acessos, saúde e diagnóstico).",
  },
  {
    id: "regra-50-30-20",
    title: "Regra 50/30/20 e Ajuda para Economizar",
    content:
      "Em Planejamento → Regra 50/30/20 o sistema aplica a regra 50/30/20 (Elizabeth Warren e Amelia Warren Tyagi, 'All Your Worth', 2005): 50% da renda para necessidades essenciais, 30% para desejos e crescimento e 20% para reserva, investimentos e dívidas. O cálculo usa as receitas e despesas reais do mês selecionado ou uma renda de referência informada. O painel mostra a aderência de cada faixa (Dentro da meta, Atenção, Acima/Abaixo da meta), a classificação automática das categorias por palavras-chave (aluguel, folha, impostos e fornecedores em Necessidades; lazer, eventos, marketing e equipamentos em Desejos; reserva, investimento, aplicação e dívidas em Reserva), permite reclassificar cada categoria e salvar a regra por empresa. A sobra do mês (receitas menos despesas) é somada à Reserva. Há ainda uma lista de ações práticas para economizar, a evolução dos últimos 6 meses e o botão 'Criar meta de reserva', que cria uma meta do tipo Reserva financeira na aba Metas. O percentual pode ser ajustado (desde que a soma seja 100%) e o botão 'Restaurar 50/30/20' volta ao padrão.",
  },
];

const DEFAULT_SUGGESTIONS = [
  "Como criar minha primeira cobrança PIX?",
  "Como conectar o WhatsApp?",
  "Como ativar a inteligência artificial?",
  "Como usar a regra 50/30/20 para economizar?",
  "Quais são os planos e limites?",
  "Como funciona o portal do cliente?",
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function matchTopics(question: string): HelpTopic[] {
  const q = normalize(question);
  const scored = HELP_TOPICS.map((topic) => {
    let score = 0;
    for (const kw of topic.keywords) {
      const k = normalize(kw);
      if (q.includes(k)) score += k.length >= 6 ? 3 : 2;
    }
    if (q.includes(normalize(topic.title))) score += 2;
    return { topic, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((s) => s.topic);
}

function buildKnowledgeAnswer(question: string): HelpAgentAnswer {
  const matches = matchTopics(question);
  if (matches.length === 0) {
    return {
      answer:
        "Não encontrei um assunto específico na base de ajuda. Posso orientar sobre cobranças PIX, clientes, WhatsApp, automação, inteligência artificial, regra 50/30/20 e economia, planos, portal do cliente, financeiro, conciliação, contratos, CRM, relatórios, integrações, equipe, segurança e White Label. Reformule a pergunta, escolha uma sugestão abaixo ou abra o Guia de Uso completo do sistema.",
      steps: [],
      links: [{ label: "Guia do usuário", to: "/guia.html" }],
      topic: "geral",
      source: "knowledge_base",
      suggestions: DEFAULT_SUGGESTIONS,
      generated_at: new Date().toISOString(),
    };
  }
  const primary = matches[0]!;
  const related = matches.slice(1);
  const links: HelpLink[] = [...primary.links];
  for (const r of related) {
    for (const l of r.links) {
      if (!links.some((x) => x.to === l.to)) links.push(l);
    }
  }
  const extra = related.length
    ? ` Também pode ajudar: ${related.map((r) => r.title.toLowerCase()).join(" e ")}.`
    : "";
  return {
    answer: `${primary.answer}${extra}`,
    steps: primary.steps ?? [],
    links: links.slice(0, 4),
    topic: primary.id,
    source: "knowledge_base",
    suggestions: DEFAULT_SUGGESTIONS.filter((s) => normalize(s) !== normalize(question)).slice(0, 4),
    generated_at: new Date().toISOString(),
  };
}

const HELP_SYSTEM_PROMPT =
  "Você é o agente de ajuda oficial do Connect Finance, um sistema brasileiro de gestão financeira, cobranças PIX, automação de cobrança no WhatsApp (Evolution API), CRM, contratos, portal do cliente e inteligência artificial. Responda em português do Brasil, de forma objetiva e cordial, em no máximo 6 frases, explicando o passo a passo dentro do sistema e citando os nomes exatos dos menus e botões. Use SOMENTE as informações fornecidas no contexto (base de ajuda + Guia de Uso oficial do sistema); se não souber, diga que não encontrou e indique o botão de ajuda (?) no topo da tela, o Guia do usuário (/guia.html) ou Ajuda e suporte. Nunca invente telas, botões, integrações ou valores de planos. Nunca prometa executar ações: você apenas orienta. Quando a pergunta envolver configuração, integração, PIX, WhatsApp, automação, CRM, financeiro, segurança, planos ou acesso administrativo, priorize o conteúdo do Guia de Uso oficial. Quando a pergunta for sobre economia, orçamento ou regra 50/30/20, explique a regra (50% necessidades, 30% desejos, 20% reserva) e indique Planejamento → Regra 50/30/20, onde o sistema calcula a aderência com os dados reais da empresa e oferece dicas para economizar.";

export async function handleHelpAgent(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  if (req.method !== "POST") throw new ResponseError("Método não permitido.", 405);

  const question = String(body.question ?? "").trim().slice(0, 500);
  if (question.length < 3) throw new ResponseError("Descreva sua dúvida.", 400);

  const base = buildKnowledgeAnswer(question);
  const historyRaw = Array.isArray(body.history) ? body.history : [];
  const history = historyRaw
    .slice(-6)
    .map((item) => {
      const row = (item ?? {}) as Record<string, unknown>;
      const role = row["role"] === "assistant" ? "assistant" : "user";
      return { role: role as "user" | "assistant", content: String(row["content"] ?? "").slice(0, 600) };
    })
    .filter((m) => m.content.length > 0);

  let answer = base.answer;
  let source: HelpAgentAnswer["source"] = "knowledge_base";

  try {
    const config = await loadProviderSettings(admin, auth.workspaceId);
    const generativeActive =
      config.enabled &&
      config.has_key &&
      config.consent_granted &&
      config.generative_assistant_enabled;
    if (generativeActive) {
      const topicContext = matchTopics(question)
        .map((t) => `[${t.title}] ${t.answer}${t.steps?.length ? ` Passos: ${t.steps.join(" ")}` : ""}`)
        .join("\n");
      const guideContext = GUIDE_SECTIONS.map((g) => `[Guia · ${g.title}] ${g.content}`).join("\n");
      const contextText = [topicContext, guideContext].filter(Boolean).join("\n");
      const result = await runCentralAiCall(admin, {
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        feature: "help_agent",
        featureKey: "int_ai",
        systemPrompt: HELP_SYSTEM_PROMPT,
        userContent: `Contexto da base de ajuda:\n${topicContext || "Nenhum tópico específico encontrado."}\n\nGuia de Uso oficial do Connect Finance:\n${guideContext}\n\nDúvida do usuário: ${question}`,
        history,
        temperature: 0.2,
        maxTokens: 450,
        timeoutMs: 18_000,
        dataSentSummary: { help_agent: true, personal_data_sent: false, question_chars: question.length },
      });
      if (result.ok && result.text.trim().length > 0) {
        answer = result.text.trim();
        source = "ai";
      }
    }
  } catch {
    // Falha silenciosa: a base de conhecimento sempre responde.
  }

  const payload: HelpAgentAnswer = { ...base, answer, source };
  return jsonResponse(req, { data: payload, error: null });
}
