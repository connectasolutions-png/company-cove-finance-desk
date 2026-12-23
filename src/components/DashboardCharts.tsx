import React from "react";

export interface SeriesPoint {
  label: string;
  value: number;
  secondary?: number;
}

const PALETTE = ["var(--accent)", "var(--good)", "var(--warn)", "var(--bad)", "var(--ink-3)"];

export const MiniBarChart: React.FC<{
  data: SeriesPoint[];
  height?: number;
  format?: (v: number) => string;
  color?: string;
}> = ({ data, height = 150, format, color = "var(--accent)" }) => {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="w-full">
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((d, i) => {
          const h = Math.max(2, Math.round((d.value / max) * (height - 22)));
          return (
            <div key={`${d.label}-${i}`} className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0">
              <span
                className="text-[9px] font-mono-num truncate max-w-full"
                style={{ color: "var(--ink-3)" }}
                title={format ? format(d.value) : String(d.value)}
              >
                {d.value > 0 && format ? format(d.value) : ""}
              </span>
              <div
                className="w-full rounded-t-md transition-all"
                style={{
                  height: h,
                  background: `linear-gradient(180deg, ${color}, color-mix(in srgb, ${color} 55%, transparent))`,
                  opacity: d.value === 0 ? 0.25 : 1,
                }}
              />
              <span className="text-[9px] truncate max-w-full" style={{ color: "var(--ink-3)" }}>
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const MiniLineChart: React.FC<{
  data: SeriesPoint[];
  height?: number;
  format?: (v: number) => string;
  showSecondary?: boolean;
}> = ({ data, height = 160, format, showSecondary = true }) => {
  const w = 520;
  const h = height;
  const pad = 8;
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.secondary ?? 0)));
  const stepX = data.length > 1 ? (w - pad * 2) / (data.length - 1) : 0;
  const toY = (v: number) => h - pad - (v / max) * (h - pad * 2);
  const path = (key: "value" | "secondary") =>
    data
      .map((d, i) => {
        const x = pad + i * stepX;
        const y = toY(key === "value" ? d.value : d.secondary ?? 0);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  const areaPath = `${path("value")} L${(pad + (data.length - 1) * stepX).toFixed(1)},${h - pad} L${pad},${h - pad} Z`;

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height }} preserveAspectRatio="none">
        <defs>
          <linearGradient id="cfAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {data.length > 0 && <path d={areaPath} fill="url(#cfAreaGrad)" />}
        {showSecondary && data.length > 0 && (
          <path
            d={path("secondary")}
            fill="none"
            stroke="var(--warn)"
            strokeWidth="2"
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {data.length > 0 && (
          <path
            d={path("value")}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <div className="flex justify-between mt-1">
        {data.map((d, i) => (
          <span
            key={`${d.label}-${i}`}
            className="text-[9px] flex-1 text-center truncate"
            style={{ color: "var(--ink-3)" }}
            title={format ? format(d.value) : String(d.value)}
          >
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
};

export const DonutChart: React.FC<{
  data: Array<{ label: string; value: number }>;
  size?: number;
  centerLabel?: string;
  centerValue?: string;
}> = ({ data, size = 150, centerLabel, centerValue }) => {
  const total = data.reduce((acc, d) => acc + d.value, 0);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex items-center gap-4 flex-wrap">
      <svg width={size} height={size} viewBox="0 0 140 140" className="shrink-0">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--line)" strokeWidth="16" />
        {total > 0 &&
          data.map((d, i) => {
            const frac = d.value / total;
            const dash = frac * circumference;
            const el = (
              <circle
                key={d.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={PALETTE[i % PALETTE.length]}
                strokeWidth="16"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 70 70)"
                strokeLinecap="butt"
              />
            );
            offset += dash;
            return el;
          })}
        {centerValue && (
          <text
            x="70"
            y={centerLabel ? "66" : "75"}
            textAnchor="middle"
            fontSize="16"
            fontWeight="700"
            fill="var(--ink)"
          >
            {centerValue}
          </text>
        )}
        {centerLabel && (
          <text x="70" y="82" textAnchor="middle" fontSize="9" fill="var(--ink-3)">
            {centerLabel}
          </text>
        )}
      </svg>
      <div className="space-y-1.5 min-w-0">
        {data.map((d, i) => (
          <div key={d.label} className="flex items-center gap-2 text-xs">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: PALETTE[i % PALETTE.length] }}
            />
            <span style={{ color: "var(--ink-2)" }}>{d.label}</span>
            <span className="font-mono-num font-semibold ml-auto" style={{ color: "var(--ink)" }}>
              {d.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ProgressBar: React.FC<{ value: number; max: number; color?: string }> = ({
  value,
  max,
  color = "var(--accent)",
}) => {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--line)" }}>
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${pct}%`, backgroundColor: color }}
      />
    </div>
  );
};
