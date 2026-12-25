/**
 * Every source's status on /methodology and /status: how many are current, drawn as one bar, then a table of each source with when
 * we last read it, the newest data it holds and its status, worst first, a page at a time and sortable by any column.
 * The rule is src/lib/sourceStatus.ts, the same one each page's source line follows. A source behind one of the open
 * files links the licence on /open-data.
 */
import Link from "next/link";

import { asOfLabel } from "@/components/data/DataProvenance";
import { asOfQuarterLabel } from "@/lib/uscisQuarterlyShape";
import { StackedBar } from "@/components/data/BarRows";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import type { DatasetFreshness } from "@/lib/db/publicData";
import { OPEN_DATA_DATASETS, OPEN_DATA_LICENCE_HREF, OPEN_DATA_LICENSE } from "@/lib/openData";
import type { SourceKind } from "@/lib/sourceKind";
import { SOURCE_STATE_LABEL, sourceStateCounts, sourceStatusRows, type SourceState } from "@/lib/sourceStatus";
import { SOURCE_VIEWS } from "@/lib/sourceView";
import { checkedLabel, easternDay } from "@convex/lib/time";

/**
 * Each state's colour, by meaning: current green, a quiet or offline source yellow, overdue red, undated blue, one fed when people
 * share sage (the neutral series: neither good nor bad). Never alone: the word sits beside it.
 */
export const STATE_TONE: Record<SourceState, string> = {
  current: "bg-chart-green",
  quiet: "bg-chart-yellow",
  down: "bg-chart-yellow",
  overdue: "bg-chart-red",
  undated: "bg-chart-blue",
  shared: "bg-chart-sage",
};
const STATES: readonly SourceState[] = ["current", "quiet", "down", "overdue", "undated", "shared"];
const STATE_RANK: Record<SourceState, number> = { overdue: 0, down: 1, quiet: 2, undated: 3, shared: 4, current: 5 };
/** The summary's words for the rest, after a count. */
const REST_WORDS: Record<SourceState, string> = {
  current: "current",
  overdue: "overdue",
  quiet: "with nothing newer at the source",
  down: "whose own site is offline",
  undated: "with no schedule to check",
  shared: "fed only when people share with us",
};

/** Each kind of source by the name the sources switch gives it. */
const KIND_NAME = Object.fromEntries(SOURCE_VIEWS.flatMap((v) => (v.kind ? [[v.kind, v.label]] : []))) as Record<SourceKind, string>;

const CELL = "p-2.5 align-top";

/** When this render read the registry, as the table says it: the page is rebuilt daily, so it names its own time. */
function readNow(): string {
  return checkedLabel(Date.now());
}

export function SourceStatusTable({
  freshness,
  stamped = true,
}: {
  freshness: Readonly<Record<string, DatasetFreshness>>;
  /** Says when this render read the registry; false where the page already says it above (/status). */
  stamped?: boolean;
}) {
  const rows = sourceStatusRows(freshness);
  if (rows.length === 0) return null;
  const counts = sourceStateCounts(rows);
  const rest = STATES.filter((s) => s !== "current" && counts[s] > 0).map((s) => `${counts[s]} ${REST_WORDS[s]}`);

  return (
    <div>
      <p className="max-w-3xl text-lg leading-relaxed">
        {`${counts.current} of ${rows.length} sources are current${rest.length > 0 ? `; ${rest.join(", ")}` : ""}.`}{" "}
        {stamped ? <span className="text-base text-muted-foreground">{`As of ${readNow()}.`}</span> : null}
      </p>{" "}
      <StackedBar
        className="mt-4 max-w-3xl"
        label="Sources by status"
        segments={STATES.map((s) => ({ key: s, label: SOURCE_STATE_LABEL[s], value: counts[s] }))}
        tones={STATES.map((s) => STATE_TONE[s])}
      />{" "}
      {/* The bar's own legend names each status with its count and share; a second list of the same counts repeated it. */}
      <PagedTable
        className="mt-6"
        label="Every source and its status"
        boxClassName="border-2 border-border"
        tableClassName="w-full border-collapse text-left text-sm sm:min-w-[40rem]"
        noun="sources"
        phonePerPage={5}
        caption={<caption className="sr-only">Every source, when it was last read, its newest data and its status</caption>}
        sortParam="sources"
        headClassName="border-b-2 border-border"
        columns={[
          { key: "name", label: "Source", className: "p-2.5 font-semibold", keys: rows.map((r) => r.label) },
          { key: "status", label: "Status", className: "p-2.5 font-semibold", keys: rows.map((r) => STATE_RANK[r.state]) },
          { key: "read", label: "Last read", className: "p-2.5 font-semibold", keys: rows.map((r) => r.checkedAt || null), descending: true },
          { key: "data", label: "Newest data", className: "p-2.5 font-semibold", keys: rows.map((r) => r.asOf), descending: true },
        ]}
        rows={rows.map((r) => (
          <tr key={r.dataset} className="border-b border-border/40 last:border-b-0">
            <th scope="row" className={`${CELL} font-semibold`}>
              {keepWhole(r.label)}
              {r.count > 1 ? <span className="font-normal text-muted-foreground">{` (${r.count})`}</span> : null}{" "}
              <span className="block text-sm font-normal text-muted-foreground">
                {[r.kind ? KIND_NAME[r.kind] : null, r.cadence || null].filter(Boolean).join(", ")}
              </span>{" "}
              {OPEN_DATA_DATASETS.includes(r.dataset) ? (
                <Link href={OPEN_DATA_LICENCE_HREF} className="link inline-flex min-h-11 items-center text-sm font-normal">
                  {`Open data, ${OPEN_DATA_LICENSE.short}`}
                </Link>
              ) : null}{" "}
            </th>
            <td className={CELL}>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={`inline-block size-3 shrink-0 ${STATE_TONE[r.state]}`} />{" "}
                {SOURCE_STATE_LABEL[r.state]}
              </span>{" "}
            </td>
            <td className={`${CELL} tabular-nums`}>{r.checkedAt > 0 ? asOfLabel(easternDay(r.checkedAt)) : "Not recorded"}{" "}</td>
            <td className={`${CELL} tabular-nums`}>{r.asOf ? asOfQuarterLabel(asOfLabel(r.asOf)) : "Undated"}{" "}</td>
          </tr>
        ))}
      />
    </div>
  );
}
