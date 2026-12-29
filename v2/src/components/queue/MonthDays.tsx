import { Fragment } from "react";

import type { DayTally } from "@/lib/filingDay";
import { dayHref } from "@/lib/filingsByDay";
import { formatCompact, formatInt } from "@/lib/format";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { MONTH_NAMES, WEEKDAY_NAMES } from "@convex/lib/months";
import { IntentLink } from "@/components/ui/intent-link";
import { LinkPending } from "@/components/ui/pending-link";

/**
 * A filing month as a calendar: each day shows how many of its cases DOL hasn't decided, over a bar splitting the day's
 * cases by where they stand in the site's one status code, and opens the day's cases. Weeks start on Monday, as DOL's
 * working week does. A day with nothing filed, or one still to come, isn't a link. Wage requests are held by day as
 * filed and waiting only, so their bar splits into waiting and closed (issued, denied, withdrawn or returned).
 * A month DOL has finished has nothing waiting to show, so each day shows how many were filed on it.
 */
const PARTS = [
  { key: "waiting", word: "Waiting", fill: CASE_STATUS_MARK.wait },
  { key: "certified", word: "Certified", fill: CASE_STATUS_MARK.good },
  { key: "denied", word: "Denied", fill: CASE_STATUS_MARK.bad },
  { key: "withdrawn", word: "Withdrawn", fill: CASE_STATUS_MARK.withdrawn },
] as const;

const WAGE_PARTS = [
  PARTS[0],
  { key: "decided", word: "Closed", fill: "bg-data-info" },
] as const;

/** One day of wage requests: filed, and how many of them DOL still has. */
export interface WageDayTally {
  filed: number;
  waiting: number;
  decided: number;
}

const MONDAY_FIRST = [...WEEKDAY_NAMES.slice(1), WEEKDAY_NAMES[0]];

const CELL = "flex h-full min-h-14 flex-col justify-between p-1 sm:p-1.5";

type MonthDaysProps = { month: string; today: string } & (
  | { program?: "perm"; days: Readonly<Record<string, DayTally>> }
  | { program: "pwd"; days: Readonly<Record<string, WageDayTally>> }
);

export function MonthDays({ month, days, today, program = "perm" }: MonthDaysProps) {
  const parts: readonly { key: string; word: string; fill: string }[] = program === "pwd" ? WAGE_PARTS : PARTS;
  const [y, m] = month.split("-").map(Number) as [number, number];
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Blank cells before the 1st, so it lands under its weekday.
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const finished = Object.values(days).every((d) => d.waiting === 0);
  // A finished month of wage requests would draw every bar one whole colour.
  const split = !(finished && program === "pwd");
  const nouns = program === "pwd" ? "requests" : "cases";
  return (
    <div>
      <p className="mb-4 text-base leading-relaxed">
        {finished
          ? `Each day shows how many ${nouns} were filed on it. Open a day to see them.`
          : `Each day shows how many of its ${nouns} DOL hasn't decided yet. Open a day to see every one filed on it.`}
      </p>{" "}
      <div aria-hidden="true" className="grid grid-cols-7 gap-0.5 text-center text-sm text-soft sm:gap-1">
        {MONDAY_FIRST.map((d) => (
          <Fragment key={d}>
            <span>{d.slice(0, 3)}</span>{" "}
          </Fragment>
        ))}
      </div>{" "}
      <ol className="mt-1 grid grid-cols-7 gap-0.5 sm:gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <li key={`blank-${i}`} aria-hidden="true" />
        ))}
        {Array.from({ length }, (_, i) => {
          const dd = String(i + 1).padStart(2, "0");
          const iso = `${month}-${dd}`;
          const t: Record<string, number> = { filed: 0, waiting: 0, certified: 0, denied: 0, withdrawn: 0, decided: 0, ...days[iso] };
          const shown = finished ? t.filed! : t.waiting!;
          const inner = (
            <>
              <span className="text-sm font-semibold tabular-nums">{i + 1}</span>{" "}
              {/* A phone's cell is too narrow for "1,094". */}
              {shown > 0 ? (
                <span className="whitespace-nowrap font-mono text-sm tabular-nums">
                  <span className="sm:hidden">{formatCompact(shown)}</span>{" "}
                  <span className="hidden sm:inline">{formatInt(shown)}</span>
                </span>
              ) : null}
            </>
          );
          /*
            A link is named by its own words, never an aria-label, and the name holds the day number shown on
            the cell (WCAG 2.5.3). The sentence a screen reader needs comes first; the day number and the short
            figure a phone shows are for the eye; the exact figure is in the name at every width.
          */
          const linked = (
            <>
              <span className="sr-only">{`${MONTH_NAMES[m - 1]} ${i + 1}, ${y}: ${formatInt(t.filed!)} filed,`}</span>{" "}
              <span aria-hidden="true" className="text-sm font-semibold tabular-nums">{i + 1}</span>{" "}
              <span className="whitespace-nowrap font-mono text-sm tabular-nums">
                {finished ? (
                  <>
                    <span className="sm:hidden" aria-hidden="true">{formatCompact(shown)}</span>{" "}
                    <span className="hidden sm:inline" aria-hidden="true">{formatInt(shown)}</span>{" "}
                    <span className="sr-only">0</span>
                  </>
                ) : t.waiting! > 0 ? (
                  <>
                    <span className="sm:hidden" aria-hidden="true">{formatCompact(t.waiting!)}</span>{" "}
                    <span className="sr-only sm:not-sr-only">{formatInt(t.waiting!)}</span>
                  </>
                ) : (
                  <span className="sr-only">0</span>
                )}
                <span className="sr-only">
                  {program === "pwd"
                    ? ` still waiting at DOL, ${formatInt(t.decided!)} closed. Open the day's requests`
                    : ` still waiting at DOL, ${formatInt(t.certified!)} certified, ${formatInt(t.denied!)} denied, ${formatInt(t.withdrawn!)} withdrawn. Open the day's cases`}
                </span>
              </span>{" "}
              {split ? (
                <span aria-hidden="true" className="flex h-2 overflow-hidden border border-foreground/60 bg-background">
                  {parts.map((p) => (t[p.key]! > 0 ? <span key={p.key} className={p.fill} style={{ width: `${(t[p.key]! / t.filed!) * 100}%` }} /> : null))}
                </span>
              ) : null}
            </>
          );
          return (
            <li key={iso}>
              {t.filed! > 0 && iso <= today ? (
                <IntentLink
                  href={dayHref(iso, program)}
                  className={cn(
                    CELL,
                    "bg-tint hover:outline-2 hover:outline-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
                  )}
                >
                  {linked}
                  <LinkPending />
                </IntentLink>
              ) : (
                <span className={cn(CELL, "text-soft")}>{inner}</span>
              )}{" "}
            </li>
          );
        })}
      </ol>{" "}
      {split ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-soft">
          <span>{`The bar splits each day's ${nouns}:`}</span>{" "}
          {parts.map((p) => (
            <Fragment key={p.key}>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={cn("size-3 border border-border", p.fill)} />
                {p.word}
              </span>{" "}
            </Fragment>
          ))}
        </p>
      ) : null}
    </div>
  );
}
