"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { LazyMotion, domAnimation, m as motion, MotionConfig, AnimatePresence, useInView } from "framer-motion";

const EASE_FAST = [0.22, 1, 0.36, 1] as const;
const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

const ScrollRevealContext = createContext<boolean>(true);

export function useScrollRevealReady(): boolean {
  return useContext(ScrollRevealContext);
}

/**
 * ScrollReveal: dispara uma única vez quando ~14% do bloco entra na tela (ou no mount se acima da dobra).
 * Fornece isInView via Context para sincronizar AnimatedNumber e gráficos internos.
 */
export const ScrollReveal: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
}> = ({ children, delay = 0, className = "" }) => {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, {
    once: true,
    amount: "some",
  });
  const [fallbackReady, setFallbackReady] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setFallbackReady(true), 450);
    return () => clearTimeout(t);
  }, []);

  const visible = isInView || fallbackReady;

  return (
    <ScrollRevealContext.Provider value={visible}>
      <motion.div
        ref={ref}
        initial={{ opacity: 0, y: 12 }}
        animate={visible ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={{ duration: 0.45, delay, ease: EASE_OUT_EXPO }}
        className={className}
      >
        {children}
      </motion.div>
    </ScrollRevealContext.Provider>
  );
};

/**
 * Envolve a aplicação respeitando prefers-reduced-motion do SO com LazyMotion (bundle reduzido).
 */
export const MotionRoot: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <LazyMotion features={domAnimation}>
    <MotionConfig reducedMotion="user">{children}</MotionConfig>
  </LazyMotion>
);

/**
 * 1. Transição de Rota entre abas principais da Sidebar (200ms, GPU-only).
 */
export const RouteTransition: React.FC<{
  routeKey: string;
  children: React.ReactNode;
}> = ({ routeKey, children }) => (
  <motion.div
    key={routeKey}
    initial={{ opacity: 0, y: 6 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.2, ease: EASE_FAST }}
  >
    {children}
  </motion.div>
);

/**
 * 2. Seletor segmentado com pílula deslizante (layoutId) para quadros, pastas e filtros.
 */
export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
}

export function SlidingSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className = "",
  activeClassName = "bg-[#18181b]",
  activeTextClassName = "text-white",
  idleTextClassName = "text-[#64748b] hover:text-[#18181b]",
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  layoutId: string;
  className?: string;
  activeClassName?: string;
  activeTextClassName?: string;
  idleTextClassName?: string;
}) {
  return (
    <div
      className={`inline-flex flex-wrap items-center bg-[#f4f5f9] rounded-full p-1 ${className}`}
    >
      {options.map((opt) => {
        const isActive = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`relative px-3 py-1 rounded-full text-[11.5px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              isActive ? activeTextClassName : idleTextClassName
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ duration: 0.18, ease: EASE_FAST }}
                className={`absolute inset-0 rounded-full ${activeClassName}`}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {opt.icon}
              <span>{opt.label}</span>
              {opt.badge !== undefined && (
                <span className="text-[10px] opacity-75">{opt.badge}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Crossfade rápido (160ms) para conteúdo de abas/visões internas.
 */
export const TabCrossfade: React.FC<{
  tabKey: string;
  children: React.ReactNode;
}> = ({ tabKey, children }) => (
  <motion.div
    key={tabKey}
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    transition={{ duration: 0.16, ease: "easeOut" }}
  >
    {children}
  </motion.div>
);

/**
 * 3. OverlayTransition para Modais (scale 0.97->1, 180ms) e Drawers Laterais (x 24->0, 220ms).
 */
export const OverlayTransition: React.FC<{
  isOpen: boolean;
  variant?: "modal" | "drawer";
  onClose?: () => void;
  zIndexClass?: string;
  children: React.ReactNode;
}> = ({
  isOpen,
  variant = "modal",
  onClose,
  zIndexClass = "z-[100]",
  children,
}) => (
  <AnimatePresence>
    {isOpen && (
      <div
        className={`fixed inset-0 ${zIndexClass} flex ${
          variant === "drawer" ? "justify-end" : "items-center justify-center p-4"
        }`}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 bg-[#1e1f26]/40 backdrop-blur-xs"
        />
        {variant === "drawer" ? (
          <motion.div
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.22, ease: EASE_FAST }}
            className="relative z-10 h-full flex"
          >
            {children}
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.18, ease: EASE_FAST }}
            className="relative z-10"
          >
            {children}
          </motion.div>
        )}
      </div>
    )}
  </AnimatePresence>
);

/**
 * 4. StaggerContainer / StaggerItem (stagger 25ms limitado aos 8 primeiros itens).
 */
export const StaggerItem: React.FC<{
  index: number;
  children: React.ReactNode;
  className?: string;
}> = ({ index, children, className = "" }) => {
  const delay = Math.min(index, 8) * 0.025;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay, ease: EASE_FAST }}
      className={className}
    >
      {children}
    </motion.div>
  );
};
