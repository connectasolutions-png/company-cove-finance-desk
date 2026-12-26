import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CircleDollarSign,
  Clock,
  Plug,
  UserPlus,
  Users,
  Wallet,
  Workflow,
  X,
} from "lucide-react";
import { useNavigate } from "@/lib/router-compat";
import { PushNotificationToggle } from "@/components/PushNotificationToggle";
import { showLocalNotification } from "@/hooks/usePushNotifications";
import {
  engagementApi,
  NOTIFICATION_CATEGORY_LABEL,
  NOTIFICATION_CATEGORY_ORDER,
  type NotificationCategory,
  type NotificationsPayload,
  type WorkspaceNotification,
} from "@/services/engagement";

const CATEGORY_ICON: Record<NotificationCategory, React.ComponentType<{ className?: string }>> = {
  payments: CircleDollarSign,
  overdue: Clock,
  integration: Plug,
  automation: Workflow,
  portal: Users,
  clients: UserPlus,
  subscription: Wallet,
  admin: AlertTriangle,
};

function severityColor(severity: WorkspaceNotification["severity"]): string {
  if (severity === "good") return "var(--good)";
  if (severity === "bad") return "var(--bad)";
  if (severity === "warn") return "var(--warn)";
  return "var(--info)";
}

function relativeTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const diff = Date.now() - t;
  const min = Math.round(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d`;
  return new Date(t).toLocaleDateString("pt-BR");
}

export const NotificationCenter: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NotificationsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<NotificationCategory | "all">("all");
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const knownKeysRef = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await engagementApi.notifications.list();
      // Dispara notificação local (PWA) quando surge uma notificação nova e não lida.
      const known = knownKeysRef.current;
      if (known) {
        const fresh = res.items.find((n) => !n.read && !known.has(n.key));
        if (fresh) {
          void showLocalNotification({
            title: fresh.title,
            body: fresh.body,
            url: fresh.link || "/",
            tag: fresh.key,
          });
        }
      }
      knownKeysRef.current = new Set(res.items.map((n) => n.key));
      setData(res);
    } catch {
      // silencioso: notificações não devem interromper a navegação
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    void load();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [open, load]);

  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;
  const filtered = useMemo(
    () => (filter === "all" ? items : items.filter((n) => n.category === filter)),
    [items, filter],
  );
  const categories = useMemo(
    () => NOTIFICATION_CATEGORY_ORDER.filter((c) => (data?.counts?.[c] ?? 0) > 0),
    [data],
  );

  const markRead = async (keys: string[]) => {
    if (!keys.length) return;
    setData((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((n) => (keys.includes(n.key) ? { ...n, read: true } : n)),
            unread: Math.max(0, prev.unread - keys.filter((k) => prev.items.some((n) => n.key === k && !n.read)).length),
          }
        : prev,
    );
    try {
      await engagementApi.notifications.markRead(keys);
    } catch {
      void load();
    }
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await engagementApi.notifications.markAllRead();
      await load();
    } catch {
      // mantém estado atual
    } finally {
      setBusy(false);
    }
  };

  const openItem = (n: WorkspaceNotification) => {
    if (!n.read) void markRead([n.key]);
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={unread > 0 ? `Notificações (${unread} não lidas)` : "Notificações"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
        style={{
          backgroundColor: "var(--card)",
          boxShadow: "inset 0 0 0 1px var(--line-2)",
          color: "var(--ink-2)",
        }}
      >
        <Bell className="w-4 h-4" />
        {unread > 0 ? (
          <span
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
            style={{ backgroundColor: "var(--bad)", color: "#ffffff" }}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Central de notificações"
          className="fixed md:absolute right-3 md:right-0 left-3 md:left-auto top-16 md:top-12 md:w-[400px] z-50 rounded-2xl border overflow-hidden flex flex-col max-h-[78vh] md:max-h-[560px]"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--line-2)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div
            className="flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
            style={{ borderColor: "var(--line)" }}
          >
            <div>
              <p className="font-display font-bold text-sm" style={{ color: "var(--ink)" }}>
                Central de notificações
              </p>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                {unread > 0 ? `${unread} não lida(s)` : "Tudo em dia"}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <PushNotificationToggle className="hidden sm:inline-flex" />
              <button
                type="button"
                onClick={() => void markAll()}
                disabled={busy || unread === 0}
                className="cf-btn-secondary px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1 disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Marcar todas
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar notificações"
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{ color: "var(--ink-2)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className="flex gap-1.5 px-3 py-2 overflow-x-auto border-b shrink-0"
            style={{ borderColor: "var(--line)" }}
          >
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`${filter === "all" ? "cf-btn-primary" : "cf-btn-secondary"} px-2.5 py-1 text-[11px] whitespace-nowrap`}
            >
              Todas ({items.length})
            </button>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFilter(c)}
                className={`${filter === c ? "cf-btn-primary" : "cf-btn-secondary"} px-2.5 py-1 text-[11px] whitespace-nowrap`}
              >
                {NOTIFICATION_CATEGORY_LABEL[c]} ({data?.counts?.[c] ?? 0})
              </button>
            ))}
          </div>

          <div className="overflow-y-auto flex-1">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-xs" style={{ color: "var(--ink-3)" }}>
                Carregando notificações...
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-6 text-center text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhuma notificação nesta categoria.
              </div>
            ) : (
              <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
                {filtered.map((n) => {
                  const Icon = CATEGORY_ICON[n.category] ?? Bell;
                  return (
                    <li key={n.key}>
                      <button
                        type="button"
                        onClick={() => openItem(n)}
                        className="w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                        style={{ backgroundColor: n.read ? "transparent" : "var(--accent-soft)" }}
                      >
                        <span
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            backgroundColor: "var(--card-2)",
                            color: severityColor(n.severity),
                          }}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span
                              className="text-xs font-semibold truncate"
                              style={{ color: "var(--ink)" }}
                            >
                              {n.title}
                            </span>
                            <span className="text-[10px] shrink-0" style={{ color: "var(--ink-3)" }}>
                              {relativeTime(n.created_at)}
                            </span>
                          </span>
                          <span
                            className="block text-[11px] mt-0.5 leading-snug"
                            style={{ color: "var(--ink-2)" }}
                          >
                            {n.body}
                          </span>
                          <span
                            className="inline-block mt-1 text-[10px] font-semibold uppercase tracking-wide"
                            style={{ color: "var(--ink-3)" }}
                          >
                            {NOTIFICATION_CATEGORY_LABEL[n.category]}
                            {!n.read ? " · não lida" : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
