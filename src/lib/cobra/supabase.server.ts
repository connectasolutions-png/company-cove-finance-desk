import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface AuthContext {
  userId: string;
  email: string;
  workspaceId: string;
  role: "owner" | "admin" | "operator";
  displayName: string;
}

export function getSupabaseUrl(): string {
  const url = process.env["SUPABASE_URL"] ?? "";
  if (!url) throw new Error("Missing SUPABASE_URL");
  return url.replace(/\/+$/, "");
}

export async function createAdminClient(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as SupabaseClient;
}
export function createUserClient(req: Request): SupabaseClient {
  return createClient(getSupabaseUrl(), process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    global: { headers: { Authorization: req.headers.get("authorization") ?? "" } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireAuthenticatedUser(req: Request): Promise<{
  userId: string;
  email: string;
  admin: SupabaseClient;
}> {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    throw new ResponseError("Sessão não informada. Faça login para continuar.", 401);
  }
  let admin: SupabaseClient;
  try {
    admin = await createAdminClient();
  } catch (err) {
    console.error("[auth] cliente administrativo indisponível:", err);
    throw new ResponseError(
      "Serviço temporariamente indisponível. Tente novamente em instantes.",
      503,
    );
  }
  let user: { id: string; email?: string | null; email_confirmed_at?: string | null } | null = null;
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) {
      throw new ResponseError("Sessão expirada ou inválida. Entre novamente.", 401);
    }
    user = data.user;
  } catch (err) {
    if (err instanceof ResponseError) throw err;
    // Falha de rede/serviço de autenticação: devolve 503 legível em vez de erro interno genérico.
    console.error("[auth] falha ao validar sessão:", err);
    throw new ResponseError(
      "Não foi possível validar sua sessão agora. Tente novamente em instantes.",
      503,
    );
  }
  if (!user.email_confirmed_at) {
    throw new ResponseError("Sessão expirada ou inválida. Entre novamente.", 401);
  }
  return {
    userId: user.id,
    email: user.email ?? "",
    admin,
  };
}

export async function requireAuthContext(req: Request): Promise<{
  auth: AuthContext;
  admin: SupabaseClient;
}> {
  const { userId, email, admin } = await requireAuthenticatedUser(req);

  let membership: Record<string, unknown> | null = null;
  let error: unknown = null;
  try {
    const res = await admin
      .from("cf_workspace_members")
      .select("workspace_id, role, display_name, status, job_role")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    membership = (res.data as Record<string, unknown> | null) ?? null;
    error = res.error;
  } catch (err) {
    console.error("[auth] falha ao consultar vínculo do usuário:", err);
    throw new ResponseError(
      "Não foi possível carregar seu acesso agora. Tente novamente em instantes.",
      503,
    );
  }

  // Etapa 32 — vínculo inativo/desativado não opera pela API (o cliente admin ignora RLS).
  if (membership && ["inactive", "disabled"].includes(String((membership as Record<string, unknown>)["status"] ?? "active"))) {
    throw new ResponseError(
      "Seu acesso a esta empresa está desativado. Fale com o administrador do workspace.",
      403,
    );
  }

  if (error || !membership) {
    // Duplo contexto: administrador global sem empresa própria recebe uma automaticamente
    let isAdmin: unknown = null;
    try {
      const res = await admin.rpc("has_role", { _user_id: userId, _role: "global_admin" });
      isAdmin = res.data;
    } catch (err) {
      console.error("[auth] falha ao verificar papel global_admin:", err);
      isAdmin = null;
    }
    if (isAdmin === true) {
      const { data: ensured } = await admin.rpc("cf_ensure_admin_workspace");
      const ws = (ensured as { workspace?: { id?: string } } | null)?.workspace;
      if (ws?.id) {
        return {
          admin,
          auth: {
            userId,
            email,
            workspaceId: String(ws.id),
            role: "owner",
            displayName: email.split("@")[0] || "Administrador",
          },
        };
      }
    }
    throw new ResponseError("Workspace não encontrado para esta conta.", 403);
  }

  // Fase 16 — empresa suspensa administrativamente não opera (exceto administrador global).
  const workspaceId = String(membership["workspace_id"] ?? "");
  let wsStatus: Record<string, unknown> | null = null;
  try {
    const res = await admin
      .from("cf_workspaces")
      .select("admin_status")
      .eq("id", workspaceId)
      .maybeSingle();
    wsStatus = (res.data as Record<string, unknown> | null) ?? null;
  } catch (err) {
    console.error("[auth] falha ao consultar status da empresa:", err);
    wsStatus = null;
  }
  if (wsStatus && String(wsStatus["admin_status"] ?? "active") === "suspended") {
    let isGlobalAdmin: unknown = null;
    try {
      const res = await admin.rpc("has_role", { _user_id: userId, _role: "global_admin" });
      isGlobalAdmin = res.data;
    } catch (err) {
      console.error("[auth] falha ao verificar papel global_admin:", err);
      isGlobalAdmin = null;
    }
    if (isGlobalAdmin !== true) {
      throw new ResponseError(
        "Esta empresa está suspensa administrativamente. Entre em contato com o suporte do Connect Finance.",
        403,
      );
    }
  }

  // Etapa 46 — perfil funcional restrito (financeiro, cobrança, atendimento, leitura) nunca
  // herda privilégio administrativo do papel legado: ações de administrador exigem
  // job_role proprietário/administrador (ou papel legado owner/admin sem job_role definido).
  const jobRole = String(membership["job_role"] ?? "").trim();
  const legacyRole = (membership["role"] as "owner" | "admin" | "operator") ?? "operator";
  const restrictedJobRole =
    jobRole.length > 0 && !["proprietario", "administrador"].includes(jobRole);

  return {
    admin,
    auth: {
      userId,
      email,
      workspaceId,
      role: restrictedJobRole ? "operator" : legacyRole,
      displayName: String(membership["display_name"] ?? "") || email.split("@")[0] || "Usuário",
    },
  };
}

