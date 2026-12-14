"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import type { ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The filter panel's parts, shared by DOL's filters (FilterPanel) and the immigration courts' (CourtFilters): a group
 * of ticks under its legend, one tick, a folded section, and the one field style (16px text, 44px tall).
 */

export function Group({ legend, id, children }: { legend: string; id?: string; children: ReactNode }) {
  return (
    <fieldset id={id} className="scroll-mt-4">
      <legend className="font-heading text-base font-bold">{legend}</legend>{" "}
      <div className="mt-1">{children}</div>
    </fieldset>
  );
}

export function Tick({
  id,
  label,
  count,
  checked,
  onChange,
  swatch,
}: {
  id: string;
  label: string;
  count?: number;
  checked: boolean;
  onChange: () => void;
  swatch?: string;
}) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
      <input id={id} type="checkbox" checked={checked} onChange={onChange} className="size-5 shrink-0 accent-primary-text" />{" "}
      {swatch ? <span aria-hidden="true" className={cn("size-3.5 shrink-0 border border-foreground", swatch)} /> : null}{" "}
      <span className="min-w-0 flex-1">{keepWhole(label)}</span>{" "}
      {count !== undefined ? <span className="font-mono text-sm tabular-nums text-soft">{formatInt(count)}</span> : null}
    </label>
  );
}

export const FIELD = "h-11 w-full min-w-0 border-2 border-input bg-card px-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Fold({
  id,
  title,
  active,
  open = false,
  onOpen,
  children,
}: {
  id?: string;
  title: string;
  active: boolean;
  /** Opened by a quick button. */
  open?: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      open={active || open || undefined}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) onOpen();
      }}
      className="group scroll-mt-4"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-heading text-base font-bold [&::-webkit-details-marker]:hidden">
        <span>{title}</span>{" "}
        <CaretDownIcon aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>{" "}
      <div className="pb-1">{children}</div>
    </details>
  );
}
