import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { CourtCountNote } from "@/components/tools/CourtCountNote";
import { KeepWhole } from "@/components/ui/keep-whole";
import { COURT_CLOCK_LIMITS, COURT_CLOCK_APPEAL, courtClockWords } from "@/lib/asylumClockWords";
import type { CourtClock } from "@/lib/asylumCourtClock";
import { FoldCaret } from "@/components/data/Fold";

/**
 * The work permit clock of an asylum case in immigration court, from the codes, the decision and the remand the person
 * entered (src/lib/asylumCourtClock.ts). It says what the count leaves out: USCIS makes the decision, by its own count.
 */
export function AsylumCourtClockNote({
  clock,
  onAddCodes,
  className,
  onCalculator = false,
}: {
  clock: CourtClock;
  /** Opens the court and hearings where the codes go. */
  onAddCodes?: () => void;
  className?: string;
  /** Drawn on /tools/asylum-clock itself, which the link would only reload and which says whose count matters for every court case. */
  onCalculator?: boolean;
}) {
  const { answer, detail, rest } = courtClockWords(clock);
  return (
    <div className={className}>
      <p className="text-base leading-relaxed">
        <b className="font-bold">
          <KeepWhole>{answer}</KeepWhole>
        </b>{" "}
        <KeepWhole>{detail}</KeepWhole>
      </p>{" "}
      {rest?.length ? (
        <details className="group/fold">
          <summary className="link inline-flex min-h-11 cursor-pointer items-center font-semibold gap-1.5">
            {rest.length === 1 ? "Show the other hearing" : `Show the other ${rest.length} hearings`}
            {" "}
            <FoldCaret />
          </summary>{" "}
          <ul className="mb-2 list-disc pl-5 text-base">
            {rest.map((d) => (
              <li key={d}>{d}{" "}</li>
            ))}
          </ul>
        </details>
      ) : null}{" "}
      {clock.state === "missing" && onAddCodes ? (
        <button type="button" onClick={onAddCodes} className="link mr-4 inline-flex min-h-11 items-center font-semibold">
          Add the codes
        </button>
      ) : null}{" "}
      {clock.state === "counted" ? (
        <p className="mt-2 text-sm leading-relaxed text-soft">
          <KeepWhole>{`${COURT_CLOCK_LIMITS} `}</KeepWhole>
          {clock.appealDays > 0 ? <KeepWhole>{COURT_CLOCK_APPEAL}</KeepWhole> : null}
        </p>
      ) : null}{" "}
      {clock.state !== "missing" && !onCalculator ? <CourtCountNote remanded={clock.state === "counted" && clock.appealDays > 0} className="mt-2 text-sm leading-relaxed text-soft" /> : null}{" "}
      {onCalculator ? null : (
        <Link href="/tools/asylum-clock" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          How the clock counts <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
