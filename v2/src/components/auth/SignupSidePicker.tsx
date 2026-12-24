"use client";

import type { ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";

import type { Side } from "@/lib/audience";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { MiniBoard, MiniRoad } from "./SidePictures";

/** The two sides, in the words a person would use about themselves, each with a picture of what it holds. */
export const SIDE_CHOICES: ReadonlyArray<{ side: Side; title: string; line: string; Picture: typeof MiniRoad }> = [
  {
    side: "waiting",
    title: "Waiting on my own case",
    line: "Your green card or H-1B, step by step",
    Picture: MiniRoad,
  },
  {
    side: "managing",
    title: "Managing cases",
    line: "Attorney, paralegal or HR",
    Picture: MiniBoard,
  },
];

/**
 * The sign-up page's first question: which side of the app the account is for, so setup and the home open on the
 * right one and never ask again. Two tiles side by side, each with a real picture of what it leads to; the chosen one is
 * solid lime with an ink edge and a small hard shadow, as every chosen option on the site is (choiceVariants).
 */
export function SignupSidePicker({
  value,
  onChange,
  missing = false,
  legendHidden = false,
}: {
  value: Side | null;
  onChange: (side: Side) => void;
  /** True once a press that needs the answer found none (setup's own screen): says so under it. */
  missing?: boolean;
  /** For a screen whose heading already asks the question: the legend is kept for screen readers only. */
  legendHidden?: boolean;
}): ReactNode {
  return (
    <fieldset aria-describedby={missing ? "signup-side-missing" : undefined}>
      <legend className={legendHidden ? "sr-only" : "font-heading text-xl font-bold leading-tight"}>Which one are you?</legend>{" "}
      <div className="mt-3 grid grid-cols-2 gap-3 [&>*]:min-w-0">
        {SIDE_CHOICES.map(({ side, title, line, Picture }, i) => {
          const picked = value === side;
          return (
            <label
              key={side}
              className={cn(
                "relative flex cursor-pointer flex-col overflow-hidden border-2 border-foreground p-0 transition-[background-color,box-shadow] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
                picked ? "bg-primary text-primary-foreground shadow-hard-sm" : "bg-card text-foreground hover:bg-accent",
              )}
            >
              <input
                type="radio"
                name="signup-side"
                value={side}
                id={i === 0 ? "signup-side" : undefined}
                checked={picked}
                onChange={() => onChange(side)}
                className="sr-only"
              />{" "}
              {picked ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-2 right-2 z-[1] flex size-6 items-center justify-center bg-foreground text-background"
                >
                  <CheckIcon className="size-4" weight="bold" />
                </span>
              ) : null}{" "}
              <span className="block h-24 border-b-2 border-foreground sm:h-28">
                <Picture />
              </span>{" "}
              <span className="block p-3 sm:p-4">
                <span className="block font-heading text-base font-bold leading-tight sm:text-lg">{title}</span>{" "}
                <span className={cn("mt-1 block text-sm leading-snug", picked ? "text-primary-foreground" : "text-muted-foreground")}>
                  {keepWhole(line)}
                </span>
              </span>
            </label>
          );
        })}
      </div>{" "}
      {missing ? (
        <p id="signup-side-missing" role="alert" className="mt-2 text-sm font-semibold text-data-warn-ink">
          Pick which one you are first.
        </p>
      ) : null}
    </fieldset>
  );
}
