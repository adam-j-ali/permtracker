"use client";

import { Fragment } from "react";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { monthYear } from "@convex/lib/months";

/** One consulate's next work-visa interview, a month a row: the days (null where there's no figure) and its words. */
export interface IndiaPost {
  post: string;
  now: string;
  months: { month: string; days: number | null; words: string; href?: string }[];
}

/** India's consulates month by month, over every month held or the ones the reader picks. */
export function IndiaWaitMonths({ posts }: { posts: IndiaPost[] }) {
  const months = posts[0]?.months.map((m) => m.month) ?? [];
  const first = months[0]!;
  const newest = months[months.length - 1]!;
  const { pick, span, set } = useMonthFrame(first, newest);
  const inside = (month: string) => !span || (month >= span.from && month <= span.to);
  return (
    <>
      <div className="mb-5">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every month" label="Pick the months to show" />
      </div>{" "}
      <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {posts.map((p) => {
          const cols: Column[] = p.months
            .filter((m) => inside(m.month))
            .map((m) => {
              const label = monthYear(m.month) ?? m.month;
              return { key: m.month, value: m.days ?? 0, gap: m.days === null, label, now: m.month === newest, tip: `${label}\n${m.words}`, href: m.href };
            });
          return (
            <Fragment key={p.post}>
              <li className="object min-w-0 p-4 sm:p-5">
                <p className="font-heading text-lg font-bold">{p.post}{" "}</p>{" "}
                <p className="text-sm text-soft">Now: {p.now}{" "}</p>{" "}
                <ColumnChart
                  columns={cols}
                  label={`${p.post}: the next work-visa interview, each month`}
                  first={cols[0]!.label}
                  last={cols[cols.length - 1]!.label}
                  unit="days"
                  tone="yellow"
                  showMax={false}
                  className="mt-3"
                />
              </li>
            </Fragment>
          );
        })}
      </ul>
    </>
  );
}
