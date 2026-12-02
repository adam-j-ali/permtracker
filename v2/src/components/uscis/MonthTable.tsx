"use client";

import { useState } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { Pager } from "@/components/ui/pager";
import { ScrollBox } from "@/components/ui/scroll-box";
import { unpackLine, type PackedLine } from "@/lib/uscisMonthBars";

const PER_PAGE = 12;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const int = (n: number) => n.toLocaleString("en-US");
const label = (m: string) =>
  new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * The sample's shares by the month each online case was filed, one form at a time, a year to a page: approved,
 * denied or closed, still waiting, with a bar, the cases behind it, and the approved share's 95% margin for a month
 * the sample drew from (a month it checked number by number is a count, with no margin).
 *
 * The form is its own picker's, or the board's (`form`), when the board's months section picks one form for its bars,
 * its blocks and this table together (the board keys the table by form, so a new form opens on its first page).
 */
export function MonthTable({ series, form: picked }: { series: { form: string; rows: readonly PackedLine[] }[]; form?: string }) {
  const [own, setOwn] = useState(series[0]?.form ?? "");
  const [page, setPage] = useState(1);
  const form = picked ?? own;
  const packed = series.find((x) => x.form === form) ?? series[0];
  if (!packed) return null;
  const s = { form: packed.form, rows: packed.rows.map(unpackLine) };
  const pages = Math.max(1, Math.ceil(s.rows.length / PER_PAGE));
  const at = Math.min(page, pages);
  const shown = s.rows.slice((at - 1) * PER_PAGE, at * PER_PAGE);
  return (
    <div>
      {picked === undefined ? (
        <ChoiceRow
          label="Form"
          options={series.map((x) => ({ value: x.form, label: x.form }))}
          value={s.form}
          onChange={(v) => {
            setOwn(v);
            setPage(1);
          }}
        />
      ) : null}{" "}
      <ScrollBox className="mt-4" label={`${s.form} cases by the month they were filed`}>
        <table className="w-full min-w-[620px] border-2 border-border text-left text-base">
          <thead className="bg-tint">
            <tr>
              <th scope="col" className="px-4 py-2">Filed in{" "}</th>
              <th scope="col" className="px-4 py-2 text-right">Cases{" "}</th>
              <th scope="col" className="px-4 py-2 text-right">Approved{" "}</th>
              <th scope="col" className="px-4 py-2 text-right">Denied or closed{" "}</th>
              <th scope="col" className="px-4 py-2 text-right">Still waiting{" "}</th>
              <th scope="col" className="w-48 px-4 py-2">
                <span className="sr-only">The shares as a bar</span>
              {" "}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.month} className="border-t-2 border-border">
                <th scope="row" className="px-4 py-2 font-bold">{label(r.month)}{" "}</th>
                <td className="px-4 py-2 text-right tabular-nums">{int(r.counted)}{" "}</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  <b>{pct(r.approved)}</b>
                  {r.full ? null : (
                    <>
                      {" "}
                      <span className="text-sm text-muted-foreground">({pct(r.low)} to {pct(r.high)})</span>
                    </>
                  )}
                {" "}</td>
                <td className="px-4 py-2 text-right tabular-nums">{pct(r.closed)}{" "}</td>
                <td className="px-4 py-2 text-right tabular-nums">{pct(r.waiting)}{" "}</td>
                <td className="px-4 py-2" aria-hidden="true">
                  <span className="flex h-3 w-full overflow-hidden border border-border">
                    <span className="block h-full bg-chart-green" style={{ width: `${r.approved * 100}%` }} />
                    <span className="block h-full bg-chart-red" style={{ width: `${r.closed * 100}%` }} />
                    <span className="block h-full bg-chart-yellow" style={{ width: `${r.waiting * 100}%` }} />
                  </span>
                {" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      {pages > 1 ? (
        <Pager
          className="mt-3"
          page={at}
          hasPrevious={at > 1}
          hasNext={at < pages}
          onPrevious={() => setPage(at - 1)}
          onNext={() => setPage(at + 1)}
          noun="page"
          id="month-pages"
          buttonClassName={choiceVariants()}
        >
          <p className="text-sm text-muted-foreground">{`${pages} pages, a year to a page`}</p>
        </Pager>
      ) : null}{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {keepWhole(`${s.form}: `)}
        {int(s.rows.reduce((n, r) => n + r.counted, 0))} cases across {s.rows.length} months, each counted at its newest status.
        {s.rows.some((r) => r.full) ? " A month we checked number by number is a count, with no margin." : ""}
      </p>
    </div>
  );
}
