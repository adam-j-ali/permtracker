"use client";

import type { ReactNode } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react";

/**
 * The way back from the full view (every case, every deadline, every case on one chart) to the person's own, on the
 * waiting side's cases, calendar and timeline pages.
 */
export function BackToMine({ label, onBack }: { label: string; onBack: () => void }): ReactNode {
  return (
    <p className="mb-4">
      <button type="button" onClick={onBack} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
        <ArrowLeftIcon className="size-4" weight="bold" aria-hidden="true" /> {label}
      </button>
    </p>
  );
}
