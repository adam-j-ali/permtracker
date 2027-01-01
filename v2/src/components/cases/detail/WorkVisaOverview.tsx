"use client";

/**
 * An H-1B or H-2 case's overview: what's ahead first (each filing window, the stay's end, the limit on time in
 * status, from convex/lib/perm/deadlines/workVisaDeadlines.ts), then its steps with what the case holds on each
 * (WorkVisaSteps). Shown in place of the green card overview for a case of those kinds (WORK_VISA_CASES_OPEN).
 */

import type { ReactNode } from "react";
import Link from "next/link";

import { RoadStations } from "@/components/greenCard/JourneyMap";
import { keepWhole } from "@/components/ui/keep-whole";
import { useEditJump } from "@/hooks/useEditJump";
import { buildEditUrl } from "@/lib/cases/editDeepLinks";
import { stepAnchor } from "@/lib/cases/stepLink";
import { CARD_TITLE } from "@/lib/pageTitle";
import { CASE_TYPE_LABELS, workVisaDeadlines, type CaseType, type WorkVisaDeadline } from "@/lib/perm";
import { stepAfter } from "@/lib/stepAfter";
import { cn } from "@/lib/utils";
import { shortDate } from "@convex/lib/months";
import { watchedNumberOf } from "@convex/lib/watchedNumber";
import { fmtISODate } from "./case-detail-utils";
import { FilingDeniedNote } from "./FilingDeniedNote";
import { H1bWaitNote } from "./H1bWaitNote";
import { H2WaitNote } from "./H2WaitNote";
import { PremiumNote } from "./PremiumNote";
import { SavedFactAsk } from "./SavedFactAsk";
import { WorkVisaRfe } from "./WorkVisaRfe";
import { workVisaLines, WorkVisaSteps, type WorkVisaCase } from "./WorkVisaSteps";

/** A date's kind, for the head of its day: an opening (blue, information), a window's close or a due day (yellow), an end (purple). */
function kindOf(d: Pick<WorkVisaDeadline, "type">): "opens" | "due" | "ends" {
  if (d.type.endsWith("_opens")) return "opens";
  if (d.type.endsWith("_closes") || d.type.endsWith("_due")) return "due";
  return "ends";
}
const KIND_HEAD = { opens: "bg-[var(--chart-blue)] text-black", due: "bg-[var(--chart-yellow)] text-black", ends: "bg-[var(--chart-purple)] text-black" } as const;

/** How near a date is, for its chip: open now (blue), within 30 days (yellow), passed (muted), later (the tint). */
function toneOf(d: Pick<WorkVisaDeadline, "type" | "daysUntil">): "open" | "soon" | "past" | "later" {
  if (d.daysUntil < 0) return d.type.endsWith("_opens") ? "open" : "past";
  return d.daysUntil <= 30 ? "soon" : "later";
}
const TONE_CHIP = {
  open: "bg-soft-info text-data-info-ink",
  soon: "bg-data-warn/25 text-data-warn-ink",
  past: "bg-muted text-muted-foreground",
  later: "bg-tint text-foreground",
} as const;

/** How far off a date is, in words; an opening that has passed is open now. */
export function whenInWords(d: Pick<WorkVisaDeadline, "type" | "daysUntil">): string {
  const n = d.daysUntil;
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  // Past about three months a count of days is hard to picture: months, then years to the half.
  if (n >= 730) return `in about ${Math.round((n / 365) * 2) / 2} years`;
  if (n >= 100) return `in about ${Math.round(n / 30.44)} months`;
  if (n > 1) return `in ${n} days`;
  if (d.type.endsWith("_opens")) return "open now";
  return n === -1 ? "yesterday" : `${-n} days ago`;
}

export interface WorkVisaOverviewProps {
  caseId: string;
  kind: Exclude<CaseType, "green-card">;
  caseData: WorkVisaCase;
  /** The reader's day, YYYY-MM-DD. */
  today: string;
  /** Whether the case may keep the day USCIS received its I-907 yet (convex/lib/premiumForms.ts). */
  premiumOpen?: boolean;
  /** Whether it may keep the facts the Privacy Policy doesn't name yet (convex/lib/workVisaDetails.ts). */
  detailsOpen?: boolean;
  /** Whether it may keep DOL's decision against the application and its appeal (the same file). */
  appealOpen?: boolean;
  /** Whether it may keep the I-907's own receipt number yet (convex/lib/stepDetails.ts). */
  stepDetailsOpen?: boolean;
  /** Whether an H-1B case may keep its kind of petition yet (usePetitionKindOpen). */
  kindOpen?: boolean;
  /** How often Edit was pressed on the person's own case (useEditJump). */
  editing?: number;
  /** The reader's own case ("You're here"), or one they keep for someone else. */
  mine?: boolean;
  /** Shown after what's ahead: what bears on those dates (an H-1B case's ways past six years). */
  children?: ReactNode;
}

/** What's ahead on an H-1B or H-2 case: its road and each day coming. The case page's overview and its opening
 * (CaseOpening) both draw it; `children` is what stands between the road and the days. */
