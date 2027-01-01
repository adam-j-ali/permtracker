"use client";

/**
 * The case form's first choice once H-1B and H-2 cases open: a green card case, or a temporary work visa case (H-1B,
 * H-2A, H-2B or CW-1, the last while CW1_CASES_OPEN is on). Chosen once, when the case is made, so a saved case shows its kind without a control. Offered only
 * while WORK_VISA_CASES_OPEN is on (convex/lib/perm/workVisa.ts).
 */

import * as React from "react";
import { BriefcaseIcon, IdentificationCardIcon, IslandIcon, PlantIcon, WrenchIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import { BoldPicture } from "@/components/ui/bold-picture";
import { kindPicture } from "@/lib/dayPictures";
import { cn } from "@/lib/utils";
import { CASE_TYPES, CASE_TYPE_LABELS, type CaseType } from "@/lib/perm";

/** What each kind tracks, in one line. */
export const CASE_KIND_NOTE: Record<CaseType, string> = {
  "green-card": "PERM and the I-140, or a relative's I-130, then the I-485 or consular processing.",
  h1b: "The LCA, the I-129 petition, and the six years in H-1B status.",
  h2a: "Seasonal farm work: the job order, the labor certification and the I-129.",
  h2b: "Seasonal work outside farming: the labor certification and the I-129.",
  cw1: "Work in the Northern Mariana Islands: the labor certification and the I-129CW.",
};

const KIND_ICON: Record<CaseType, typeof BriefcaseIcon> = {
  "green-card": IdentificationCardIcon,
  h1b: BriefcaseIcon,
  h2a: PlantIcon,
  h2b: WrenchIcon,
  cw1: IslandIcon,
};

export interface CaseKindChoiceProps {
  mode: "add" | "edit";
  kind: CaseType;
  onPick: (kind: CaseType) => void;
  /** Whether a case may be a CW-1 case yet (convex/lib/cw1Cases.ts). */
  cw1Open?: boolean;
  /** Another line beside this one already says when the choice was made. */
  short?: boolean;
}

export function CaseKindChoice({ mode, kind, onPick, cw1Open = false, short = false }: CaseKindChoiceProps) {
  const headingId = React.useId();

  if (mode === "edit") {
    const Icon = KIND_ICON[kind];
    return (
      <p className="flex items-center gap-2 text-sm" data-testid="case-kind">
        <Icon aria-hidden="true" className="size-5 shrink-0" weight="bold" />
        <span>
          <span className="font-semibold">{keepWhole(`${CASE_TYPE_LABELS[kind]} case.`)}</span>{" "}
          {short ? null : <span className="text-soft">Chosen when the case was made.</span>}
        </span>
      </p>
    );
  }

  return (
    <fieldset className="space-y-2">
      <legend id={headingId} className="text-sm font-semibold">
        What this case tracks
      </legend>{" "}
      <div className="grid grid-cols-1 gap-3 [&>*]:min-w-0 sm:grid-cols-2">
        {CASE_TYPES.filter((k) => k !== "cw1" || cw1Open).map((k) => {
          const titleId = `${headingId}-${k}-title`;
          const noteId = `${headingId}-${k}-note`;
          const on = kind === k;
          return (
            <label
              key={k}
              className={cn(
                "flex min-h-11 cursor-pointer items-start gap-3 border-2 bg-card p-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
                on ? "border-primary" : "border-border hover:bg-accent",
              )}
            >
              <input
                type="radio"
                name="caseType"
                value={k}
                checked={on}
                onChange={() => onPick(k)}
                aria-labelledby={titleId}
                aria-describedby={noteId}
                className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
              />
              <span className="min-w-0 space-y-1">
                <span id={titleId} className="block font-semibold">
                  {keepWhole(CASE_TYPE_LABELS[k])}
                </span>{" "}
                <span id={noteId} className="block text-sm text-soft">
                  {keepWhole(CASE_KIND_NOTE[k])}
                </span>
              </span>{" "}
              <BoldPicture name={kindPicture(k)} flat framed className="ml-auto w-16 shrink-0 p-1 sm:w-20" />
            </label>
          );
        })}
      </div>{" "}
      <p className="text-sm text-soft">Chosen once: a saved case keeps the same kind.</p>
    </fieldset>
  );
}
