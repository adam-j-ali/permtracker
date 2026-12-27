"use client";

/**
 * A segmented control for switching one section between two readings of the
 * same numbers.
 *
 * A chart answers "what shape is this" and a table answers "what is the
 * number". Both questions get asked about every figure on these pages, and
 * picking one for the reader loses the other. So the pair ships together and
 * this switches which one is on top.
 *
 * Buttons, not a select: there are two or three options and the current one
 * has to be visible without opening anything. `aria-pressed` rather than a
 * radiogroup, because these are toggles over content that is already present
 * rather than a form value being submitted.
 */

import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

export interface ViewToggleOption<T extends string> {
  value: T;
  label: string;
}

export interface PageViewOption<T extends string> extends ViewToggleOption<T> {
  /** What this view looks like, drawn small: decoration beside the label. */
  icon: ReactNode;
}

/**
 * The same choice when it changes the whole page: equal parts across a phone, each with its icon over its name, the
 * picked one filled in lime. The fill slides to the one pressed, unless the reader asked for less motion.
 */
export function PageViewToggle<T extends string>({ label, value, options, onChange, className }: Omit<ViewToggleProps<T>, "options"> & { options: readonly PageViewOption<T>[] }) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("relative grid w-full border-2 border-foreground bg-card shadow-hard-sm sm:w-fit", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{ width: `${100 / options.length}%`, transform: `translateX(${at * 100}%)` }}
      />
      {options.map((o, i) => {
        const active = i === at;
        return (
          <Fragment key={o.value}>
            {" "}
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cn(
                "relative flex min-h-12 flex-col items-center justify-center gap-0.5 px-1 py-1 text-sm font-semibold leading-tight focus-visible:z-10 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring sm:flex-row sm:gap-2 sm:px-5 sm:text-base short:min-h-10.5 short:px-2 short:text-sm",
                i > 0 && "border-l-2 border-foreground",
                active ? "text-primary-foreground" : "text-foreground hover:bg-tint",
              )}
            >
              <span aria-hidden="true" className="[&>svg]:size-5 sm:[&>svg]:size-5.5 short:hidden">
                {o.icon}
              </span>{" "}
              <span className="whitespace-nowrap">{keepWhole(o.label)}</span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

export interface ViewToggleProps<T extends string> {
  /** Names what is being switched, for the group's accessible name. */
  label: string;
  value: T;
  options: readonly ViewToggleOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

export function ViewToggle<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: ViewToggleProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex border-input border", className)}
    >
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          // The separator is why this is a Fragment. Two adjacent buttons
          // reach the DOM as "ChartTable" to anything walking it, which is
          // the defect Google has printed verbatim in a real listing. The
          // space is invisible: a whitespace-only text node between flex
          // items is not rendered as an item at all.
          <Fragment key={o.value}>
            {" "}
            <button
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-h-11 px-3 text-sm transition-colors min-[360px]:px-4 focus-visible:relative focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
              i > 0 && "border-l-2 border-input",
              active ? "bg-tint font-semibold text-foreground" : "bg-card text-soft hover:text-foreground",
            )}
          >
            {/* One grid item: keepWhole can return several pieces, and each would take a row of its own. */}
            <span className="steady-bold" data-label={o.label}>
              <span>{keepWhole(o.label)}</span>
            </span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
