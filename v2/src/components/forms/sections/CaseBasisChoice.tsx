"use client";

/**
 * The case form's first choice: is the green card employment-based (PERM and the I-140) or family-based (a
 * relative's I-130)? Chosen once, when the case is made, so a saved case shows its basis without a control.
 *
 * Each choice is drawn as its own road, with its picture, so the choice shows what it means; the picked one is lime,
 * as every picked option is. The words come from convex/lib/perm/greenCard.ts.
 */

import * as React from "react";
import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  BriefcaseIcon,
  FlagIcon,
  HeartIcon,
  CalendarCheckIcon,
  GraduationCapIcon,
  IdentificationBadgeIcon,
  ShieldIcon,
  StarIcon,
  UmbrellaIcon,
  UsersThreeIcon,
  CaretDownIcon,
  FileTextIcon,
} from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import { STAGE_VISUALS } from "@/components/status/stage-visuals";
import { BoldPicture } from "@/components/ui/bold-picture";
import { kindPicture } from "@/lib/dayPictures";
import { cn } from "@/lib/utils";
import { CASE_BASIS_LABELS, caseBasisOf, type CaseBasis } from "@/lib/perm";

const BASIS_STEPS: Record<CaseBasis, readonly string[]> = {
  employment: ["PWD", "Recruitment", "ETA 9089", "I-140", "Green card"],
  family: ["I-130", "Visa bulletin, if a preference", "Green card"],
  asylum: ["I-589", "Interview", "Decision", "Green card"],
  tps: ["I-821", "Biometrics", "Work permit", "Decision", "Re-registration"],
  daca: ["I-821D", "Biometrics", "Work permit", "Decision", "Renewal"],
  n400: ["N-400", "Biometrics", "Interview", "Decision", "Oath"],
  o1: ["I-129", "Decision", "Visa or change of status", "O-1 period"],
  opt: ["I-765", "Decision", "Card", "First job", "OPT period"],
  h4: ["I-765", "Decision", "Card", "Renewal"],
  k1: ["I-129F", "Visa", "Entry", "Wedding", "I-485"],
  i751: ["I-751", "Biometrics", "Interview, often waived", "Decision"],
  other: ["The form", "Receipt", "Decision"],
};

const BASIS_NOTE: Record<CaseBasis, string> = {
  employment: "An employer sponsors the green card through PERM, or files the I-140 directly.",
  family: "A US citizen or green card holder files for a relative: a spouse, child, parent, brother or sister.",
  asylum: "The person asked for asylum on Form I-589, and adjusts to a green card a year after asylum is granted.",
  tps: "The person applied for Temporary Protected Status on Form I-821, and re-registers each period the Federal Register sets.",
  daca: "The person asked for Deferred Action for Childhood Arrivals on Form I-821D, and renews before each period ends.",
  n400: "The person applied to become a U.S. citizen on Form N-400, and becomes one at the oath ceremony.",
  o1: "An O-1 petition on Form I-129, for extraordinary ability, then a visa or a change of status and the approved period.",
  opt: "An F-1 student's Optional Practical Training on Form I-765, then the card, the job and the days allowed without one.",
  h4: "The spouse of an H-1B worker applies for a work permit on Form I-765, and renews before the card ends.",
  k1: "A U.S. citizen's fiancé(e) comes on a K-1 visa, marries within 90 days, then applies for the green card on Form I-485.",
  i751: "A two-year green card through marriage, and Form I-751 to remove the conditions, filed in the 90 days before the card ends.",
  other: "An I-90, I-129, I-131, I-290B, I-526E, I-539, I-601, I-601A, I-730, I-824, I-829, N-336, N-565, N-600 or N-600K, tracked on its own.",
};

const BASIS_ICON: Record<CaseBasis, typeof BriefcaseIcon> = {
  employment: BriefcaseIcon,
  family: UsersThreeIcon,
  asylum: ShieldIcon,
  tps: UmbrellaIcon,
  daca: ArrowsClockwiseIcon,
  n400: FlagIcon,
  o1: StarIcon,
  opt: GraduationCapIcon,
  i751: CalendarCheckIcon,
  h4: IdentificationBadgeIcon,
  k1: HeartIcon,
  other: FileTextIcon,
};

/** The stage colour each road is drawn in: its first stage's. */
const BASIS_STAGE = { employment: "pwd", family: "i130", asylum: "i485", tps: "i485", daca: "i485", n400: "i485", o1: "i485", opt: "i485", i751: "i485", h4: "i485", k1: "i485", other: "i485" } as const;

/** The kind of a case, in a few words, once it's chosen. */
const BASIS_CHOSEN: Record<CaseBasis, string> = {
  employment: "Employment-based case.",
  family: "Family-based case.",
  asylum: "Asylum case.",
  tps: "TPS case.",
  daca: "DACA case.",
  n400: "Naturalization case.",
  o1: "O-1 case.",
  opt: "OPT case.",
  i751: "I-751 case.",
  h4: "H-4 work permit case.",
  k1: "K-1 case.",
  other: "Another USCIS form.",
};

