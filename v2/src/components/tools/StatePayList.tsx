"use client";

import { useEffect, useState } from "react";

import { PayBars } from "@/components/data/PayBars";
import { ChoiceRow } from "@/components/ui/choice-row";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { formatInt } from "@/lib/format";
import { stateName } from "@/lib/usStateNames";
import { payRange, payTip, type Ladder } from "@/lib/wageLadder";

// A phone shows eight bars, a wider screen sixteen (a job's page holds sixteen states).
const SIZES = { wide: 16, narrow: 8, options: [8, 16, 30, 60] } as const;
/** The first line names a lowest and a highest state only from this many cases each: under it a handful of filings decides. */
const NAMED_MIN = 100;

/**
 * What each state pays, one bar a state, by most cases or by highest pay. With `onPick` it's the list beside a state
 * map: a state picked on either is marked on both, and the list turns to the page that holds it.
 */
export function StatePayList({
  states,
  unit,
  picked = null,
  onPick,
}: {
  /** One row a state, keyed by its two letters; a row without a middle wage isn't drawn. */
  states: readonly Ladder[];
  /** What the counts count: "certified cases". */
  unit: string;
  picked?: string | null;
  onPick?: (state: string) => void;
}) {
  const [by, setBy] = useState<"cases" | "pay">("cases");
  const drawn = states
    .filter((s) => s.p50 !== null)
    .map((s) => ({ ...s, label: stateName(s.key) }))
    .sort((a, b) => (by === "pay" ? (b.p50 as number) - (a.p50 as number) : 0) || b.count - a.count);
  const paged = usePagedRows(drawn, SIZES);
  const { perPage, setPage } = paged;
  const at = picked ? drawn.findIndex((s) => s.key === picked) : -1;
  useEffect(() => {
    if (at >= 0) setPage(Math.floor(at / perPage) + 1);
    // Only a new pick (or a new order under it) turns the page: the pager stays the reader's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, at, perPage]);
  if (drawn.length === 0) return null;
  const sure = drawn.filter((s) => s.count >= NAMED_MIN);
  return (
    <div className="max-w-3xl">
      <p className="text-base font-semibold" data-answer="">{payRange(sure.length ? sure : drawn, "in")}</p>{" "}
      <p className="mt-1 text-sm text-soft">Half of a state&apos;s cases pay more than its bar, half less.</p>{" "}
      {drawn.length > 2 ? (
        <ChoiceRow
          className="mt-4"
          label="Order"
          options={[
            { value: "cases", label: "Most cases" },
            { value: "pay", label: "Highest pay" },
          ]}
          value={by}
          onChange={(v) => {
            setBy(v);
            setPage(1);
          }}
        />
      ) : null}{" "}
      <PayBars
        className="mt-4"
        label={`Middle wage by state, page ${paged.page} of ${paged.pageCount}`}
        most={Math.max(...drawn.map((s) => s.p50 as number))}
        picked={picked}
        onPick={onPick}
        rows={paged.shown.map((s) => ({ key: s.key, label: s.label, note: `${formatInt(s.count)} cases`, pay: s.p50 as number, tip: payTip(s, unit) }))}
      />{" "}
      <Pagination
        className="mt-3"
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
        total={drawn.length}
        perPage={paged.per.per}
        per={paged.per}
        noun="states"
        label="State pay pages"
      />
    </div>
  );
}
