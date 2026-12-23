// Renderização de modelos de contrato e montagem de dados para PDF (Fase 9).
// Funções puras — não acessam banco nem rede.

export interface ContractTemplateVars {
  empresa_nome: string;
  empresa_cnpj: string;
  empresa_endereco: string;
  empresa_email: string;
  empresa_telefone: string;
  cliente_nome: string;
  cliente_documento: string;
  cliente_email: string;
  cliente_endereco: string;
  contrato_nome: string;
  contrato_descricao: string;
  contrato_valor: string;
  contrato_periodicidade: string;
  contrato_inicio: string;
  contrato_fim: string;
  contrato_dia_vencimento: string;
  contrato_condicoes_pagamento: string;
  contrato_servicos: string;
  data_hoje: string;
}

export const TEMPLATE_VARIABLES: Array<{ key: keyof ContractTemplateVars; label: string }> = [
  { key: "empresa_nome", label: "Nome da empresa" },
  { key: "empresa_cnpj", label: "CNPJ da empresa" },
  { key: "empresa_endereco", label: "Endereço da empresa" },
  { key: "empresa_email", label: "E-mail da empresa" },
  { key: "empresa_telefone", label: "Telefone da empresa" },
  { key: "cliente_nome", label: "Nome do cliente" },
  { key: "cliente_documento", label: "CPF/CNPJ do cliente" },
  { key: "cliente_email", label: "E-mail do cliente" },
  { key: "cliente_endereco", label: "Endereço do cliente" },
  { key: "contrato_nome", label: "Nome do contrato" },
  { key: "contrato_descricao", label: "Descrição do contrato" },
  { key: "contrato_valor", label: "Valor do contrato" },
  { key: "contrato_periodicidade", label: "Periodicidade" },
  { key: "contrato_inicio", label: "Início da vigência" },
  { key: "contrato_fim", label: "Fim da vigência" },
  { key: "contrato_dia_vencimento", label: "Dia de vencimento" },
  { key: "contrato_condicoes_pagamento", label: "Condições de pagamento" },
  { key: "contrato_servicos", label: "Serviços contratados" },
  { key: "data_hoje", label: "Data de hoje" },
];

export const DEFAULT_CONTRACT_TEMPLATE = `CONTRATO DE PRESTAÇÃO DE SERVIÇOS

CONTRATADA: {{empresa_nome}}, inscrita no CNPJ {{empresa_cnpj}}, com sede em {{empresa_endereco}}, e-mail {{empresa_email}}, telefone {{empresa_telefone}}.

CONTRATANTE: {{cliente_nome}}, documento {{cliente_documento}}, e-mail {{cliente_email}}, endereço {{cliente_endereco}}.

CLÁUSULA 1ª — OBJETO
O presente contrato tem por objeto a prestação dos serviços de {{contrato_nome}}: {{contrato_descricao}}.
Serviços contratados: {{contrato_servicos}}.

CLÁUSULA 2ª — VALOR E FORMA DE PAGAMENTO
O valor total é de {{contrato_valor}}, com cobrança {{contrato_periodicidade}}, vencimento no dia {{contrato_dia_vencimento}} de cada período.
Condições de pagamento: {{contrato_condicoes_pagamento}}.

CLÁUSULA 3ª — VIGÊNCIA
O presente contrato vigora de {{contrato_inicio}} até {{contrato_fim}}, podendo ser renovado conforme acordo entre as partes.

CLÁUSULA 4ª — RESCISÃO
Qualquer das partes poderá rescindir o presente contrato mediante comunicação prévia, respeitadas as obrigações já assumidas.

CLÁUSULA 5ª — FORO
Fica eleito o foro da comarca da sede da CONTRATADA para dirimir eventuais dúvidas.

{{data_hoje}}`;

export function renderContractTemplate(template: string, vars: ContractTemplateVars): string {
  return String(template ?? "").replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, key: string) => {
    const value = (vars as unknown as Record<string, string>)[key];
    return value !== undefined ? value : match;
  });
}

export function extractTemplateVariables(template: string): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([a-z_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(template ?? ""))) !== null) {
    if (m[1]) found.add(m[1]);
  }
  return Array.from(found);
}

export function validateContractTemplate(template: string): string | null {
  const text = String(template ?? "").trim();
  if (text.length < 30) return "O modelo precisa ter pelo menos 30 caracteres.";
  if (text.length > 20000) return "O modelo excede o limite de 20.000 caracteres.";
  const known = new Set(TEMPLATE_VARIABLES.map((v) => String(v.key)));
  const unknown = extractTemplateVariables(text).filter((k) => !known.has(k));
  if (unknown.length > 0) return `Variáveis desconhecidas no modelo: ${unknown.join(", ")}.`;
  return null;
}

export const PERIODICITY_LABEL: Record<string, string> = {
  monthly: "mensal",
  bimonthly: "bimestral",
  quarterly: "trimestral",
  semiannual: "semestral",
  annual: "anual",
};

export const SIGNATURE_STATUS_LABEL: Record<string, string> = {
  not_configured: "Provedor não configurado",
  not_requested: "Não solicitada",
  requested: "Enviada para assinatura",
  viewed: "Visualizada",
  signed: "Assinada",
  refused: "Recusada",
  cancelled: "Cancelada",
  error: "Falha na integração",
};

export const SIGNATURE_PROVIDERS = [
  { key: "manual_evidence", label: "Registro manual de evidências (sem provedor)" },
  { key: "clicksign", label: "Clicksign (requer contrato e chave de API)" },
  { key: "zapsign", label: "ZapSign (requer contrato e chave de API)" },
  { key: "autentique", label: "Autentique (requer contrato e chave de API)" },
  { key: "docusign", label: "DocuSign (requer contrato e chave de API)" },
] as const;

export function formatCentsBRL(cents: number): string {
  const value = (Number(cents) || 0) / 100;
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatIsoBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = String(iso).slice(0, 10);
  const [y, m, day] = d.split("-");
  if (!y || !m || !day) return "—";
  return `${day}/${m}/${y}`;
}
