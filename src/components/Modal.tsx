import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import { X } from "lucide-react";
import { isReducedMotion, MOTION_DURATION, MOTION_EASE, q } from "../utils/motionConfig";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: "md" | "lg" | "xl";
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  children,
}) => {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Etapa 42 — useEffect (em vez de useLayoutEffect) evita aviso de SSR no servidor.
  useEffect(() => {
    if (!open) return;
    if (isReducedMotion()) return;
    const ctx = gsap.context(() => {
      if (backdropRef.current) {
        gsap.fromTo(
          backdropRef.current,
          { opacity: 0 },
          { opacity: 1, duration: q(MOTION_DURATION.scrimIn), ease: MOTION_EASE.uiOut },
        );
      }
      if (panelRef.current) {
        gsap.fromTo(
          panelRef.current,
          { opacity: 0, y: 20, scale: 0.97 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: q(MOTION_DURATION.flip),
            ease: MOTION_EASE.springModal,
            clearProps: "transform,opacity",
          },
        );
      }
    });
    return () => ctx.revert();
  }, [open]);

  if (!open) return null;

  const widthClass = size === "xl" ? "max-w-3xl" : size === "lg" ? "max-w-2xl" : "max-w-lg";

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === backdropRef.current) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`w-full ${widthClass} max-h-[90vh] flex flex-col rounded-t-2xl md:rounded-2xl border overflow-hidden`}
        style={{
          backgroundColor: "var(--card)",
          borderColor: "var(--line-2)",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <div
          className="flex items-start justify-between gap-4 px-5 py-4 border-b shrink-0"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="min-w-0">
            <h2
              className="font-display text-lg font-bold tracking-tight"
              style={{ color: "var(--ink)" }}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: "var(--ink-2)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};
