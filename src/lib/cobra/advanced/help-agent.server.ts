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
    keywords: ["comecar", "comecar a usar", "primeiro acesso", "configurar", "configuracao inicial", "onboarding", "como usar", "tutorial", "guia"],
    answer:
      "Para começar, siga a ordem: 1) cadastre seus clientes; 2) conecte o WhatsApp (Evolution API) e o meio de pagamento PIX; 3) crie a primeira cobrança; 4) ative a régua de cobrança automática. O assistente de configuração no painel inicial mostra o progresso de cada etapa.",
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
    ],
  },
  {
    id: "cobrancas",
    title: "Criar e acompanhar cobranças",
    keywords: ["cobranca", "cobrancas", "boleto", "pix", "criar cobranca", "emitir", "vencimento", "link de pagamento", "qr code"],
    answer:
      "Em Cobranças você cria cobranças PIX (ou boleto/cartão conforme o provedor conectado), acompanha o status (pendente, paga, vencida, cancelada) e reenvia o link por WhatsApp. Cada cobrança gera um QR Code e um código copia e cola.",
    steps: [
      "Abra Cobranças e clique em Nova Cobrança.",
      "Escolha o cliente, o valor e a data de vencimento.",
      "Salve: o QR Code PIX e o link do portal do cliente são gerados na hora.",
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
    keywords: ["whatsapp", "evolution", "conectar whatsapp", "qr code whatsapp", "instancia", "desconectou", "numero"],
    answer:
      "A conexão do WhatsApp é feita pela Evolution API em Integrações → Evolution. Gere o QR Code, leia no WhatsApp do celular (Aparelhos conectados) e aguarde o status ficar conectado. Se cair, basta gerar um novo QR Code na mesma tela.",
    steps: [
      "Abra Integrações → Evolution API.",
      "Clique em Conectar e leia o QR Code no celular.",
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
    keywords: ["automacao", "regua", "disparo", "envio automatico", "anti-ban", "antiban", "spintax", "campanha", "lembrete"],
    answer:
      "Em Automação você configura a régua de cobrança (mensagens automáticas antes e depois do vencimento), disparos individuais e em massa, proteção anti-ban e templates. Em Mensagens ficam os agendamentos e o histórico de envios.",
    steps: [
      "Abra Automação e escolha a aba de disparo ou régua.",
      "Revise as regras anti-ban e a cadência antes de ativar.",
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
    keywords: ["ia", "inteligencia artificial", "assistente", "openai", "gemini", "anthropic", "gpt", "chave de ia", "provedor de ia"],
    answer:
      "O Connect Finance tem um assistente financeiro com IA em Inteligência: você pergunta em linguagem natural (ex.: 'Quanto recebi neste mês?') e ele responde com dados reais da sua empresa. A IA generativa é opcional: para ativá-la, configure o provedor (OpenAI, Gemini ou Anthropic) em Inteligência → Provedor de IA, registre o consentimento e informe a chave. Sem provedor, as respostas continuam funcionando por regras determinísticas.",
    steps: [
      "Abra Inteligência → Provedor de IA.",
      "Escolha o provedor, informe a chave e registre o consentimento.",
      "Clique em Testar conexão e ative o assistente generativo.",
    ],
    links: [
      { label: "Inteligência", to: "/inteligencia" },
      { label: "Minha assinatura", to: "/assinatura" },
    ],
  },
  {
    id: "planos",
    title: "Planos, limites e assinatura",
    keywords: ["plano", "planos", "assinatura", "limite", "upgrade", "downgrade", "mensalidade", "preco", "valor", "vitalicio", "white label"],
    answer:
      "Os planos oficiais são Gratuito (7 dias), Básico, Pro, Business e Vitalício. Cada plano define limites de clientes, cobranças, mensagens, usuários, instâncias de WhatsApp e consumo de IA por mês. A IA está incluída a partir do Pro; API pública, webhooks e White Label (mediante liberação) a partir do Business; o Vitalício inclui tudo sem mensalidade. Veja e troque o plano em Minha assinatura.",
    links: [
      { label: "Minha assinatura", to: "/assinatura" },
      { label: "Central comercial", to: "/comercial" },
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

const DEFAULT_SUGGESTIONS = [
  "Como criar minha primeira cobrança PIX?",
  "Como conectar o WhatsApp?",
  "Como ativar a inteligência artificial?",
  "Quais são os planos e limites?",
  "Como funciona o portal do cliente?",
  "Como convidar alguém para a equipe?",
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
        "Não encontrei um assunto específico na base de ajuda. Posso orientar sobre cobranças PIX, clientes, WhatsApp, automação, inteligência artificial, planos, portal do cliente, financeiro, conciliação, contratos, CRM, relatórios, integrações, equipe, segurança e White Label. Reformule a pergunta ou escolha uma sugestão abaixo.",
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
  "Você é o agente de ajuda do Connect Finance, um sistema brasileiro de gestão financeira, cobranças PIX, automação de cobrança no WhatsApp, CRM, contratos, portal do cliente e inteligência artificial. Responda em português do Brasil, de forma objetiva e cordial, em no máximo 6 frases, explicando o passo a passo dentro do sistema. Use SOMENTE as informações fornecidas no contexto da base de ajuda; se não souber, diga que não encontrou e indique o botão de ajuda (?) ou Ajuda e suporte. Nunca invente telas, botões ou valores de planos. Nunca prometa executar ações: você apenas orienta.";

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
      const contextText = matchTopics(question)
        .map((t) => `[${t.title}] ${t.answer}${t.steps?.length ? ` Passos: ${t.steps.join(" ")}` : ""}`)
        .join("\n");
      const result = await runCentralAiCall(admin, {
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        feature: "help_agent",
        featureKey: "int_ai",
        systemPrompt: HELP_SYSTEM_PROMPT,
        userContent: `Contexto da base de ajuda:\n${contextText || "Nenhum tópico específico encontrado."}\n\nDúvida do usuário: ${question}`,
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
