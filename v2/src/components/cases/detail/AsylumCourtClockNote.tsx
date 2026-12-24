import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { CourtCountNote } from "@/components/tools/CourtCountNote";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ASYLUM_RULES } from "@/lib/asylumClock";
import type { CourtClock } from "@/lib/asylumCourtClock";
import { longDate, weekdayName } from "@convex/lib/months";
import { formatDays } from "@/lib/format";
import { FoldCaret } from "@/components/data/Fold";

const dated = (iso: string) => `${weekdayName(iso)}, ${longDate(iso) ?? iso}`;

/** Where a person sees their codes: EOIR's questions and answers on the asylum clock (read December 7 2026). */
const CODE_SOURCE = "The immigration court's online portal for respondents lists your codes, or your attorney can look them up.";

/** The answer first, then what it was counted from. */
function wordsFor(c: CourtClock): { answer: string; detail: string; rest?: string[] } {
  if (c.state === "missing") {
    const list = c.days.map((d) => longDate(d) ?? d);
    const named = list.length > 3 ? `${list.slice(0, 3).join("; ")} and ${list.length - 3} more` : list.length > 1 ? `${list.slice(0, -1).join("; ")} and ${list.at(-1)}` : list[0];
    return {
      answer: "We can't count your work permit days yet.",
      detail: `Add the adjournment code for the ${list.length === 1 ? "hearing" : "hearings"} on ${named}. ${CODE_SOURCE}`,
      rest: list.slice(3),
    };
  }
  if (c.state === "decided") {
    return {
      answer: `Your work permit clock stopped at ${formatDays(c.days)}, when the judge decided the case on ${longDate(c.on) ?? c.on}.`,
      detail: "It doesn't run during an appeal. If a higher court sends the case back, USCIS adds the days on appeal.",
    };
  }
  const { clock } = c;
  const appeal = c.appealDays > 0 ? `That includes ${formatDays(c.appealDays)} on appeal: send USCIS the remand order with your I-765.` : "";
  if (clock.canApplyNow) {
    const card =
      clock.daysToCard === 0
        ? `The ${ASYLUM_RULES.cardAfterDays} days a card needs have run too.`
        : clock.running && clock.cardOn
          ? `A card can be issued from ${dated(clock.cardOn)}, if nothing stops the clock.`
          : `The clock is stopped, and a card needs ${formatDays(clock.daysToCard)} more.`;
    return { answer: `By our count your clock is at ${formatDays(clock.days)}, so you can file Form I-765 for a work permit.`, detail: [card, appeal].filter(Boolean).join(" ") };
  }
  if (!clock.running) {
    return {
      answer: `By our count your clock stopped at ${formatDays(clock.days)}${c.stoppedOn ? `, at the hearing on ${longDate(c.stoppedOn) ?? c.stoppedOn}` : ""}.`,
      detail: [`Once a hearing's code runs it again, it's ${formatDays(clock.daysToApply)} to filing Form I-765 and ${formatDays(clock.daysToCard)} to a card.`, appeal].filter(Boolean).join(" "),
    };
  }
  return {
    answer: `By our count your clock is at ${formatDays(clock.days)}. You can file Form I-765 from ${dated(clock.applyOn!)}.`,
    detail: [`A card can be issued from ${dated(clock.cardOn!)}. A hearing whose code stops the clock moves both days.`, appeal].filter(Boolean).join(" "),
  };
}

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
  const { answer, detail, rest } = wordsFor(clock);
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
          <KeepWhole>
            {"Counted from the day you filed. It can't see a delay while USCIS had the case, or a continuance granted between hearings. "}
          </KeepWhole>
          {clock.appealDays > 0 ? (
            <KeepWhole>{"If a US Court of Appeals sent the case back, USCIS's notice counts from the Board's decision, so check the days with an attorney."}</KeepWhole>
          ) : null}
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
