"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";

/** A month's H-1B decisions, how many of them had a request for evidence, and how many of those were approved. */
export type RfeMonthCounts = [month: string, decided: number, rfe: number, approvedAfter: number];

const share = (part: number, of: number) => `${Math.round((part / of) * 1000) / 10}%`;

/** The share of decisions with an RFE in the months the reader picks, above the month-by-month columns. */
export function RfeByMonthAnswer({ months }: { months: RfeMonthCounts[] }) {
  const first = months[0]![0];
  const newest = months[months.length - 1]![0];
  const { pick, span, set } = useMonthFrame(first, newest);
  // The newest 12 months until something is picked.
  const from = span?.from ?? months[Math.max(0, months.length - 12)]![0];
  const to = span?.to ?? newest;
  const counted = months.filter(([m]) => m >= from && m <= to);
  const decided = counted.reduce((a, m) => a + m[1], 0);
  const rfe = counted.reduce((a, m) => a + m[2], 0);
  const approved = counted.reduce((a, m) => a + m[3], 0);
  const words = counted.length ? monthSpanWords({ from: counted[0]![0], to: counted[counted.length - 1]![0] }) : monthSpanWords({ from, to });
  return (
    <>
      <p className="mb-4 text-lg leading-relaxed" aria-live="polite">
        <KeepWhole>
          {decided === 0
            ? `USCIS's files hold no H-1B decisions ${words}.`
            : `${share(rfe, decided)} of the ${formatInt(decided)} H-1B petitions USCIS decided ${words} had a request for evidence${rfe ? `, and ${share(approved, rfe)} of those were approved` : ""}.`}
        </KeepWhole>
      </p>{" "}
      <div className="mb-5">
        <MonthFrameBoxes
          pick={pick ?? { kind: "last", months: 12 }}
          set={(next) => set(next?.kind === "last" && next.months === 12 ? null : next)}
          first={first}
          newest={newest}
          label="Pick the months of H-1B decisions"
        />
      </div>
    </>
  );
}
