import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { isReducedMotion, MOTION_DURATION, MOTION_EASE, q } from "../utils/motionConfig";
import { formatCurrencyBRL } from "../utils/validators";

// ============================================================================
// 1. Tabular Animated Counter (Zero Layout Shift — .cf-count 1/1 grid)
// ============================================================================
interface AnimatedCounterProps {
  value: number;
  format?: (val: number) => string;
  className?: string;
  style?: React.CSSProperties;
}

export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  format = (v) => String(Math.round(v)),
  className = "",
  style,
}) => {
  const liveRef = useRef<HTMLSpanElement | null>(null);
  const prevValRef = useRef<number>(0);

  useEffect(() => {
    const el = liveRef.current;
    if (!el) return;
    if (isReducedMotion()) {
      el.textContent = format(value);
      prevValRef.current = value;
      return;
    }

    const proxy = { v: prevValRef.current };
    const tween = gsap.to(proxy, {
      v: value,
      duration: q(MOTION_DURATION.counter),
      ease: "power2.out",
      onUpdate: () => {
        el.textContent = format(proxy.v);
      },
      onComplete: () => {
        el.textContent = format(value);
        prevValRef.current = value;
      },
    });
    return () => {
      tween.kill();
    };
  }, [value, format]);

  const finalLabel = format(value);
  return (
    <span className={`inline-grid items-baseline tabular-nums ${className}`} style={style}>
      <span
        className="invisible pointer-events-none select-none"
        style={{ gridArea: "1 / 1" }}
        aria-hidden="true"
      >
        {finalLabel}
      </span>
      <span ref={liveRef} style={{ gridArea: "1 / 1" }}>
        {finalLabel}
      </span>
    </span>
  );
};

// ============================================================================
// 2. Editorial SVG Sparkline (Stroke Draw Reveal)
// ============================================================================
interface SparklineProps {
  points: number[];
  color: string;
  width?: number;
  height?: number;
}

