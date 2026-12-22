"use client";

import { WorkVisasView } from "@/components/consular/WorkVisasView";
import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import type { PostNiv } from "@/lib/db/nivIssuances";

/** The months counted until a reader picks others. */
const STANDING = 12;

/** A consulate's work visas over the months the reader picks, out of the months held for the page. */
export function WorkVisasPick({ data, name, className }: { data: PostNiv; name: string; className?: string }) {
  const first = data.months[0]!;
  const newest = data.months.at(-1)!;
  const { pick, span, set } = useMonthFrame(first, newest);
  const inSpan = span ? data.months.filter((m) => m >= span.from && m <= span.to) : [];
  const months = inSpan.length ? inSpan : data.months.slice(-STANDING);
  const shown = new Set(months);
  return (
    <WorkVisasView
      data={{ months, held: data.held.filter((m) => shown.has(m)), byMonth: data.byMonth }}
      name={name}
      className={className}
      newestPosted={newest}
      controls={
        <div className="mt-4">
          <MonthFrameBoxes
            pick={pick ?? { kind: "last", months: STANDING }}
            set={(next) => set(next?.kind === "last" && next.months === STANDING ? null : next)}
            first={first}
            newest={newest}
            label="Pick the months of work visas"
          />
        </div>
      }
    />
  );
}
