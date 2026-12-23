/**
 * Blog institucional do Connect Finance (Fase 13).
 * Conteúdo próprio, com categoria, autoria, data e metadados para SEO.
 */

export interface BlogCategory {
  slug: string;
  name: string;
  description: string;
}

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  category: string;
  author: { name: string; role: string };
  publishedAt: string;
  updatedAt?: string;
  readingMinutes: number;
  keywords: string[];
  /** Blocos de conteúdo: parágrafo, subtítulo ou lista. */
  body: Array<
    | { type: "p"; text: string }
    | { type: "h2"; text: string }
    | { type: "ul"; items: string[] }
  >;
  relatedSolutions: string[];
}

export const BLOG_CATEGORIES: BlogCategory[] = [
  {
    slug: "cobranca",
    name: "Cobrança",
    description: "Rotinas, régua de lembretes e boas práticas para receber no prazo.",
  },
  {
    slug: "gestao-financeira",
    name: "Gestão financeira",
    description: "Fluxo de caixa, despesas, planejamento e indicadores do negócio.",
  },
  {
    slug: "automacao",
    name: "Automação",
    description: "WhatsApp, filas de envio, anti-ban e processos repetitivos.",
  },
  {
    slug: "produto",
    name: "Produto",
    description: "Novidades e decisões de produto do Connect Finance.",
  },
];