export const Sparkline: React.FC<SparklineProps> = ({
  points,
  color,
  width = 88,
  height = 28,
}) => {
  const pathRef = useRef<SVGPathElement | null>(null);
  const safePts = points.length >= 2 ? points : [0, 0];

  const d = (() => {
    const min = Math.min(...safePts);
    const max = Math.max(...safePts, min + 1);
    const coords = safePts.map((pt, i) => ({
      x: (i / Math.max(1, safePts.length - 1)) * (width - 6) + 3,
      y: height - 4 - ((pt - min) / (max - min)) * (height - 8),
    }));
    return buildSmoothPath(coords);
  })();

  useLayoutEffect(() => {
    const path = pathRef.current;
    if (!path || isReducedMotion()) return;
    const len = path.getTotalLength?.() || 120;
    gsap.set(path, { strokeDasharray: len, strokeDashoffset: len });
    const tween = gsap.to(path, {
      strokeDashoffset: 0,
      duration: q(0.95),
      delay: 0.12,
      ease: MOTION_EASE.uiOut,
    });
    return () => {
      tween.kill();
    };
  }, [d]);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      aria-hidden="true"
    >
      <path
        ref={pathRef}
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

// ============================================================================
// 3. Cardinal / Catmull-Rom Cubic-Bezier SVG Path Math (tension 1/6)
// ============================================================================
function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

// ============================================================================
// 4. Editorial Smooth Area Chart (Entradas vs Saídas + Hover Crosshair)
// ============================================================================
export interface CashflowPoint {
  monthKey: string;
  label: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

interface EditorialAreaChartProps {
  data: CashflowPoint[];
}

export const EditorialAreaChart: React.FC<EditorialAreaChartProps> = ({ data }) => {
  const uid = useId().replace(/:/g, "");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const incLineRef = useRef<SVGPathElement | null>(null);
  const expLineRef = useRef<SVGPathElement | null>(null);
  const areaRef = useRef<SVGPathElement | null>(null);

  const W = 680;
  const H = 224;
  const padL = 16;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const safeData = data.length >= 2 ? data : [...data, ...data];
  const maxVal = Math.max(
    10000,
    ...safeData.map((d) => Math.max(d.incomeCents, d.expenseCents)),
  );

  const toCoords = (selector: (d: CashflowPoint) => number) =>
    safeData.map((d, i) => ({
      x: padL + (i / Math.max(1, safeData.length - 1)) * plotW,
      y: padT + plotH - (selector(d) / maxVal) * plotH,
    }));

  const incPts = toCoords((d) => d.incomeCents);
  const expPts = toCoords((d) => d.expenseCents);
  const incPath = buildSmoothPath(incPts);
  const expPath = buildSmoothPath(expPts);
  const baselineY = padT + plotH;
  const incAreaPath = incPts.length
    ? `${incPath} L ${incPts[incPts.length - 1].x.toFixed(1)} ${baselineY} L ${incPts[0].x.toFixed(1)} ${baselineY} Z`
    : "";

  useLayoutEffect(() => {
    if (isReducedMotion()) return;
    const tl = gsap.timeline();
    for (const ref of [incLineRef, expLineRef]) {
      const el = ref.current;
      if (!el) continue;
      const len = el.getTotalLength?.() || 900;
      gsap.set(el, { strokeDasharray: len, strokeDashoffset: len });
      tl.to(
        el,
        { strokeDashoffset: 0, duration: q(0.95), ease: MOTION_EASE.archOut },
        0,
      );
    }
    if (areaRef.current) {
      tl.fromTo(
        areaRef.current,
        { opacity: 0 },
        { opacity: 1, duration: q(0.7), ease: MOTION_EASE.uiOut },
        0.18,
      );
    }
    return () => {
      tl.kill();
    };
  }, [incPath, expPath]);

  const activeIdx = hoveredIdx !== null ? hoveredIdx : safeData.length - 1;
  const activePoint = safeData[activeIdx];
  const activeInc = incPts[activeIdx];
  const activeExp = expPts[activeIdx];

  return (
    <div className="relative w-full select-none">
      {/* Live Readout Strip */}
      {activePoint && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl mb-3 text-xs"
          style={{ backgroundColor: "var(--card-2)", boxShadow: "inset 0 0 0 1px var(--line)" }}
        >
          <span className="font-semibold" style={{ color: "var(--ink)" }}>
            {activePoint.label}
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono-num">
            <span style={{ color: "var(--good)" }}>
              Entradas: <strong>{formatCurrencyBRL(activePoint.incomeCents)}</strong>
            </span>
            <span style={{ color: "var(--accent)" }}>
              Saídas: <strong>{formatCurrencyBRL(activePoint.expenseCents)}</strong>
            </span>
            <span style={{ color: "var(--ink-2)" }}>
              Saldo: <strong>{formatCurrencyBRL(activePoint.netCents)}</strong>
            </span>
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[210px] sm:h-[228px] overflow-visible"
        role="img"
        aria-label="Gráfico de fluxo de caixa mensal"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id={`cf-inc-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--good)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--good)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal hairline grid */}
        {[0, 0.33, 0.66, 1].map((step) => {
          const y = padT + plotH * step;
          return (
            <line
              key={step}
              x1={padL}
              x2={W - padR}
              y1={y}
              y2={y}
              stroke="var(--line)"
              strokeDasharray={step === 1 ? undefined : "3 4"}
              strokeWidth={1}
            />
          );
        })}

        {/* Area Fill (Entradas) */}
        <path ref={areaRef} d={incAreaPath} fill={`url(#cf-inc-grad-${uid})`} />

        {/* Dashed Secondary Line (Saídas) */}
        <path
          ref={expLineRef}
          d={expPath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.25}
          strokeDasharray="6 5"
          strokeLinecap="round"
        />

        {/* Primary Smooth Curve (Entradas) */}
        <path
          ref={incLineRef}
          d={incPath}
          fill="none"
          stroke="var(--good)"
          strokeWidth={2.8}
          strokeLinecap="round"
        />

        {/* Active vertical crosshair + focus dots */}
        {activeInc && activeExp && (
          <g>
            <line
              x1={activeInc.x}
              x2={activeInc.x}
              y1={padT}
              y2={baselineY}
              stroke="var(--line-2)"
              strokeWidth={1}
              strokeDasharray="2 3"
            />
            <circle
              cx={activeExp.x}
              cy={activeExp.y}
              r={4.5}
              fill="var(--card)"
              stroke="var(--accent)"
              strokeWidth={2.5}
            />
            <circle
              cx={activeInc.x}
              cy={activeInc.y}
              r={5.5}
              fill="var(--card)"
              stroke="var(--good)"
              strokeWidth={2.8}
            />
          </g>
        )}

        {/* Interactive columns + X-axis labels */}
        {safeData.map((pt, i) => {
          const x = incPts[i].x;
          const colW = plotW / Math.max(1, safeData.length);
          const isActive = i === activeIdx;
          return (
            <g key={pt.monthKey}>
              <rect
                x={x - colW / 2}
                y={padT}
                width={colW}
                height={plotH + padB}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onClick={() => setHoveredIdx(i)}
              />
              <text
                x={x}
                y={H - 8}
                textAnchor="middle"
                fontSize={11}
                fontWeight={isActive ? 700 : 500}
                fill={isActive ? "var(--ink)" : "var(--ink-3)"}
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
