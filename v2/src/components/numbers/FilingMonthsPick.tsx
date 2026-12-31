"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { addFilingMonths } from "@/lib/byTheNumbers";
import { unpackFilingMonths, type PackedFilingMonths } from "@/lib/filingMonthsPack";
import { formatInt } from "@/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";

/**
 * The new filings, jobs, employers and employers new to PERM of the whole months a reader picks, from the counts
 * stored a month at a time. Nothing is added until a pick: the 30-day figures above stand.
 */
export function FilingMonthsPick({ data }: { data: PackedFilingMonths }) {
  const first = data.months[0]![0];
  const newest = data.months[data.months.length - 1]![0];
  const { pick, span, set } = useMonthFrame(first, newest);
  const months = span ? unpackFilingMonths(data).filter((m) => m.month >= span.from && m.month <= span.to) : [];
  const sum = addFilingMonths(months);
  const many = months.length > 1;
  const lists = [
    { title: "Job titles", rows: sum.titles.map(([label, n]) => ({ key: label, label, href: null as string | null, n })) },
    { title: "Employers", rows: sum.employers.map(([slug, name, n]) => ({ key: slug, label: name, href: `/perm-employers/${slug}`, n })) },
  ];
  return (
    <div className="mt-8">
      <h3 className="mb-3 font-heading text-lg font-bold">Pick months of new filings</h3>{" "}
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="The last 30 days, as above" label="Pick the months of new filings" />{" "}
      {span ? (
        <div className="mt-4 border-2 border-border bg-card p-4" aria-live="polite">
          {months.length === 0 ? (
            <p>Nothing is counted for those months. Pick others.</p>
          ) : (
            <>
              <p className="text-lg leading-relaxed">
                <KeepWhole>
                  {`${formatInt(sum.filed)} PERM cases were filed ${monthSpanWords({ from: months[0]!.month, to: months[months.length - 1]!.month })}, and ${formatInt(sum.newEmployers)} employers filed their first one.${months[months.length - 1]!.month === newest ? " The newest month can still grow." : ""}`}
                </KeepWhole>
              </p>{" "}
              <div className="mt-3 grid grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0">
                {lists.map((list) => (
                  <div key={list.title}>
                    <h4 className="font-bold">{list.title}</h4>{" "}
                    {list.rows.length ? (
                      <ol>
                        {list.rows.map((r) => (
                          <li key={r.key} className="flex items-center justify-between gap-3 border-b border-border py-1">
                            {r.href ? (
                              <IntentLink href={r.href} className="link inline-flex min-h-11 items-center">
                                {keepWhole(r.label)}
                              </IntentLink>
                            ) : (
                              <span className="py-2">{keepWhole(r.label)}</span>
                            )}{" "}
                            <span className="font-mono tabular-nums">{formatInt(r.n)}</span>{" "}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-muted-foreground">No name is in every picked month&apos;s list.</p>
                    )}
                  </div>
                ))}
              </div>
              {many ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  The lists rank the names among the 50 most filed in every one of those months. A name missing from one
                  month&apos;s 50 is left out, so it can be busier than one shown.
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
