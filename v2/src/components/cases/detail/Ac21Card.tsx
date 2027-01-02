"use client";

/**
 * "Ways past six years" on an H-1B case: AC21's two routes past the six-year limit, read from the same person's green
 * card case in this account (cases.greenCardForPerson picks it, convex/lib/perm/ac21.ts reads it). Whether the
 * priority date is current comes from the visa bulletin line the green card case is in, read on the Final Action
 * chart as its own bulletin card reads it; when it can't be read, the three-year route is named with its condition.
 * Nothing shows while the account holds no such case.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";

import { api } from "@convex/_generated/api";
import { caseInSentence } from "@convex/lib/caseLabel";
import { keepWhole } from "@/components/ui/keep-whole";
import { buildEditUrl } from "@/lib/cases/editDeepLinks";
import { finalActionCurrent } from "@/lib/cases/finalActionCurrent";
import { ac21Reading, bulletinLineOf, casePriorityDate, h1bEndsWhileI140Waits, needsLaborCertification, type Ac21Reading } from "@/lib/perm";
import { cn } from "@/lib/utils";
import { fmtISODate } from "./case-detail-utils";
import type { BulletinLine } from "@/lib/bulletinLineHistory";
import { useBulletinLine } from "./useBulletinLine";
import { CARD_TITLE } from "@/lib/pageTitle";

/** Each chip says its state in words; the colour follows: open (green), not yet (yellow), the condition (blue). */
const CHIP = {
  open: "bg-soft-good text-foreground",
  waiting: "bg-soft-wait text-foreground",
  condition: "bg-soft-info text-foreground",
  muted: "bg-muted text-muted-foreground",
} as const;

const FILED_WORDS = { perm: "the PERM", i140: "the I-140" } as const;
const UNTIL_DECIDED = "The H-1B can be extended past six years a year at a time until the green card is decided.";

/** Where the bulletin line stands: read, still being read, unreadable, or not named by the green card case. */
type LineState = "read" | "reading" | "failed" | "unnamed";

function Route({ id, title, chip, tone, children }: { id: string; title: string; chip: string; tone: keyof typeof CHIP; children: ReactNode }) {
  return (
    <li aria-labelledby={id} className="border-l-4 border-border pl-3">
      <p className="flex flex-wrap items-center gap-2">
        <span id={id} className="font-semibold">
          {title}
        </span>{" "}
        <span className={cn("px-1.5 py-0.5 text-sm font-semibold", CHIP[tone])}>{chip}</span>
      </p>{" "}
      <p className="mt-1 text-sm">{children}</p>
    </li>
  );
}

function OneYear({ reading, caseId, filingField }: { reading: Ac21Reading["oneYear"]; caseId: string; filingField: string }) {
  const id = "ac21-one-year";
  if (reading.state === "open") {
    return (
      <Route id={id} title="One year at a time" chip="Open" tone="open">
        {keepWhole(
          `Open since ${fmtISODate(reading.from)}, 365 days after ${FILED_WORDS[reading.basis]} was filed on ${fmtISODate(reading.filed)}. ${UNTIL_DECIDED}`,
        )}
      </Route>
    );
  }
  if (reading.state === "later") {
    return (
      <Route id={id} title="One year at a time" chip={`Opens in ${reading.daysUntil.toLocaleString("en-US")} ${reading.daysUntil === 1 ? "day" : "days"}`} tone="waiting">
        {keepWhole(
          `The window opens on ${fmtISODate(reading.from)}, 365 days after ${FILED_WORDS[reading.basis]} was filed on ${fmtISODate(reading.filed)}. From then the H-1B can be extended past six years a year at a time until the green card is decided.`,
        )}
      </Route>
    );
  }
  const form = filingField === "i140FilingDate" ? "I-140" : "PERM";
  return (
    <Route id={id} title="One year at a time" chip="Not yet" tone="waiting">
      {keepWhole(`The window opens 365 days after the ${form} is filed.`)}{" "}
      <Link className="link inline-flex min-h-11 items-center" href={buildEditUrl(caseId, filingField)}>
        {keepWhole(`Add the ${form} filing date`)}
      </Link>
    </Route>
  );
}

const LINE_WHY: Record<Exclude<LineState, "read">, string> = {
  reading: "Reading the visa bulletin…",
  failed: "The visa bulletin couldn't be read just now.",
  unnamed: "Add the category and the country of birth on the green card case to read that line.",
};