export function WorkVisaAhead({ caseId, kind, caseData, today, mine, children }: { caseId: string; kind: Exclude<CaseType, "green-card">; caseData: WorkVisaCase; today: string; mine: boolean; children?: ReactNode }) {
  const visaCase = { ...caseData, caseType: kind };
  // USCIS's premium day has its own note under the list: it isn't among the days sent to a calendar and reminded ahead.
  const ahead = workVisaDeadlines(visaCase, today).filter((d) => d.type !== "premium_action_due");
  const name = CASE_TYPE_LABELS[kind];
  const lines = workVisaLines(visaCase, today);
  return (
    <section aria-labelledby="work-visa-ahead" className="object p-4 sm:p-6">
      <h2 id="work-visa-ahead" className={CARD_TITLE}>
        {keepWhole(`What's ahead on this ${name} case`)}
      </h2>{" "}
      <RoadStations
        steps={lines.map(({ step: s, leg }) => ({ key: s.key, name: s.title, state: s.state, day: s.state === "now" ? shortDate(leg.start?.date) : null }))}
        label={mine ? "Your case, step by step" : "The case, step by step"}
        mine={mine}
        className="mt-4"
        hrefFor={(key) => `#${stepAnchor(key)}`}
      />{" "}
      {children}{" "}
      {ahead.length > 0 ? (
        <>
        <ol aria-label="The days ahead" className="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 border-t-2 border-border pt-5 sm:grid-cols-2 [&>*]:min-w-0">
          {ahead.map((d) => {
            const [mon, day, year] = fmtISODate(d.date).replace(",", "").split(" ");
            const tone = toneOf(d);
            return (
              <li key={d.type} className="flex items-center gap-3">
                {/* The day as a block, so the list reads as a calendar at a glance. */}
                <span className="flex w-16 shrink-0 flex-col items-center border-2 border-foreground bg-card pb-1.5">
                  <span className={cn("w-full border-b-2 border-foreground py-0.5 text-center text-sm font-bold", KIND_HEAD[kindOf(d)])}>{mon}</span>{" "}
                  <span className="mt-1 font-heading text-2xl font-bold leading-none tabular-nums">{day}</span>{" "}
                  <span className="mt-1 text-sm leading-none text-soft tabular-nums">{year}</span>
                </span>{" "}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{keepWhole(d.label)}</span>{" "}
                  <span className={cn("mt-1 inline-block px-1.5 py-0.5 text-sm font-semibold", TONE_CHIP[tone])}>{whenInWords(d)}</span>
                </span>
              </li>
            );
          })}
        </ol>{" "}
        <p className="mt-5 text-base text-soft">{keepWhole("Each one is on your calendar, and a reminder email comes before the day.")}</p>
        </>
      ) : lines.some((l) => l.leg.start) ? null : (
        <p className="mt-3 text-soft">
          {keepWhole("Nothing ahead yet. Add the case's dates and each filing window, end date and limit shows here.")}{" "}
          <Link className="link" href={buildEditUrl(caseId, kind === "h1b" ? "lcaStartDate" : "h2DateOfNeed")}>
            Add the dates
          </Link>
        </p>
      )}
    </section>
  );
}

export function WorkVisaOverview({ caseId, kind, caseData, today, premiumOpen = false, detailsOpen = false, appealOpen = false, stepDetailsOpen = false, kindOpen = false, editing = 0, mine = false, children }: WorkVisaOverviewProps) {
  const heading = useEditJump(editing);
  const visaCase = { ...caseData, caseType: kind };
  // A saved wage request or job order an application may follow (convex/savedCaseMatches.ts tells of it).
  const watched = watchedNumberOf(caseData as Record<string, unknown>);
  const nextFollows = watched !== null && (stepAfter(watched)?.id ?? "perm") !== "perm";
  const lines = workVisaLines(visaCase, today);
  return (
    <div className="space-y-6">
      <WorkVisaAhead caseId={caseId} kind={kind} caseData={caseData} today={today} mine={mine}>
        {kind === "h1b" ? (
          <div className="mt-3">
            <H1bWaitNote today={today} caseData={visaCase as Record<string, unknown>} premiumKept={premiumOpen} kindOpen={kindOpen} caseId={caseId} />
          </div>
        ) : (
          <div className="mt-3 empty:hidden">
            <H2WaitNote caseId={caseId} today={today} caseData={visaCase as Record<string, unknown>} />
          </div>
        )}{" "}
        {nextFollows ? <SavedFactAsk uses={["seasonalNext"]} className="mt-4" /> : null}
      </WorkVisaAhead>{" "}
      <FilingDeniedNote caseData={visaCase as Record<string, unknown>} />{" "}
      <PremiumNote caseData={visaCase as Record<string, unknown>} startOpen={premiumOpen} className="object p-4 sm:p-6" />{" "}
      <WorkVisaRfe caseId={caseId} kind={kind} caseData={caseData} />{" "}
      {children}{children ? " " : null}
      <WorkVisaSteps caseId={caseId} kind={kind} caseData={caseData} lines={lines} today={today} open={{ premium: premiumOpen, details: detailsOpen, appeal: appealOpen, stepDetails: stepDetailsOpen, petitionKind: kindOpen }} editing={editing} mine={mine} heading={heading} />
    </div>
  );
}
