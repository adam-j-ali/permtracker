"use client";

import type { ComponentType } from "react";
import { CaretRightIcon, CheckIcon, PlusIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * The parts a one-question-a-screen flow is drawn with: the bar across the top and a choice to tap. The signed-in setup
 * (WaitingSetup, the case manager's wizard) and the public timeline form (TimelineQuestions) both draw with these, so
 * the two ask the same way. Kept free of the app's data hooks, so a public page can carry them.
 */

/**
 * A bar that fills as the person moves: the part behind them green, the screen they're on lime, the rest open. `share`
 * and `done` run from 0 to 1; `words` sit above it and `valueText` is what a screen reader hears.
 */
export function ProgressStrip({
  label,
  share,
  done,
  words,
  valueText,
  className,
}: {
  label: string;
  share: number;
  done: number;
  words: string;
  valueText: string;
  className?: string;
}) {
  const pct = Math.round(share * 100);
  const donePct = Math.round(done * 100);
  return (
    <div className={className}>
      <p className="text-sm font-semibold text-foreground" aria-hidden="true">
        {words}
      </p>{" "}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={valueText}
        className="mt-2 flex h-3 border-2 border-foreground bg-card"
      >
        <span className="h-full bg-[var(--chart-green)]" style={{ width: `${donePct}%` }} />
        {pct > donePct ? <span className="h-full border-l-2 border-foreground bg-primary" style={{ width: `${pct - donePct}%` }} /> : null}
      </div>
    </div>
  );
}

export type ChoiceIcon = ComponentType<{ className?: string; weight?: "bold" | "regular" }>;

/**
 * One answer to tap, its picture beside its words; lime once it's picked. `toggle` marks one of several that can be on
 * together (a tick or a plus at its end); otherwise it's a pick that moves on (an arrow).
 */
export function ChoiceCard({
  icon: Icon,
  label,
  note,
  on,
  busy = false,
  disabled = false,
  toggle = false,
  onPick,
}: {
  icon?: ChoiceIcon;
  label: string;
  /** A short second line under the label. */
  note?: string;
  on: boolean;
  busy?: boolean;
  disabled?: boolean;
  toggle?: boolean;
  onPick: () => void;
}) {
  const End = toggle ? (on ? CheckIcon : PlusIcon) : CaretRightIcon;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-busy={busy}
      disabled={disabled}
      onClick={onPick}
      className={cn(
        "group flex min-h-16 w-full items-center gap-4 border-2 border-foreground p-3 text-left transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-wait",
        on ? "bg-primary text-primary-foreground shadow-hard-sm" : "bg-card hover:bg-accent",
      )}
    >
      {Icon ? (
        <>
          <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center", on ? "bg-card" : "bg-tint")}>
            <Icon className="size-6" weight="bold" />
          </span>{" "}
        </>
      ) : null}
      {note ? (
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold leading-snug">
            <KeepWhole>{label}</KeepWhole>
          </span>{" "}
          <span className={cn("mt-0.5 block text-sm leading-snug", on ? "text-primary-foreground" : "text-muted-foreground")}>
            <KeepWhole>{note}</KeepWhole>
          </span>
        </span>
      ) : (
        <span className="min-w-0 flex-1 text-base font-semibold leading-snug">
          <KeepWhole>{label}</KeepWhole>
        </span>
      )}
      <End aria-hidden="true" weight="bold" className={cn("size-4 shrink-0", on ? "text-primary-foreground" : "text-muted-foreground")} />
    </button>
  );
}
