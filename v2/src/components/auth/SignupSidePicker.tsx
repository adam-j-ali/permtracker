"use client";

import type { ReactNode } from "react";
import { BriefcaseIcon, IdentificationBadgeIcon } from "@phosphor-icons/react";

import type { Side } from "@/lib/audience";
import { cn } from "@/lib/utils";

/** The two sides, in the words a person would use about themselves. */
export const SIDE_CHOICES: ReadonlyArray<{ side: Side; title: string; line: string; Icon: typeof BriefcaseIcon }> = [
  {
    side: "waiting",
    title: "Waiting on my green card",
    line: "Your own case or a family member's. Follow it by its numbers, with an email when it moves.",
    Icon: IdentificationBadgeIcon,
  },
  {
    side: "managing",
    title: "Managing cases",
    line: "For attorneys, paralegals, HR and employers. Every case's deadlines, recruitment and filings.",
    Icon: BriefcaseIcon,
  },
];

/**
 * The sign-up page's first question: which side of the app the account is for, so setup and the home open on the
 * right one and never ask again. Two radio cards, drawn like setup's role cards.
 */
export function SignupSidePicker({
  value,
  onChange,
  missing,
}: {
  value: Side | null;
  onChange: (side: Side) => void;
  /** True once a press found it unanswered: says so under it. */
  missing: boolean;
}): ReactNode {
  return (
    <fieldset aria-describedby={missing ? "signup-side-missing" : undefined}>
      <legend className="font-heading text-lg font-bold leading-tight">Which one are you?</legend>{" "}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {SIDE_CHOICES.map(({ side, title, line, Icon }, i) => {
          const picked = value === side;
          return (
            <label
              key={side}
              className={cn(
                "flex min-h-11 cursor-pointer items-start gap-3 border-2 p-3 transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                picked ? "border-primary-text bg-tint" : "border-input bg-card hover:border-foreground",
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
              <Icon className={cn("mt-0.5 size-6 shrink-0", picked ? "text-primary-text" : "text-muted-foreground")} weight={picked ? "fill" : "bold"} aria-hidden="true" />{" "}
              <span>
                <span className="block font-semibold leading-snug">{title}</span>{" "}
                <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
                  {line}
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
