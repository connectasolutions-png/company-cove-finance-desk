import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  MinusCircle,
  XCircle,
} from "lucide-react";

export type HealthStatusKey =
  | "operational"
  | "attention"
  | "failure"
  | "not_configured"
  | "unverified";

const META: Record<
  HealthStatusKey,
  { label: string; color: string; bg: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  operational: {
    label: "Operacional",
    color: "var(--good)",
    bg: "color-mix(in srgb, var(--good) 14%, transparent)",
    Icon: CheckCircle2,
  },
  attention: {
    label: "Atenção",
    color: "var(--warn)",
    bg: "color-mix(in srgb, var(--warn) 16%, transparent)",
    Icon: AlertTriangle,
  },
  failure: {
    label: "Falha",
    color: "var(--bad)",
    bg: "color-mix(in srgb, var(--bad) 14%, transparent)",
    Icon: XCircle,
  },
  not_configured: {
    label: "Não configurado",
    color: "var(--ink-3)",
    bg: "color-mix(in srgb, var(--ink-3) 12%, transparent)",
    Icon: MinusCircle,
  },
  unverified: {
    label: "Não verificado",
    color: "var(--ink-2)",
    bg: "color-mix(in srgb, var(--ink-2) 12%, transparent)",
    Icon: HelpCircle,
  },
};

export function healthStatusMeta(status: string) {
  const key = status as HealthStatusKey;
  return META[key] ?? META.unverified;
}

export function HealthStatusBadge({
  status,
  compact = false,
}: {
  status: string;
  compact?: boolean;
}) {
  const meta = healthStatusMeta(status);
  const Icon = meta.Icon;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
      style={{ color: meta.color, backgroundColor: meta.bg }}
      title={meta.label}
    >
      <Icon className="h-3.5 w-3.5" />
      {compact ? null : meta.label}
    </span>
  );
}

export function fmtHealthDateTime(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function fmtHealthRelative(value: unknown): string {
  if (!value) return "—";
  const t = Date.parse(String(value));
  if (!Number.isFinite(t)) return "—";
  const diffMin = Math.round((Date.now() - t) / 60000);
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `há ${h}h`;
  return `há ${Math.floor(h / 24)} dia(s)`;
}
