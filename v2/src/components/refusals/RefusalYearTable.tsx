"use client";

import { useRef } from "react";

import { RequestFailed } from "@/components/tools/RequestFailed";
import { SortableHeader } from "@/components/tools/SortableHeader";
import { FoldedFigures, PhoneSortBox, sortWords } from "@/components/ui/phone-table";
import { LIST_SIZE_OPTIONS, Pagination, usePagedRows, useTableAddress } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt } from "@/lib/format";
import type { TableAddressShape } from "@/lib/lists/tableAddress";
import { nextSort, sortRows, type SortColumn, type SortState } from "@/lib/tableSort";
import { fyLabel, type KnownGap, type RefusalRow, type RefusalTotals } from "@/lib/visaRefusals";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * Every ground of one fiscal year from State's refusal table, sortable, with State's own total
 * line under it. The newest year comes with the page; picking another asks /api/visa-refusals.
 * State's "-" (the ground can't apply to that kind of visa) reads "N/A" and sorts last.
 *
 * The year, the sort and the page live in the address (`?fy=2022&sort=nivFound&dir=desc&page=2`),
 * so a reload, a shared link and Back keep the view; a year the table doesn't have opens the newest.
 */

interface YearAnswer {
  fy: number;
  grounds: RefusalRow[];
  totals: RefusalTotals | null;
  knownGaps: KnownGap[];
}

const COLUMNS: SortColumn<RefusalRow>[] = [
  { key: "line", label: "Ground", get: (r) => r.line },
  { key: "ivFound", label: "Immigrant, found", get: (r) => r.ivFound, descFirst: true, numeric: true },
  { key: "ivOvercome", label: "Immigrant, overcome", get: (r) => r.ivOvercome, descFirst: true, numeric: true, fold: true },
  { key: "nivFound", label: "Nonimmigrant, found", get: (r) => r.nivFound, descFirst: true, numeric: true, fold: "narrow" },
  { key: "nivOvercome", label: "Nonimmigrant, overcome", get: (r) => r.nivOvercome, descFirst: true, numeric: true, fold: true },
];

const SHAPE: TableAddressShape = {
  prefix: "",
  sortKeys: COLUMNS.map((c) => c.key),
  descFirst: (key) => Boolean(COLUMNS.find((c) => c.key === key)?.descFirst),
  facetKeys: ["fy"],
  sizes: LIST_SIZE_OPTIONS,
  initialSort: "line",
  initialDesc: false,
};

const SELECT =
  FIELD_BOX;

function Cell({ value, fold }: { value: number | null; fold?: boolean | "narrow" }) {
  return (
    <td className={`px-3 py-3 text-right font-mono tabular-nums max-sm:px-2 ${fold === "narrow" ? "max-[359px]:hidden" : fold ? "max-sm:hidden" : ""}`}>
      {value === null ? (
        <span className="text-muted-foreground" title="Not applicable: the ground can't apply to this kind of visa">
          N/A
        </span>
      ) : (
        formatInt(value)
      )}{" "}
    </td>
  );
}

const overcome = (iv: number | null, niv: number | null) => [
  { key: "iv", label: "Immigrant, overcome", value: iv === null ? "N/A" : formatInt(iv) },
  { key: "niv", label: "Nonimmigrant, overcome", value: niv === null ? "N/A" : formatInt(niv) },
];

const nivFound = (n: number | null) => [{ key: "nivFound", label: "Nonimmigrant, found", value: n === null ? "N/A" : formatInt(n) }];

const SORT_OPTIONS = COLUMNS.flatMap((c) =>
  (c.descFirst ? [true, false] : [false, true]).map((desc) => ({
    value: `${c.key}:${desc ? "desc" : "asc"}`,
    words: sortWords(c.label, desc, c.numeric ? "number" : "text"),
  })),
);

