"use client";

import React, { useEffect, useRef } from "react";
import { animate } from "framer-motion";
import { useScrollRevealReady } from "@/components/motion";
import { MASKED_CURRENCY, usePrivacy } from "@/components/privacy/privacy-provider";

interface AnimatedNumberProps {
  value: number;
  format?: (val: number) => string;
  duration?: number;
  className?: string;
  isCurrency?: boolean;
}

const defaultFormatBRLFromCents = (cents: number) =>
  (Math.round(cents) / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  format = defaultFormatBRLFromCents,
  duration = 0.75,
  className = "",
  isCurrency,
}) => {
  const spanRef = useRef<HTMLSpanElement>(null);
  const currentValRef = useRef<number>(0);
  const controlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;
  const isScrollReady = useScrollRevealReady();
  const { hideValues } = usePrivacy();
  const shouldMask = hideValues && (isCurrency ?? format(0).includes("R$"));

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const target = Number.isFinite(value) ? value : 0;

    if (shouldMask) {
      controlsRef.current?.stop();
      currentValRef.current = 0;
      el.textContent = MASKED_CURRENCY;
      return;
    }

    if (!isScrollReady) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      controlsRef.current?.stop();
      currentValRef.current = target;
      el.textContent = formatRef.current(target);
      return;
    }

    const from = currentValRef.current;
    if (from === target) {
      el.textContent = formatRef.current(target);
      return;
    }

    controlsRef.current?.stop();
    controlsRef.current = animate(from, target, {
      duration,
      ease: [0.16, 1, 0.3, 1], // expo.out sem overshoot
      onUpdate: (latest) => {
        currentValRef.current = latest;
        if (spanRef.current) {
          spanRef.current.textContent = formatRef.current(latest);
        }
      },
      onComplete: () => {
        currentValRef.current = target;
        if (spanRef.current) {
          spanRef.current.textContent = formatRef.current(target);
        }
      },
    });

    return () => {
      controlsRef.current?.stop();
    };
  }, [value, duration, isScrollReady, shouldMask]);

  return (
    <span
      ref={spanRef}
      className={`tabular-nums ${className}`}
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {shouldMask ? MASKED_CURRENCY : format(0)}
    </span>
  );
};
