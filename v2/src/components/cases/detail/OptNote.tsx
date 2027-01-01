"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { longDate } from "@convex/lib/months";
import { CAP_GAP_PAGE, capGapLines, capGapOf, firstOptDays, H1B_LOTTERY_PAGE, optClockLines, optDaysBefore } from "@convex/lib/optRoad";
import { newJobPlanDue, stemReportsOf } from "@convex/lib/perm/deadlines/optDeadlines";
import { STEM_REPORT_LABELS } from "@convex/lib/stemReports";
import { Button } from "@/components/ui/button";
import { visaCaseOf } from "@/lib/myCase/roadCase";
import { plainError } from "@/lib/caseWriteErrors";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useReaderDay } from "@/components/app/FirstReads";
import { cn } from "@/lib/utils";
import { SavedFactAsk } from "./SavedFactAsk";

/** The OPT clock's sentences (convex/lib/optRoad.ts optClockLines), the first one stronger. Nothing without them. */
export function OptClockLines({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const lines = optClockLines(caseData, useReaderDay(), (d) => longDate(d) ?? d);
  if (lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}
    </div>
  );
}

const dayWords = (d: string) => longDate(d) ?? d;

/**
 * The cap-gap (8 CFR 214.2(f)(5)(vi)(A), as convex/lib/optRoad.ts quotes it), and where to go next: the day it carries
 * this OPT to when the person keeps their own H-1B beside it, else the rule in one sentence; then the cap-gap and OPT
 * days calculator, the H-1B lottery's odds, and that H-1B.
 */
export function OptCapGapNote({
  caseData,
  visa,
  className,
}: {
  caseData: Record<string, unknown>;
  visa?: (Record<string, unknown> & { _id: string }) | null;
  className?: string;
}): ReactNode {
  const today = useReaderDay();
  const gap = capGapOf(caseData, visa, today);
  const links: { href: string; words: string }[] = [
    ...(visa ? [{ href: `/cases/${visa._id}`, words: "Your H-1B" }] : []),
    { href: CAP_GAP_PAGE, words: "Cap-gap and OPT days" },
    { href: H1B_LOTTERY_PAGE, words: "H-1B lottery odds" },
  ];
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {gap ? (
        capGapLines(gap, dayWords).map((line, i) => (
          <p key={line} className={i === 0 ? "font-semibold" : undefined}>
            <KeepWhole>{line}</KeepWhole>
          </p>
        ))
      ) : (
        <p>
          <KeepWhole>
            An H-1B cap petition filed on time to change your status can carry your OPT past the end date, to April 1 of the
            H-1B&apos;s fiscal year or the H-1B&apos;s start date if that comes first. That&apos;s the cap-gap.
          </KeepWhole>
        </p>
      )}{" "}
      <ul className="flex flex-wrap gap-x-6">
        {links.map((l) => (
          <li key={l.href}>
            {" "}
            <Link href={l.href} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
              <KeepWhole>{l.words}</KeepWhole> <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>{" "}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A STEM extension's reports with the day each is due (convex/lib/perm/deadlines/optDeadlines.ts stemReportsOf), done
 * once the case says so, and the I-983 a new employer needs. Nothing on post-completion OPT, or without the card's days.
 */
export function StemReportsNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const reports = stemReportsOf(caseData);
  const today = useReaderDay();
  const plan = newJobPlanDue(caseData);
  if (reports.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      <p className="font-semibold">Your reports to your school (DSO)</p>{" "}
      <ul className="divide-y-2 divide-border border-y-2 border-border">
        {reports.map((r) => (
          <li key={r.field} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <span>{STEM_REPORT_LABELS[r.field]}</span>{" "}
            <span className={cn(!r.doneOn && r.dueBy < today ? "text-data-warn-ink" : "text-muted-foreground")}>
              {r.doneOn ? `Done ${dayWords(r.doneOn)}` : r.dueBy < today ? `Was due ${dayWords(r.dueBy)}` : `Due by ${dayWords(r.dueBy)}`}
            </span>
          </li>
        ))}
      </ul>{" "}
      {plan ? (
        <p>
          <KeepWhole>
            {`Your new job needs a new Form I-983. ${plan < today ? "It was" : "It's"} due to your school by ${dayWords(plan)}, 10 days after you started.`}
          </KeepWhole>
        </p>
      ) : (
        <p>
          <KeepWhole>If you change employers, your new job&apos;s Form I-983 is due to your school within 10 days of your first day.</KeepWhole>
        </p>
      )}
    </div>
  );
}

/**
 * On a STEM extension with the first OPT's days not in yet, those days as the person's own first OPT case counts them,
 * and a button that adds them to this case's 150. Nothing when that case isn't kept: the days are typed instead.
 */
function FirstOptDays({ caseData, cases }: { caseData: Record<string, unknown>; cases: readonly Record<string, unknown>[] }): ReactNode {
  const update = useMutation(api.cases.update);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const first = optDaysBefore(caseData) === null ? firstOptDays(caseData, cases) : null;
  if (!first) return null;
  const words = `${first.used} ${first.used === 1 ? "day" : "days"}`;
  return (
    <div className="space-y-2 text-base leading-relaxed">
      <p>{`Your first OPT case shows ${words} without a job. They count toward the 150.`}</p>{" "}
      <Button
        variant="outline"
        className="min-h-11"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setNote(null);
          try {
            await update({ id: caseData._id as Id<"cases">, optUnemploymentDaysBefore: String(first.used) });
          } catch (e) {
            setNote(plainError(e, "That couldn't be saved just now. Try again in a minute."));
          }
          setBusy(false);
        }}
      >
        {`Count ${first.used === 1 ? "that day" : `those ${first.used} days`}`}
      </Button>{" "}
      <p role="status" className={note ? "text-data-warn-ink" : "sr-only"}>
        {note}
      </p>
    </div>
  );
}

/**
 * Under an OPT road's period: the unemployment days used and left, the day it ends, a STEM extension's reports, and the
 * cap-gap with the person's own H-1B. A spouse's or child's OPT never reads the person's own H-1B or first OPT.
 */
export function OptPeriodNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const cases = useQuery(api.cases.list, {}) as (Record<string, unknown> & { _id: string; _creationTime: number })[] | undefined;
  const others = (cases ?? []).filter((c) => c._id !== caseData._id && c.isSample !== true && !c.duplicateOf);
  const samePerson = others.filter((c) => (c.householdRole ?? null) === (caseData.householdRole ?? null) && c.householdRole !== "child");
  return (
    <div className={cn("space-y-3", className)}>
      <OptClockLines caseData={caseData} />{" "}
      <FirstOptDays caseData={caseData} cases={samePerson} />{" "}
      <StemReportsNote caseData={caseData} />{" "}
      <OptCapGapNote caseData={caseData} visa={caseData.householdRole ? null : visaCaseOf(others)} />{" "}
      <SavedFactAsk uses={["opt"]} />
    </div>
  );
}