function ThreeYear({ reading, line }: { reading: Ac21Reading["threeYear"]; line: LineState }) {
  const id = "ac21-three-year";
  if (reading.state === "needs-approval") {
    return (
      <Route id={id} title="Three years at a time" chip="Not yet" tone="waiting">
        {keepWhole("Once the I-140 is approved, the H-1B can be extended three years at a time while the priority date isn't current.")}
      </Route>
    );
  }
  const approved = `The I-140 was approved on ${fmtISODate(reading.approved)}`;
  if (reading.state === "open") {
    return (
      <Route id={id} title="Three years at a time" chip="Open" tone="open">
        {keepWhole(`${approved}, and the priority date isn't current on the newest bulletin's Final Action chart, so the H-1B can be extended three years at a time.`)}
      </Route>
    );
  }
  if (reading.state === "line-current") {
    return (
      <Route id={id} title="Three years at a time" chip="Not now" tone="muted">
        {keepWhole(`${approved}, but the priority date is current on the newest bulletin's Final Action chart. This route is for a priority date that isn't current.`)}
      </Route>
    );
  }
  const why = line === "read" ? "The newest bulletin prints no cutoff for this line." : LINE_WHY[line];
  return (
    <Route id={id} title="Three years at a time" chip={line === "reading" ? "Reading" : "If not current"} tone={line === "reading" ? "muted" : "condition"}>
      {keepWhole(`${approved}. If the priority date isn't current on the Final Action chart, the H-1B can be extended three years at a time. ${why}`)}
    </Route>
  );
}

/** The H-1B case's own days the "ends while the I-140 waits" line reads. */
type H1bDays = Parameters<typeof h1bEndsWhileI140Waits>[0];

export function Ac21Card({ caseId, today, h1b }: { caseId: string; today: string; h1b?: H1bDays }) {
  const source = useQuery(api.cases.greenCardForPerson, { id: caseId });
  // The line is read only when it can decide something: an approved I-140 with a line the case names.
  const at = source?.i140ApprovalDate ? bulletinLineOf(source) : null;
  const { line, failed } = useBulletinLine(at?.set, at?.category, at?.country);
  if (!source) return null;
  return <Ac21View source={source} line={line} failed={failed} today={today} h1b={h1b} />;
}

/** The card's drawing, given the green card case and its bulletin line as read (pure, so it can be shown apart). */
export function Ac21View({
  source,
  line,
  failed,
  today,
  h1b,
}: {
  source: NonNullable<FunctionReturnType<typeof api.cases.greenCardForPerson>>;
  line: BulletinLine | null;
  failed: boolean;
  today: string;
  h1b?: H1bDays;
}) {
  const named = !!bulletinLineOf(source) && !!casePriorityDate(source);
  const lineCurrent = named ? finalActionCurrent(source, line) : null;
  const lineState: LineState = !named ? "unnamed" : failed ? "failed" : line ? "read" : "reading";
  const reading = ac21Reading(source, today, lineCurrent);
  const gap = h1b ? h1bEndsWhileI140Waits(h1b, source, today) : null;
  const filingField = needsLaborCertification(source) ? "eta9089FilingDate" : "i140FilingDate";

  return (
    <section aria-labelledby="work-visa-ac21" className="object p-4 sm:p-6">
      <h2 id="work-visa-ac21" className={CARD_TITLE}>
        Ways past six years
      </h2>{" "}
      <p className="mt-2 text-sm text-soft">
        {/* The case names its person and employer: the privacy mask blurs them. */}
        From the green card case for <span data-private>{keepWhole(caseInSentence(source, "this person"))}</span>.{" "}
        <Link className="link inline-flex min-h-11 items-center" href={`/cases/${source._id}`}>
          Open the green card case
        </Link>
      </p>{" "}
      {gap ? (
        <div className="mt-3 border-l-4 border-data-warn pl-3" data-testid="h1b-ends-i140-waits">
          <p className="text-base">
            {keepWhole(
              gap.ended
                ? `The H-1B ended on ${fmtISODate(gap.ends)} with the I-140 still pending, and no extension filed on time is saved here. A pending I-140 doesn't extend an H-1B.`
                : `The H-1B ends on ${fmtISODate(gap.ends)} and the I-140 is still pending. A pending I-140 doesn't extend an H-1B: USCIS has to receive the extension (Form I-129) before the H-1B ends.`,
            )}
          </p>{" "}
          <Link className="link inline-flex min-h-11 items-center" href="/guides/h1b-six-year-limit-with-perm-pending#if-your-h-1b-ends-while-the-i-140-is-pending">
            {keepWhole("If an H-1B ends while the I-140 is pending")}
          </Link>
        </div>
      ) : null}{" "}
      <ul className="mt-3 space-y-4">
        <OneYear reading={reading.oneYear} caseId={source._id} filingField={filingField} />{" "}
        <ThreeYear reading={reading.threeYear} line={lineState} />
      </ul>{" "}
      <p className="mt-4 text-sm text-soft">
        {keepWhole("The rules are 8 CFR 214.2(h)(13)(iii)(D) and (E). USCIS decides each extension on that extension's petition.")}
      </p>
    </section>
  );
}
