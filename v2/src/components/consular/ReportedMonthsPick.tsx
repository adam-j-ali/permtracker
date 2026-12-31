"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { MIN_REPORTS } from "@/lib/consularReport";
import type { PostReportMonths } from "@/lib/consularReportView";
import { formatInt, formatShareOf } from "@/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";

const SHOWN = 8;

/** The consulates with the most reports over the months the reader picks. Nothing is added until a pick. */
export function ReportedMonthsPick({ months, names, today }: { months: PostReportMonths; names: Record<string, string>; today: string }) {
  const all = Object.values(months).flat();
  const first = all.map((m) => m[0]).sort()[0]!;
  const newest = today.slice(0, 7);
  const { pick, span, set } = useMonthFrame(first, newest);
  const rows = span
    ? Object.entries(months)
        .map(([post, list]) => {
          const inSpan = list.filter((m) => m[0] >= span.from && m[0] <= span.to);
          const sum = (at: 1 | 2 | 3) => inSpan.reduce((a, m) => a + m[at], 0);
          return { post, name: names[post], reports: sum(1), decided: sum(2), g221: sum(3) };
        })
        .filter((r): r is typeof r & { name: string } => Boolean(r.name) && r.reports > 0)
        .sort((a, b) => b.reports - a.reports || a.name.localeCompare(b.name))
        .slice(0, SHOWN)
    : [];
  return (
    <div className="mt-5">
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="The last 30 days, as above" label="Pick the months of visitor reports" />{" "}
      {span ? (
        <div className="mt-4" aria-live="polite">
          <p className="text-base font-bold">{`Reports ${monthSpanWords(span)}`}</p>{" "}
          {rows.length ? (
            <ol>
              {rows.map((r) => (
                <li key={r.post} className="border-b border-border py-1">
                  <IntentLink href={`/consular-posts/${r.post}#reports`} className="link inline-flex min-h-11 items-center">
                    {r.name}
                  </IntentLink>{" "}
                  <span className="block pb-1 text-sm">
                    {`${formatInt(r.reports)} reports. ${r.decided >= MIN_REPORTS ? `${formatShareOf(r.g221, r.decided)} of ${formatInt(r.decided)} results ended in 221(g).` : "Too few results for a 221(g) share."} `}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-muted-foreground">{`No consulate has a month with ${MIN_REPORTS} reports in that pick.`}</p>
          )}{" "}
          <p className="mt-2 text-sm text-muted-foreground">{`Only months with ${MIN_REPORTS} or more reports at a consulate are counted.`}</p>
        </div>
      ) : null}
    </div>
  );
}
