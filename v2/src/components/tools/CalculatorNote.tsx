"use client";

import { WarningIcon } from "@phosphor-icons/react";

/** A caution under a calculator's answer. */
export function CalculatorNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
      <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {children}
    </p>
  );
}
