"use client";

import Link from "next/link";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";
import { shiftMonth } from "@convex/lib/months";

/** A quarter's employment-based counts: its last month (`YYYY-MM`), received, approved, denied. */
export type NationalQuarter = [endMonth: string, received: number | null, approved: number | null, denied: number | null];
/** An office's approvals and denials, two entries a quarter against the national list; null where USCIS withholds one. */
export type OfficeQuarterCounts = [office: string, href: string | null, counts: (number | null)[]];

const SHOWN = 10;

const sum = (values: (number | null)[]) => (values.some((v) => v === null) ? null : (values as number[]).reduce((a, b) => a + b, 0));

/** The quarters the reader picks, added up. Nothing is added until a pick: the page stands on its newest quarter. */
export function OfficeQuartersPick({ quarters, offices }: { quarters: NationalQuarter[]; offices: OfficeQuarterCounts[] }) {
  const first = quarters[0]![0];
  const newest = quarters[quarters.length - 1]![0];
  const { pick, span, set } = useMonthFrame(first, newest);
  const picked = span ? quarters.map((q, i) => [q, i] as const).filter(([q]) => q[0] >= span.from && q[0] <= span.to) : [];
  const total = (at: 1 | 2 | 3) => sum(picked.map(([q]) => q[at]));
  const [received, approved, denied] = [total(1), total(2), total(3)];
  const ranked = offices
    .map(([office, href, counts]) => ({
      office,
      href,
      approved: sum(picked.map(([, i]) => counts[i * 2] ?? null)),
      denied: sum(picked.map(([, i]) => counts[i * 2 + 1] ?? null)),
    }))
    .filter((o): o is typeof o & { approved: number; denied: number } => o.approved !== null && o.denied !== null);
  const left = offices.length - ranked.length;
  const n = (v: number | null) => (v === null ? "a withheld number of" : formatInt(v));
  return (
    <div className="mt-6">
      <h3 className="mb-3 font-heading text-lg font-bold">Add up more than one quarter</h3>{" "}
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="The newest quarter, as above" label="Pick the quarters to add up" />{" "}
      {span ? (
        <div className="mt-4 border-2 border-border bg-card p-4" aria-live="polite">
          {picked.length === 0 ? (
            <p>USCIS&apos;s file ends no quarter in those months. Pick others.</p>
          ) : (
            <>
              <p className="text-lg leading-relaxed">
                <KeepWhole>
                  {`In the ${picked.length === 1 ? "quarter" : `${picked.length} quarters`} ${monthSpanWords({ from: shiftMonth(picked[0]![0][0], -2), to: picked[picked.length - 1]![0][0] })}, USCIS received ${n(received)} employment-based I-485s, approved ${n(approved)} and denied ${n(denied)}.`}
                </KeepWhole>
              </p>{" "}
              <p className="mt-3 text-base font-bold">The offices that approved the most</p>{" "}
              <ol className="mt-1 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {ranked
                  .sort((a, b) => b.approved - a.approved)
                  .slice(0, SHOWN)
                  .map((o) => (
                    <li key={o.office} className="border-b border-border py-2">
                      {o.href ? (
                        <Link href={o.href} className="link inline-flex min-h-11 items-center">
                          {o.office}
                        </Link>
                      ) : (
                        <span className="font-bold">{o.office}</span>
                      )}{" "}
                      <span className="block pb-1 font-mono tabular-nums">{`${formatInt(o.approved)} approved, ${formatInt(o.denied)} denied`}</span>{" "}
                    </li>
                  ))}
              </ol>
              {left > 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  {`${formatInt(left)} ${left === 1 ? "office is" : "offices are"} left out: USCIS didn't publish every count for those quarters.`}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