export function assertAdminRole(auth: AuthContext): void {
  if (auth.role !== "owner" && auth.role !== "admin") {
    throw new ResponseError("Apenas administradores do workspace podem executar esta ação.", 403);
  }
}

export class ResponseError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const DEFAULT_WORKFLOW_NODES = [
  {
    id: "trigger-webhook",
    type: "trigger",
    title: "Webhook Evolution API",
    subtitle: "Recebe mensagens no evento messages.upsert e sanitiza telefone BR (+55)",
    enabled: true,
    config: { event: "messages.upsert", ignoreGroups: true },
  },
  {
    id: "catalog-sync",
    type: "context",
    title: "Contexto Cobranças, Serviços & Base",
    subtitle: "Carrega em tempo real cobranças pendentes, PIX ativos e FAQ do workspace",
    enabled: true,
    config: { includePendingCharges: true, includeKnowledgeBase: true, includeAgenda: true },
  },
  {
    id: "ai-agent",
    type: "ai",
    title: "Agente IA OpenAI",
    subtitle: "Envia 2ª via PIX, responde dúvidas financeiras e qualifica novos leads",
    enabled: true,
    config: { sendPixCopyOnRequest: true, qualifyLeads: true },
  },
  {
    id: "order-create",
    type: "action",
    title: "Registrar Lead / Retorno no CRM",
    subtitle: "Salva novos leads qualificados no funil comercial e cria lembretes na Agenda",
    enabled: true,
    config: { initialStage: "novo", source: "whatsapp_ia" },
  },
  {
    id: "evolution-reply",
    type: "reply",
    title: "Disparo Evolution API",
    subtitle: "Envia resposta e chave PIX no WhatsApp gravando log completo em cf_messages",
    enabled: true,
    config: { sanitizePhone: true, retryOnFail: true },
  },
];

export const DEFAULT_WORKFLOW_EDGES = [
  { from: "trigger-webhook", to: "catalog-sync" },
  { from: "catalog-sync", to: "ai-agent" },
  { from: "ai-agent", to: "order-create" },
  { from: "order-create", to: "evolution-reply" },
];
