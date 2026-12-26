import React from "react";

export const PageHeader: React.FC<{
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}> = ({ eyebrow, title, description, actions }) => (
  <header className="cf-card p-5 flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0">
      <p className="cf-eyebrow">{eyebrow}</p>
      <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">{title}</h1>
      {description ? (
        <p className="text-sm mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
          {description}
        </p>
      ) : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export const StatCard: React.FC<{
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "good" | "bad" | "warn" | "info";
}> = ({ label, value, hint, tone = "default" }) => {
  const color =
    tone === "good"
      ? "var(--good)"
      : tone === "bad"
        ? "var(--bad)"
        : tone === "warn"
          ? "var(--warn)"
          : tone === "info"
            ? "var(--info)"
            : "var(--ink)";
  return (
    <div className="cf-card p-4 space-y-1">
      <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
        {label}
      </p>
      <p className="font-display text-xl font-bold font-mono-num" style={{ color }}>
        {value}
      </p>
      {hint ? (
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
};

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}> = ({ icon, title, hint, action }) => (
  <div className="cf-card p-8 text-center space-y-2">
    {icon ? <div className="flex justify-center" style={{ color: "var(--ink-3)" }}>{icon}</div> : null}
    <p className="text-sm font-semibold">{title}</p>
    {hint ? (
      <p className="text-xs max-w-md mx-auto" style={{ color: "var(--ink-3)" }}>
        {hint}
      </p>
    ) : null}
    {action ? <div className="flex flex-wrap justify-center gap-2 pt-2">{action}</div> : null}
  </div>
);

export const Tabs: React.FC<{
  tabs: Array<{ key: string; label: string }>;
  active: string;
  onChange: (key: string) => void;
}> = ({ tabs, active, onChange }) => (
  <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl" style={{ backgroundColor: "var(--card-2)" }}>
    {tabs.map((t) => (
      <button
        key={t.key}
        type="button"
        onClick={() => onChange(t.key)}
        className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
        style={{
          backgroundColor: active === t.key ? "var(--accent)" : "transparent",
          color: active === t.key ? "#fff" : "var(--ink-2)",
        }}
      >
        {t.label}
      </button>
    ))}
  </div>
);
