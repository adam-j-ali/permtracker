"use client";

import { useRef, useState } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { FIELD_BOX } from "@/lib/fieldBox";
import { Input } from "@/components/ui/input";
import { Pagination, sizesWithPhone, useNarrowScreen, usePagedRows } from "@/components/ui/pagination";
import { BlockLinkList } from "@/components/uscis/BlockLinkList";
import { monthYear } from "@convex/lib/months";

/**
 * One block a reader can find: its name, the words beside it, the forms it holds (with a space between each), and the
 * first and last month its cases were received ("" where it isn't dated).
 */
export type FinderRow = readonly [block: string, meta: string, forms: string, from: string, to: string];

const ANY = "all";
const ONLINE = "IOE";
/** A block list's short page: a phone's screen, and two on a computer. */
const PER_PAGE = 12;
const PHONE_PER_PAGE = 8;

/** The receipt's first three letters: IOE for an online block, else the service center's. */
const centerOf = (block: string) => block.slice(0, 3);

/** Every block with cases, found by name, form, center or filing month, a short page at a time. */
export function BlockFinder({ rows, forms }: { rows: readonly FinderRow[]; forms: readonly string[] }) {
  const [text, setText] = useState("");
  const [form, setForm] = useState(ANY);
  const [center, setCenter] = useState(ANY);
  const [month, setMonth] = useState(ANY);
  const top = useRef<HTMLDivElement>(null);
  const centers = [...new Set(rows.map((r) => centerOf(r[0])))].sort((a, b) => Number(b === ONLINE) - Number(a === ONLINE) || a.localeCompare(b));
  const months = [...new Set(rows.flatMap((r) => [r[3], r[4]]).filter(Boolean))].sort().reverse();
  const needle = text.replace(/\s+/g, "").toUpperCase();
  const found = rows.filter(
    ([block, , held, from, to]) =>
      block.startsWith(needle) &&
      (form === ANY || held.split(" ").includes(form)) &&
      (center === ANY || centerOf(block) === center) &&
      (month === ANY || (from !== "" && from <= month && to >= month)),
  );
  const narrow = useNarrowScreen();
  const pg = usePagedRows(found, { wide: PER_PAGE, narrow: PHONE_PER_PAGE, options: sizesWithPhone(PHONE_PER_PAGE, narrow) });
  const from = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    pg.setPage(1);
  };
  return (
    <div ref={top} className="mt-4 scroll-mt-24">
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Block name
          <Input value={text} onChange={(e) => from(setText)(e.target.value)} placeholder="IOE09366" maxLength={20} autoComplete="off" spellCheck={false} className="mt-1.5 font-mono text-base" />
        </label>{" "}
        <label className="text-sm font-semibold">
          Filed in
          <select value={month} onChange={(e) => from(setMonth)(e.target.value)} className={`mt-1.5 w-full ${FIELD_BOX}`}>
            <option value={ANY}>Any month</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthYear(m)}
              </option>
            ))}
          </select>
        </label>
      </div>{" "}
      <ChoiceRow className="mt-4" label="Form" options={[{ value: ANY, label: "Any" }, ...forms.map((f) => ({ value: f, label: f }))]} value={form} onChange={from(setForm)} />{" "}
      <ChoiceRow className="mt-4" label="Starts with" options={[{ value: ANY, label: "Any" }, ...centers.map((c) => ({ value: c, label: c }))]} value={center} onChange={from(setCenter)} />{" "}
      {found.length === 0 ? (
        <p role="status" className="mt-4 text-base">No block matches these. Change a filter.</p>
      ) : (
        <BlockLinkList id="found-blocks" metaRight={center !== ANY && center !== ONLINE} rows={pg.shown.map(([block, meta]) => [block, meta])} />
      )}{" "}
      <Pagination page={pg.page} pageCount={pg.pageCount} onPage={pg.setPage} total={found.length} perPage={pg.perPage} noun="blocks" scrollTo={top} per={pg.per} className="mt-4" />
    </div>
  );
}
