import { supabaseAuthClient, supabasePublishableKey } from "./supabaseClient";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const headers: Record<string, string> = { apikey: supabasePublishableKey };
  if (data.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  return headers;
}

async function request<T>(
  resource: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    query?: Record<string, string | undefined>;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = new URL("/api/cf-collection", window.location.origin);
  url.searchParams.set("resource", "advanced");
  url.searchParams.set("sub", resource);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  const headers = await authHeaders();
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  // Etapa 40 — limite de tempo para requisições de notificações/atividades.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  let resp: Response;
  try {
    resp = await fetch(url.toString(), {
      method: options.method ?? "GET",
      headers,
      signal: controller.signal,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("O servidor demorou para responder. Tente novamente.");
    }
    throw new Error("Não foi possível conectar ao servidor. Verifique sua conexão.");
  } finally {
    window.clearTimeout(timer);
  }
  const payload = (await resp.json().catch(() => ({}))) as { data?: T; error?: string | null };
  if (!resp.ok || payload.error) {
    throw new Error(payload.error ?? `Erro na requisição (${resp.status}).`);
  }
  return payload.data as T;
}

// ── Tipos ────────────────────────────────────────────────────────────────────
export type NotificationCategory =
  | "payments"
  | "overdue"
  | "integration"
  | "automation"
  | "portal"
  | "clients"
  | "subscription"
  | "admin";

export interface WorkspaceNotification {
  key: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link: string;
  created_at: string;
  severity: "info" | "good" | "warn" | "bad";
  entity_type: string;
  entity_id: string;
  read: boolean;
}

export interface NotificationsPayload {
  items: WorkspaceNotification[];
  unread: number;
  counts: Record<string, number>;
  generated_at: string;
}

export interface ActivityRow {
  id: string;
  actor_name: string;
  actor_email: string;
  action: string;
  action_label: string;
  entity_type: string;
  entity_id: string;
  entity_label: string;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface OnboardingChecklistItem {
  key: string;
  label: string;
  done: boolean;
  hint: string;
  link: string;
}

export interface OnboardingState {
  current_step: number;
  completed_steps: string[];
  data: Record<string, Record<string, unknown>>;
  dismissed: boolean;
  completed_at: string | null;
  checklist: OnboardingChecklistItem[];
  progress_pct: number;
  steps: Array<{ step: number; key: string; label: string; available: boolean }>;
}

export const NOTIFICATION_CATEGORY_LABEL: Record<NotificationCategory, string> = {
  payments: "Pagamentos",
  overdue: "Cobranças vencidas",
  integration: "Integrações",
  automation: "Automação",
  portal: "Portal do cliente",
  clients: "Novos clientes",
  subscription: "Assinatura",
  admin: "Alertas administrativos",
};

export const NOTIFICATION_CATEGORY_ORDER: NotificationCategory[] = [
  "overdue",
  "payments",
  "portal",
  "integration",
  "automation",
  "clients",
  "subscription",
  "admin",
];

export const engagementApi = {
  notifications: {
    list: () => request<NotificationsPayload>("notifications"),
    markRead: (keys: string[]) =>
      request<{ marked: number }>("notifications", {
        method: "POST",
        query: { action: "mark-read" },
        body: { keys },
      }),
    markAllRead: () =>
      request<{ marked: number }>("notifications", {
        method: "POST",
        query: { action: "mark-all-read" },
        body: {},
      }),
  },
  activity: {
    list: (params: { limit?: number; entity_type?: string; action?: string; search?: string } = {}) =>
      request<{ items: ActivityRow[] }>("activity", {
        query: {
          limit: params.limit ? String(params.limit) : undefined,
          entity_type: params.entity_type,
          action: params.action,
          search: params.search,
        },
      }),
  },
  onboarding: {
    get: () => request<OnboardingState>("onboarding"),
    save: (payload: {
      current_step?: number;
      step_key?: string;
      completed_steps?: string[];
      data?: Record<string, unknown>;
      dismissed?: boolean;
    }) =>
      request<OnboardingState>("onboarding", {
        method: "POST",
        body: payload,
      }),
    dismiss: () =>
      request<OnboardingState>("onboarding", {
        method: "POST",
        query: { action: "dismiss" },
        body: {},
      }),
  },
  // Etapa 69 — Web Push do PWA (assinaturas por dispositivo do usuário).
  push: {
    status: () =>
      request<{ configured: boolean; public_key: string; active_subscriptions: number }>("push"),
    subscribe: (payload: {
      endpoint: string;
      p256dh: string;
      auth: string;
      user_agent?: string;
    }) =>
      request<{ saved: boolean }>("push", {
        method: "POST",
        query: { action: "subscribe" },
        body: payload,
      }),
    unsubscribe: (endpoint: string) =>
      request<{ removed: boolean }>("push", {
        method: "POST",
        query: { action: "unsubscribe" },
        body: { endpoint },
      }),
    test: () =>
      request<{ sent: number; total: number }>("push", {
        method: "POST",
        query: { action: "test" },
        body: {},
      }),
  },
};