export const BLOG_AUTHOR = {
  name: "Equipe Connect Finance",
  role: "Conteúdo de produto e boas práticas financeiras",
};

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "como-montar-regua-de-cobranca-que-funciona",
    title: "Como montar uma régua de cobrança que funciona (sem irritar o cliente)",
    description:
      "Quantos lembretes enviar, em quais dias e com qual texto. Um roteiro prático para estruturar a régua de cobrança antes e depois do vencimento.",
    category: "cobranca",
    author: BLOG_AUTHOR,
    publishedAt: "2026-01-12",
    readingMinutes: 6,
    keywords: ["régua de cobrança", "lembrete de vencimento", "cobrança por WhatsApp"],
    body: [
      {
        type: "p",
        text: "Régua de cobrança é a sequência de lembretes enviados entre a emissão da cobrança e a confirmação do pagamento. Quando bem montada, reduz atrasos sem transformar o relacionamento em uma disputa.",
      },
      { type: "h2", text: "Antes do vencimento: avisar é mais eficiente do que cobrar" },
      {
        type: "p",
        text: "A maior parte dos atrasos acontece por esquecimento, não por má-fé. Um lembrete dois dias antes e outro no dia do vencimento resolvem boa parte dos casos. O texto deve ser curto, com valor, data e link para pagar.",
      },
      { type: "h2", text: "Depois do vencimento: aumente a objetividade, não a agressividade" },
      {
        type: "ul",
        items: [
          "D+1: lembrete simples, com o PIX e o link do portal do cliente.",
          "D+5: mensagem mais direta, oferecendo o portal para segunda via.",
          "D+10: proposta de acordo ou parcelamento, com canal para negociar.",
          "D+20: aviso final antes de suspender o serviço ou tomar a medida prevista em contrato.",
        ],
      },
      { type: "h2", text: "O que evitar" },
      {
        type: "ul",
        items: [
          "Enviar mensagens em horários inadequados ou em sequência rápida.",
          "Repetir o mesmo texto em todos os contatos.",
          "Ignorar quem pediu para não receber mensagens.",
          "Cobrar em grupo ou expor o cliente para terceiros.",
        ],
      },
      { type: "h2", text: "Como o Connect Finance ajuda" },
      {
        type: "p",
        text: "A régua do Connect Finance agenda cada lembrete uma única vez por cobrança e regra, respeita horário silencioso e opt-out, e registra o resultado de cada envio. Você edita os modelos e acompanha o histórico.",
      },
    ],
    relatedSolutions: ["automacao-de-cobranca", "sistema-de-cobranca"],
  },
  {
    slug: "fluxo-de-caixa-para-pequenas-empresas",
    title: "Fluxo de caixa para pequenas empresas: o mínimo que você precisa acompanhar",
    description:
      "Entradas confirmadas, saídas previstas e saldo projetado. Entenda quais números olhar toda semana para não ser surpreendido no fim do mês.",
    category: "gestao-financeira",
    author: BLOG_AUTHOR,
    publishedAt: "2026-01-20",
    readingMinutes: 5,
    keywords: ["fluxo de caixa", "gestão financeira", "controle financeiro"],
    body: [
      {
        type: "p",
        text: "Fluxo de caixa é a diferença entre o dinheiro que entra e o que sai em um período. Diferente do lucro contábil, ele mostra se há dinheiro disponível para pagar as contas na data em que vencem.",
      },
      { type: "h2", text: "Três visões que bastam para começar" },
      {
        type: "ul",
        items: [
          "Realizado: o que já entrou e já saiu, com data de confirmação.",
          "Previsto: cobranças em aberto e contas a pagar com vencimento futuro.",
          "Projetado: a soma das duas visões, por semana ou por mês.",
        ],
      },
      { type: "h2", text: "O erro mais comum" },
      {
        type: "p",
        text: "Contar como receita a cobrança emitida. Uma cobrança pendente não é dinheiro em caixa. Só a confirmação do pagamento deve entrar no realizado.",
      },
      { type: "h2", text: "Rotina semanal de 15 minutos" },
      {
        type: "ul",
        items: [
          "Confira cobranças vencidas e envie a régua de lembretes.",
          "Revise contas a pagar dos próximos sete dias.",
          "Compare o previsto com o realizado e ajuste o planejamento.",
        ],
      },
      {
        type: "p",
        text: "No Connect Finance, o painel financeiro separa realizado, previsto e projetado, e a cobrança paga alimenta o financeiro sem digitação duplicada.",
      },
    ],
    relatedSolutions: ["gestao-financeira", "inteligencia-financeira-com-ia"],
  },
  {
    slug: "whatsapp-na-cobranca-como-evitar-bloqueio",
    title: "WhatsApp na cobrança: como reduzir o risco de bloqueio do número",
    description:
      "Intervalos aleatórios, limite por hora, horário silencioso e opt-out. Entenda as proteções que reduzem o risco de bloqueio em envios automáticos.",
    category: "automacao",
    author: BLOG_AUTHOR,
    publishedAt: "2026-02-03",
    readingMinutes: 5,
    keywords: ["WhatsApp cobrança", "anti-ban", "Evolution API", "envio automático"],
    body: [
      {
        type: "p",
        text: "O WhatsApp bloqueia números por comportamento parecido com spam: volume alto em pouco tempo, mensagens repetidas e denúncias de destinatários. Não existe garantia de que um número nunca será bloqueado, mas é possível reduzir muito o risco.",
      },
      { type: "h2", text: "Proteções que fazem diferença" },
      {
        type: "ul",
        items: [
          "Intervalo aleatório entre envios, em vez de rajada.",
          "Limite de mensagens por hora e por dia.",
          "Horário silencioso, sem envios à noite ou de madrugada.",
          "Respeito ao opt-out de quem pediu para não receber.",
          "Pausa automática quando a conexão apresenta erro.",
        ],
      },
      { type: "h2", text: "Texto importa" },
      {
        type: "p",
        text: "Mensagens personalizadas com nome, valor e data têm menos chance de serem marcadas como spam do que textos idênticos enviados em massa. Evite links encurtados desconhecidos e excesso de emojis.",
      },
      { type: "h2", text: "O que o Connect Finance faz" },
      {
        type: "p",
        text: "A automação aplica intervalo aleatório, limite por hora, horário silencioso e opt-out, e registra cada envio com status. A conexão é feita pela sua própria instância Evolution API 2.x.",
      },
    ],
    relatedSolutions: ["automacao-de-cobranca", "controle-de-inadimplencia"],
  },
];

export function getBlogPost(slug: string): BlogPost | null {
  return BLOG_POSTS.find((post) => post.slug === slug) ?? null;
}

export function getBlogCategory(slug: string): BlogCategory | null {
  return BLOG_CATEGORIES.find((cat) => cat.slug === slug) ?? null;
}

export function formatPostDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}