export interface CaseBasisChoiceProps {
  mode: "add" | "edit";
  basis: CaseBasis | undefined;
  onPick: (basis: CaseBasis) => void;
  /** The other kinds a client's case can be (asylum, TPS and the rest), none until they're open (convex/lib/firmRoads.ts). */
  others?: readonly CaseBasis[];
}

const NO_OTHERS: readonly CaseBasis[] = [];

export function CaseBasisChoice({ mode, basis, onPick, others = NO_OTHERS }: CaseBasisChoiceProps) {
  const headingId = React.useId();
  const chosen = caseBasisOf({ caseBasis: basis });

  if (mode === "edit") {
    const Icon = BASIS_ICON[chosen];
    return (
      <p className="flex items-center gap-2 text-sm" data-testid="case-basis">
        <Icon aria-hidden="true" className={cn("size-5 shrink-0", STAGE_VISUALS[BASIS_STAGE[chosen]].ink)} weight="bold" />
        <span>
          <span className="font-semibold">{BASIS_CHOSEN[chosen]}</span>{" "}
          <span className="text-soft">Chosen when the case was made.</span>
        </span>
      </p>
    );
  }

  return (
    <fieldset className="space-y-2">
      <legend id={headingId} className="text-sm font-semibold">
        {others.length > 0 ? "What kind of case this is" : "What the green card rests on"}
      </legend>{" "}
      <div className="grid grid-cols-1 gap-3 [&>*]:min-w-0 md:grid-cols-2">
        {(["employment", "family"] as const).map((b) => {
          const titleId = `${headingId}-${b}-title`;
          const stepsId = `${headingId}-${b}-steps`;
          const on = chosen === b;
          return (
            <label
              key={b}
              className={cn(
                "flex cursor-pointer flex-col border-2 bg-card transition-colors focus-within:ring-2 focus-within:ring-ring",
                on ? "border-primary" : "border-border hover:bg-accent",
              )}
            >
              <span className="flex items-start gap-3 p-3">
                <input
                  type="radio"
                  name="caseBasis"
                  value={b}
                  checked={on}
                  onChange={() => onPick(b)}
                  aria-labelledby={titleId}
                  aria-describedby={stepsId}
                  className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
                />
                <span className="min-w-0 flex-1 space-y-2">
                  <span id={titleId} className="block font-semibold">
                    {keepWhole(CASE_BASIS_LABELS[b])}
                  </span>{" "}
                  <span id={stepsId} className="block space-y-2">
                    <span className="block text-sm text-soft">{keepWhole(BASIS_NOTE[b])}</span>{" "}
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
                      {BASIS_STEPS[b].map((step, i) => (
                        <React.Fragment key={step}>
                          {i > 0 ? <ArrowRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                          <span className="bg-tint px-1.5 py-0.5">{keepWhole(step)}</span>{" "}
                        </React.Fragment>
                      ))}
                    </span>
                  </span>
                </span>{" "}
                <BoldPicture name={kindPicture(b)} flat framed className="w-16 shrink-0 p-1 sm:w-20" />
              </span>
            </label>
          );
        })}
      </div>{" "}
      {others.length > 0 ? (
        <details open={others.includes(chosen) || undefined} className="group border-2 border-border">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 font-semibold [&::-webkit-details-marker]:hidden">
            <CaretDownIcon className="size-4 fold-caret" weight="bold" aria-hidden="true" />{" "}
            {keepWhole("Another kind: asylum, naturalization, a work permit and more")}
          </summary>
          <div className="grid grid-cols-1 gap-1 p-2 [&>*]:min-w-0 md:grid-cols-2">
            {others.map((b) => {
              const titleId = `${headingId}-${b}-title`;
              const noteId = `${headingId}-${b}-note`;
              return (
                <label key={b} className={cn("flex min-h-11 cursor-pointer items-start gap-3 border-2 p-2 focus-within:ring-2 focus-within:ring-ring", chosen === b ? "border-primary bg-tint" : "border-transparent hover:bg-accent")}>
                  <input type="radio" name="caseBasis" value={b} checked={chosen === b} onChange={() => onPick(b)} aria-labelledby={titleId} aria-describedby={noteId} className="mt-1 size-5 shrink-0 accent-[var(--primary)]" />
                  <span className="min-w-0">
                    <span id={titleId} className="block font-semibold">
                      {keepWhole(BASIS_CHOSEN[b].replace(/\.$/, ""))}
                    </span>{" "}
                    <span id={noteId} className="block text-sm text-soft">{keepWhole(BASIS_NOTE[b])}</span>
                  </span>{" "}
                  <BoldPicture name={kindPicture(b)} flat framed className="ml-auto w-14 shrink-0 p-1" />
                </label>
              );
            })}
          </div>
        </details>
      ) : null}{" "}
      <p className="text-sm text-soft">Chosen once: a saved case keeps the same basis.</p>
    </fieldset>
  );
}
