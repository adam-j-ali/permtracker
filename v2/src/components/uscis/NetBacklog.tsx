"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { FoldedFigures } from "@/components/ui/phone-table";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { MonthFrameBoxes } from "@/components/data/MonthFrame";
import { NO_QUARTER, QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { useQuarterPick } from "@/components/uscis/useQuarterPick";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { formatInt } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import type { BacklogSeries } from "@/lib/uscisLoads";
import { longDate } from "@convex/lib/months";
import { FoldCaret } from "@/components/data/Fold";

const CELL = "px-2 sm:px-3 py-2 text-right tabular-nums";
const shown = (n: number | null) => (n === null ? "Not tracked" : formatInt(n));

/** "up from 5,000": how the newest backlog stands against the first one shown. */
const backlogMove = (before: number, now: number) => (now === before ? "the same as" : `${now > before ? "up" : "down"} from ${formatInt(before)}`);

/** USCIS's net backlog each quarter, and by form on the last quarter picked. `pages` names the forms with a page. */
export function NetBacklog({ series, pages, search = false }: { series: BacklogSeries; pages: Record<string, string>; search?: boolean }) {
  const { first, newest, pick, set, picked, held } = useQuarterPick(series.quarters);
  const last = picked.at(-1);
  const byForm = last
    ? series.names
        .map(([form, title], i) => ({ form, title, value: last.forms[i] ?? null }))
        .filter((r) => r.value !== null)
        .sort((a, b) => b.value! - a.value!)
    : [];
  const counted = picked.filter((q) => q.total !== null);
  const newestFirst = [...picked].reverse();
  const ends = counted.length > 1 ? ([counted[0]!, counted[counted.length - 1]!] as const) : null;
  return (
    <div>
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} held={held} usual="Every quarter held" label="Pick the quarters shown" />{" "}
      {!last ? (
        <p className="mt-4 text-base">{NO_QUARTER}</p>
      ) : (
        <>
          {ends ? (
            <p className="mt-4 max-w-3xl text-lg font-semibold leading-relaxed">
              {`USCIS's net backlog was ${formatInt(ends[1].total!)} cases at the end of FY${ends[1].fy} Q${ends[1].quarter}, ${backlogMove(ends[0].total!, ends[1].total!)} at the end of FY${ends[0].fy} Q${ends[0].quarter}.`}
            </p>
          ) : null}{" "}
          <ColumnChart
            className="mt-4 max-w-3xl"
            label="USCIS's net backlog at each quarter's end, every form"
            unit="Cases"
            first={`FY${picked[0]!.fy} Q${picked[0]!.quarter}`}
            last={`FY${last.fy} Q${last.quarter}`}
            columns={picked.map((q) => ({
              key: q.month,
              label: `FY${q.fy} Q${q.quarter}`,
              value: q.total ?? 0,
              gap: q.total === null,
              tip: `FY${q.fy} Q${q.quarter}\nNet backlog ${shown(q.total)}\nNot yet opened ${shown(q.frontlog)}`,
              href: search && q.total !== null ? searchRows("uscis-net-backlog", { measure: "net_backlog", as_of: q.month }) : undefined,
            }))}
          />{" "}
          {/* The chart's own figures as a table, with the applications not yet opened, for whoever wants a quarter's exact number. */}
          <PhonePart
            title="Every quarter's figures"
            line={`Newest, FY${last.fy} Q${last.quarter}: ${shown(last.total)} in the net backlog, ${shown(last.frontlog)} not yet opened.`}
            shutOn="both"
          >
          <QuarterTable
            label="Net backlog and applications not yet opened, each quarter"
            head={["Quarter", "Net backlog", "Not yet opened"]}
            dates
            keys={[newestFirst.map((q) => q.month), newestFirst.map((q) => q.total), newestFirst.map((q) => q.frontlog)]}
            rows={newestFirst.map((q) => (
              <tr key={q.month} className="border-t border-border">
                <th scope="row" className="px-2 sm:px-3 py-2 font-semibold whitespace-nowrap">{`FY${q.fy} Q${q.quarter}`}{" "}</th>
                <td className={CELL}>{shown(q.total)}{" "}</td>
                <td className={CELL}>{shown(q.frontlog)}{" "}</td>
              </tr>
            ))}
          />
          </PhonePart>{" "}
          <details className="group/fold mt-4">
            <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4 gap-1.5">
              {`By form on ${longDate(last.end)}`}
              {" "}
              <FoldCaret />
            </summary>{" "}
            <QuarterTable
              phone="total"
              textColumns={2}
              label={`Net backlog by form on ${longDate(last.end)}`}
              head={["Form", "Line", "Net backlog"]}
              keys={[byForm.map((r) => r.form), byForm.map((r) => r.title), byForm.map((r) => r.value)]}
              rows={byForm.map((r) => (
                <tr key={`${r.form}|${r.title}`} className="border-t border-border">
                  <th scope="row" className="px-2 sm:px-3 py-2 font-semibold sm:whitespace-nowrap">
                    {pages[r.form] ? (
                      <IntentLink href={pages[r.form]!} className="link inline-flex min-h-11 items-center">
                        {r.form}
                      </IntentLink>
                    ) : (
                      keepWhole(r.form)
                    )}{" "}
                    <FoldedFigures wrap className="whitespace-normal font-normal" items={[{ key: "line", label: "Line", value: r.title }]} />
                  </th>
                  <td className="px-2 sm:px-3 py-2">{keepWhole(r.title)}{" "}</td>
                  <td className={CELL}>{shown(r.value)}{" "}</td>
                </tr>
              ))}
            />
          </details>
        </>
      )}
    </div>
  );
}
