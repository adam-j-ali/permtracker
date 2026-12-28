"use client";

import { useState } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { keepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { unpackLine, type PackedLine } from "@/lib/uscisMonthBars";
import { formatInt, formatWholeShare } from "@/lib/format";

// A year to a page by default, on any screen.
const MONTHS_A_PAGE = 12;
const label = (m: string) =>
  new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * The sample's shares by the month each case with an IOE number was filed, one form at a time, a year to a page: approved,
 * denied or closed, still waiting, with a bar, the cases behind it, and the approved share's 95% margin for a month
 * the sample drew from (a month it checked number by number is a count, with no margin).
 *
 * The form is its own picker's, or the board's (`form`), when the board's months section picks one form for its bars,
 * its blocks and this table together (the board keys the table by form, so a new form opens on its first page).
 */
export function MonthTable({ series, form: picked }: { series: { form: string; rows: readonly PackedLine[] }[]; form?: string }) {
  const [own, setOwn] = useState(series[0]?.form ?? "");
  const form = picked ?? own;
  const packed = series.find((x) => x.form === form) ?? series[0];
  const rows = packed ? packed.rows.map(unpackLine) : [];
  if (!packed) return null;
  const s = { form: packed.form, rows };
  return (
    <div>
      {picked === undefined ? (
        <ChoiceRow
          label="Form"
          options={series.map((x) => ({ value: x.form, label: x.form }))}
          value={s.form}
          onChange={(v) => {
            setOwn(v);
          }}
        />
      ) : null}{" "}
      <PagedTable
        key={s.form}
        label={`${s.form} cases by the month they were filed`}
        className="mt-4"
        tableClassName="w-full border-2 border-border sm:min-w-[620px] text-left text-base"
        headClassName="bg-tint"
        noun="months"
        perPage={MONTHS_A_PAGE}
        phonePerPage={MONTHS_A_PAGE}
        columns={[
          { label: "Filed in", className: "px-4 py-2 max-sm:px-2", keys: s.rows.map((r) => r.month), date: true, descending: true },
          { label: "Cases", className: "px-4 py-2 text-right", keys: s.rows.map((r) => r.counted), descending: true, fold: true },
          { label: "Approved", className: "px-4 py-2 max-sm:px-2 text-right", keys: s.rows.map((r) => r.approved), descending: true },
          { label: "Denied or closed", className: "px-4 py-2 text-right", keys: s.rows.map((r) => r.closed), descending: true, fold: true },
          { label: "Still waiting", className: "px-4 py-2 max-sm:px-2 text-right", keys: s.rows.map((r) => r.waiting), descending: true },
          { label: <span className="sr-only">The shares as a bar</span>, className: "w-48 px-4 py-2 max-sm:hidden" },
        ]}
        rows={s.rows.map((r) => (
              <tr key={r.month} className="border-t-2 border-border max-sm:[&>td]:align-top">
                <th scope="row" className="px-4 py-2 max-sm:px-2 font-bold max-sm:align-top min-[360px]:max-sm:w-1/2">
                  {label(r.month)}{" "}
                  <FoldedFigures
                    wrap
                    className="font-normal"
                    items={[
                      { key: "counted", label: "Cases", value: formatInt(r.counted) },
                      { key: "closed", label: "Denied or closed", value: formatWholeShare(r.closed) },
                      { key: "margin", label: "Approved, margin", value: r.full ? null : `${formatWholeShare(r.low)} to ${formatWholeShare(r.high)}` },
                    ]}
                  />
                </th>
                <td className="px-4 py-2 text-right tabular-nums max-sm:hidden">{formatInt(r.counted)}{" "}</td>
                <td className="px-4 py-2 max-sm:px-2 text-right tabular-nums">
                  <b>{formatWholeShare(r.approved)}</b>
                  {r.full ? null : (
                    <>
                      {" "}
                      <span className="text-sm text-muted-foreground max-sm:hidden">({formatWholeShare(r.low)} to {formatWholeShare(r.high)})</span>
                    </>
                  )}
                {" "}</td>
                <td className="px-4 py-2 text-right tabular-nums max-sm:hidden">{formatWholeShare(r.closed)}{" "}</td>
                <td className="px-4 py-2 max-sm:px-2 text-right tabular-nums">{formatWholeShare(r.waiting)}{" "}</td>
                <td className="px-4 py-2 max-sm:hidden" aria-hidden="true">
                  <span className="flex h-3 w-full overflow-hidden border border-border">
                    <span className="block h-full bg-chart-green" style={{ width: `${r.approved * 100}%` }} />
                    <span className="block h-full bg-chart-red" style={{ width: `${r.closed * 100}%` }} />
                    <span className="block h-full bg-chart-yellow" style={{ width: `${r.waiting * 100}%` }} />
                  </span>
                {" "}</td>
              </tr>
            ))}
      />{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {keepWhole(`${s.form}: `)}
        {formatInt(s.rows.reduce((n, r) => n + r.counted, 0))} cases across {s.rows.length} months, each counted at its newest status.
        {s.rows.some((r) => r.full) ? " A month we checked number by number is a count, with no margin." : ""}
      </p>
    </div>
  );
}
