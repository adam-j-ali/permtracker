"use client";

import { useId, useState } from "react";

import { CaseFinder } from "@/components/tools/CaseFinder";

import { useFormSectionContextOptional } from "./useCaseFormSection";

/**
 * Under a DOL case number field in the case form: finds the number in DOL's record from the employer's name
 * and the filing day the form already holds, and fills it in. A case added without its number has no live
 * status to watch, and many filers never saw the number. Opened by a click, so opening a case reads nothing.
 * Either one is enough (Dec 9 2026): the name alone reads every year, and the day alone lists what was filed that
 * day, since the click that opened it is the ask.
 */
export function DolNumberFinder({
  program,
  employer,
  day,
  onPick,
}: {
  /** PERM cases under the ETA 9089 number, wage requests under the PWD number. */
  program: "perm" | "pwd";
  /** The case's employer, where no case form around it holds one. */
  employer?: string;
  /** The section's filing date, or nothing yet. */
  day: string | undefined;
  onPick: (caseNumber: string) => void;
}) {
  const form = useFormSectionContextOptional();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="text-sm">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)} className="link inline-flex min-h-11 items-center text-left">
        Find it in DOL&apos;s record
      </button>{" "}
      {/* The client's employer and the numbers that match it: blurred while the screen is shared. */}
      <div id={panelId} hidden={!open} data-private>
        {open ? (
          <CaseFinder
            className="mt-3"
            programs={[program]}
            day={day ?? ""}
            dayAlone
            employer={employer ?? form?.formData.employerName ?? ""}
            source="case-form"
            pickLabel="Use this number"
            onPick={(c) => {
              onPick(c.caseNumber);
              setOpen(false);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