export function RefusalYearTable({ years, initial }: { years: readonly number[]; initial: YearAnswer }) {
  const { view, setView } = useTableAddress(SHAPE);
  const fyAsked = Number(view.facets.fy);
  const fy = years.includes(fyAsked) ? fyAsked : initial.fy;
  const sort: SortState = { key: view.sort, dir: view.desc ? -1 : 1 };
  const asked = usePublicQuery<YearAnswer & { ok: boolean }>(fy === initial.fy ? "skip" : `/api/visa-refusals?fy=${fy}`, { clearFor: "/api/visa-refusals" });
  const answer: YearAnswer | undefined = fy === initial.fy ? initial : asked.data;
  const shown = answer ?? (asked.failed ? undefined : asked.previous);
  const loading = fy !== initial.fy && !asked.data && !asked.failed;
  const rows = shown ? sortRows(shown.grounds, COLUMNS, sort) : [];
  // State's table runs to about 80 grounds, ten phone screens: a page of them at a time, 25 wide and 10 on a phone.
  // A new year or a new sort starts from the first page.
  const paged = usePagedRows(rows, { place: { page: view.page, per: view.per, set: (next) => setView(next) } });
  const top = useRef<HTMLDivElement>(null);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="refusal-year" className="text-base font-bold">
          Fiscal year
        </label>{" "}
        <select
          id="refusal-year"
          value={fy}
          onChange={(e) => {
            const y = Number(e.target.value);
            setView({ facets: { fy: y === initial.fy ? "" : String(y) }, page: 0 });
          }}
          className={SELECT}
        >
          {[...years].sort((a, b) => b - a).map((y) => (
            <option key={y} value={y}>
              {fyLabel(y)}
            </option>
          ))}
        </select>{" "}
        <p role="status" className="text-sm text-muted-foreground">
          {loading ? `Loading ${fyLabel(fy)}...` : shown ? `${fyLabel(shown.fy)}: ${formatInt(shown.grounds.length)} grounds, in State's order unless sorted` : ""}
        </p>
      </div>
      {asked.failed ? <RequestFailed what={`${fyLabel(fy)}'s table`} failure={asked.failure} onRetry={asked.retry} className="mt-4 bg-tint p-4" /> : null}
      {shown ? (
        <div ref={top} aria-busy={loading} className={`scroll-mt-24 ${loading ? "opacity-60 transition-opacity" : "transition-opacity"}`}>
        <PhoneSortBox
          className="mt-4"
          value={`${sort.key}:${view.desc ? "desc" : "asc"}`}
          onChange={(v) => {
            const [key, dir] = v.split(":");
            setView({ sort: key!, desc: dir === "desc", page: 0 });
          }}
          options={SORT_OPTIONS}
        />{" "}
        <ScrollBox cue label={`Visa refusals by ground, ${fyLabel(shown.fy)}`} className="mt-4">
          <table className="w-full text-left text-base sm:min-w-[46rem]">
            <caption className="sr-only">
              Visa refusals by ground of ineligibility, {fyLabel(shown.fy)}, worldwide, from the State Department{" "}
            </caption>
            <SortableHeader
              columns={COLUMNS}
              sort={sort}
              onSort={(key) => {
                const next = nextSort(sort, key, COLUMNS);
                setView({ sort: next.key, desc: next.dir === -1, page: 0 });
              }}
            />
            <tbody>
              {paged.shown.map((r, i) => (
                <tr key={r.line} className={`border-b border-border max-sm:[&>td]:align-top ${paged.hide(i) ?? ""}`}>
                  <th scope="row" className="px-3 py-3 max-sm:px-2 align-top font-normal">
                    <span className="block font-mono text-sm font-bold">{r.code}</span>{" "}
                    <span className="block max-sm:w-24 max-sm:break-words">{r.ground}</span>{" "}
                    <FoldedFigures across items={overcome(r.ivOvercome, r.nivOvercome)} />
                    <FoldedFigures across className="min-[360px]:hidden" items={nivFound(r.nivFound)} />
                  </th>
                  <Cell value={r.ivFound} />
                  <Cell value={r.ivOvercome} fold />
                  <Cell value={r.nivFound} fold="narrow" />
                  <Cell value={r.nivOvercome} fold />
                </tr>
              ))}
            </tbody>
            {shown.totals ? (
              <tfoot className="border-t-2 border-[var(--object-border)] font-bold">
                <tr>
                  <th scope="row" className="px-3 py-3 max-sm:px-2">
                    State&apos;s total line{" "}
                    <FoldedFigures across items={overcome(shown.totals.iv_overcome, shown.totals.niv_overcome)} />
                    <FoldedFigures across className="min-[360px]:hidden" items={nivFound(shown.totals.niv_found)} />
                  </th>
                  <Cell value={shown.totals.iv_found} />
                  <Cell value={shown.totals.iv_overcome} fold />
                  <Cell value={shown.totals.niv_found} fold="narrow" />
                  <Cell value={shown.totals.niv_overcome} fold />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </ScrollBox>{" "}
        <Pagination
          page={paged.page}
          pageCount={paged.pageCount}
          onPage={paged.setPage}
          total={rows.length}
          perPage={paged.perPage}
          noun="grounds"
          scrollTo={top}
          per={paged.per}
          className="mt-4"
        />
        </div>
      ) : null}
      {shown?.knownGaps.length ? (
        <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
          {shown.knownGaps.map((g) => g.why).join(" ")}
        </p>
      ) : null}
    </div>
  );
}
