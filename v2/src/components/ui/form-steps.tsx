"use client";

/**
 * A long form shown one group at a time: a progress bar that starts partly full, the group's own fields, Back and
 * Next, and the form's own save on the last group. Every group stays mounted (only hidden), so the form keeps one
 * state and one submit. Next checks the visible group's required fields first. A step already reached can be
 * opened again from the list of steps, so a saved form goes straight to the part being changed.
 */
import { useId, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FormStep {
  key: string;
  /** The step's name in the list of steps ("Dates"). */
  title: string;
  content: ReactNode;
}

export function FormSteps({
  steps,
  finish,
  beforeFinish,
  reachedAll = false,
  finishAlways = false,
  className,
}: {
  steps: readonly FormStep[];
  /** The form's own save (and remove) buttons, shown on the last step. */
  finish: ReactNode;
  /** A block shown above the save wherever the save shows (a consent box). */
  beforeFinish?: ReactNode;
  /** A form that was saved before: every step can be opened at once. */
  reachedAll?: boolean;
  /** Show the save on every step (a saved form being changed), not only the last. */
  finishAlways?: boolean;
  className?: string;
}) {
  const uid = useId();
  const [at, setAt] = useState(0);
  const [reached, setReached] = useState(0);
  const groups = useRef<(HTMLDivElement | null)[]>([]);
  const last = steps.length - 1;
  const current = Math.min(at, last);
  const furthest = reachedAll ? last : Math.max(reached, current);

  function go(to: number) {
    const next = Math.max(0, Math.min(to, last));
    setAt(next);
    setReached((r) => Math.max(r, next));
    // The new group's first field, so a keyboard or screen reader carries on where the form went.
    const later = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f: () => void) => setTimeout(f, 0);
    later(() => {
      const field = groups.current[next]?.querySelector<HTMLElement>("input, select, textarea, button");
      field?.focus({ preventScroll: true });
      groups.current[next]?.scrollIntoView?.({ block: "nearest" });
    });
  }

  function nextStep() {
    const group = groups.current[current];
    const invalid = group
      ? Array.from(group.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")).find(
          (el) => !el.disabled && !el.checkValidity(),
        )
      : undefined;
    if (invalid) {
      invalid.reportValidity();
      invalid.focus();
      return;
    }
    go(current + 1);
  }

  // Never an empty bar: the first step already counts as started (the goal-gradient rule).
  const share = (current + 1) / (steps.length + 1);
  const left = last - current;

  return (
    <div className={cn("space-y-5", className)}>
      <div>
        <p id={`${uid}-where`} aria-live="polite" className="text-sm font-semibold">
          {`Step ${current + 1} of ${steps.length}`}
          <span className="font-normal text-muted-foreground">
            {left === 0 ? " · last step" : left === 1 ? " · one more after this" : ` · ${left} more after this`}
          </span>
        </p>{" "}
        <div
          className="mt-2 h-2 w-full border-2 border-foreground bg-card"
          role="progressbar"
          aria-labelledby={`${uid}-where`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
        >
          <div className="h-full bg-primary" style={{ width: `${share * 100}%` }} />
        </div>{" "}
        <ol className="mt-3 flex flex-wrap gap-2" aria-label="Steps">
          {steps.map((s, i) => (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => go(i)}
                disabled={i > furthest}
                aria-current={i === current ? "step" : undefined}
                className={cn(
                  "min-h-11 border-2 px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  i === current
                    ? "border-foreground bg-primary text-primary-foreground"
                    : i <= furthest
                      ? "border-foreground bg-card text-foreground hover:bg-accent"
                      : "border-border bg-card text-muted-foreground",
                )}
              >
                {`${i + 1}. ${s.title}`}
              </button>{" "}
            </li>
          ))}
        </ol>
      </div>{" "}
      {steps.map((s, i) => (
        <div
          key={s.key}
          ref={(el) => {
            groups.current[i] = el;
          }}
          hidden={i !== current}
        >
          {s.content}{" "}
        </div>
      ))}{" "}
      {beforeFinish && (current === last || finishAlways) ? beforeFinish : null}{" "}
      {/* On a phone the step's buttons stay in reach at the screen's foot, clear of the home bar; wider screens keep
          them in the flow under the fields. */}
      <div className="flex flex-wrap items-center gap-3 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-1 max-sm:border-t-2 max-sm:border-foreground max-sm:bg-background max-sm:px-1 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {current > 0 ? (
          <Button type="button" variant="outline" onClick={() => go(current - 1)}>
            Back
          </Button>
        ) : null}{" "}
        {current < last ? (
          <Button type="button" onClick={nextStep}>
            Next
          </Button>
        ) : null}{" "}
        {current === last || finishAlways ? finish : null}
      </div>
    </div>
  );
}
