import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface PaginationProps {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  loading?: boolean;
  pageSizeOptions?: number[];
  onPageChange: (nextPage: number) => void;
  onLimitChange?: (nextLimit: number) => void;
}

function buildPageRange(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p++) {
    pages.push(p);
  }
  if (right < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  limit,
  total,
  totalPages,
  loading = false,
  pageSizeOptions = [10, 20, 50],
  onPageChange,
  onLimitChange,
}) => {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);
  const start = total === 0 ? 0 : (safePage - 1) * limit + 1;
  const end = Math.min(total, safePage * limit);
  const pages = buildPageRange(safePage, safeTotalPages);

  return (
    <div
      className="px-4 sm:px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 text-xs"
      style={{
        borderColor: "var(--line)",
        backgroundColor: "var(--card-2)",
        color: "var(--ink-3)",
      }}
    >
      {/* Contagem + Seletor de limite por página */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono-num">
          {total === 0 ? (
            "0 registros"
          ) : (
            <>
              Mostrando{" "}
              <strong style={{ color: "var(--ink)" }}>
                {start}–{end}
              </strong>{" "}
              de <strong style={{ color: "var(--ink)" }}>{total}</strong>
            </>
          )}
        </span>

        {onLimitChange && (
          <label className="inline-flex items-center gap-1.5">
            <span>Por página:</span>
            <select
              value={limit}
              disabled={loading}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              aria-label="Itens por página"
              className="cf-input px-2 py-1 text-xs font-mono-num font-semibold cursor-pointer"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Navegação entre páginas */}
      <div className="flex items-center gap-1.5">
        <span className="hidden sm:inline mr-2 font-mono-num">
          Página <strong style={{ color: "var(--ink)" }}>{safePage}</strong> de {safeTotalPages}
        </span>

        <button
          type="button"
          disabled={loading || safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Página anterior"
          className="cf-btn-secondary h-8 px-2.5 inline-flex items-center gap-1 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Anterior</span>
        </button>

        <div className="flex items-center gap-1">
          {pages.map((p, idx) =>
            p === "ellipsis" ? (
              <span key={`e-${idx}`} className="px-1.5 select-none">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => onPageChange(p)}
                aria-current={p === safePage ? "page" : undefined}
                className="min-w-8 h-8 px-2 rounded-full font-mono-num text-xs font-semibold transition-colors disabled:opacity-50"
                style={{
                  backgroundColor: p === safePage ? "var(--accent)" : "var(--card)",
                  color: p === safePage ? "#ffffff" : "var(--ink-2)",
                  boxShadow: p === safePage ? "none" : "inset 0 0 0 1px var(--line-2)",
                }}
              >
                {p}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          disabled={loading || safePage >= safeTotalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Próxima página"
          className="cf-btn-secondary h-8 px-2.5 inline-flex items-center gap-1 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span className="hidden sm:inline">Próxima</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
