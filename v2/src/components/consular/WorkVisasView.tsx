import type { ReactNode } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { BriefcaseIcon, BuildingOfficeIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { Spark } from "@/components/data/FigureVisual";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { PagedTable } from "@/components/ui/paged-table";
import { classRows, nivClass, WORK_CLASSES } from "@/lib/consular/niv";
import type { PostNiv } from "@/lib/db/nivIssuances";
import { sparkInk } from "@/lib/figureTrend";
import { VISA_TIMES_PAGE } from "@/lib/siteMap";
import { formatInt } from "@/lib/format";
import { monthTick, monthYear } from "@convex/lib/months";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";

const monthName = (m: string) => monthYear(m) ?? m;

const sumOf = (byMonth: PostNiv["byMonth"], months: readonly string[], classes: readonly string[]) =>
  months.reduce((a, m) => a + classes.reduce((b, c) => b + (byMonth.get(m)?.[c] ?? 0), 0), 0);

/** One stacked column a month: H-1B in lime at the foot, L-1 in blue above; a month not held is a gap. */
function chartColumns(data: PostNiv, name: string): Column[] {
  const held = new Set(data.held);
  const newest = data.months.at(-1);
  return data.months.map((m) => {
    if (!held.has(m)) return { key: m, value: 0, gap: true, label: monthName(m), tip: `${monthName(m)}\nNo table for this month` };
    const h = data.byMonth.get(m)?.H1B ?? 0;
    const l = data.byMonth.get(m)?.L1 ?? 0;
    return {
      key: m,
      value: h + l,
      now: m === newest,
      label: monthName(m),
      parts: [
        { value: h, fill: "bg-primary" },
        { value: l, fill: "bg-chart-blue" },
      ],
      tip: `${name}, ${monthName(m)}\n${formatInt(h)} H-1B\n${formatInt(l)} L-1`,
    };
  });
}

/** What a class is, in words; the work classes say so to a screen reader. */
function visaMeaning(r: { symbol: string; what: string; work?: boolean }) {
  return (
    <>
      {keepWhole(r.symbol === "K1" ? `${nivClass("K1").what} of a U.S. citizen` : r.what)}
      {r.work ? <span className="sr-only">, a work visa</span> : null}
    </>
  );
}

export function WorkVisasView({
  data,
  name,
  className,
  newestPosted,
  controls,
}: {
  /** The months to count and draw. */
  data: PostNiv;
  name: string;
  className?: string;
  /** State's newest month, where the months counted end earlier. */
  newestPosted?: string;
  controls?: ReactNode;
}) {
  const newest = data.months.at(-1)!;
  const first = data.months[0]!;
  const rows = classRows(data.byMonth, data.held);
  // The totals add only the months State has posted, so they say how many those are.
  const allHeld = data.held.length === data.months.length;
  const span = allHeld ? `the ${data.months.length} months` : `the ${data.held.length} months State posted of the ${data.months.length}`;
  const heading = (
    <h2 id="work-visas" className={SECTION_TITLE}>
      Work visas issued here
    </h2>
  );
  if (!rows.length) {
    return (
      <section aria-labelledby="work-visas" className={className}>
        {heading}{" "}
        <p className="mt-2 max-w-3xl text-base text-muted-foreground">
          State&apos;s monthly tables show no nonimmigrant visas issued in {name} from {monthName(first)} to {monthName(newest)}.
        </p>{" "}
        {controls}
      </section>
    );
  }
  const newestOf = (cls: string) => data.byMonth.get(newest)?.[cls] ?? 0;
  const workNewest = WORK_CLASSES.reduce((a, c) => a + newestOf(c), 0);
  const columns = chartColumns(data, name);
  // A card's line runs over the months State posted; a month with no table is left out, never drawn as none.
  const line = (classes: readonly string[], label: string) => {
    const points = data.months.filter((m) => data.held.includes(m)).map((m) => ({ m, v: sumOf(data.byMonth, [m], classes) }));
    return <Spark values={points.map((p) => p.v)} label={label} tips={points.map((p) => `${monthName(p.m)}\n${formatInt(p.v)}`)} className={sparkInk()} />;
  };
  const charted = columns.some((c) => c.value > 0);
  return (
    <section aria-labelledby="work-visas" className={className}>
      {heading}{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
        Nonimmigrant visas the consulate in {name} issued, from State&apos;s monthly tables. {monthName(newestPosted ?? newest)} is the newest
        month State has posted.
      </p>{" "}
      <p className="mt-2 text-base">
        <IntentLink href={VISA_TIMES_PAGE.href} className="link inline-flex min-h-11 items-center">
          How long USCIS takes with each visa&apos;s petition
        </IntentLink>
      </p>{" "}
      {controls}
      <FigureRow className="mt-6">
        <Figure kind="official"
          label={`H-1B, ${monthName(newest)}`}
          icon={<BriefcaseIcon weight="bold" className="text-primary-text" />}
          value={formatInt(newestOf("H1B"))}
          visual={line(["H1B"], "H-1B visas by month")}
          note={`${formatInt(sumOf(data.byMonth, data.held, ["H1B"]))} in ${span} to ${monthName(newest)}`}
        />{" "}
        <Figure kind="official"
          label={`L-1, ${monthName(newest)}`}
          icon={<BuildingOfficeIcon weight="bold" className="text-primary-text" />}
          value={formatInt(newestOf("L1"))}
          visual={line(["L1"], "L-1 visas by month")}
          note={`${formatInt(sumOf(data.byMonth, data.held, ["L1"]))} in ${span}`}
        />{" "}
        <Figure kind="official"
          label={`Every work visa, ${monthName(newest)}`}
          icon={<UsersThreeIcon weight="bold" className="text-primary-text" />}
          value={formatInt(workNewest)}
          visual={line(WORK_CLASSES, "Work visas by month")}
          note="H, L, E, O, P, Q, R, TN, CW and media visas, with the families who come with them"
        />
      </FigureRow>

      {charted ? (
        <FigurePlate
          title="H-1B and L-1 visas issued each month"
          subject={`${name}, ${monthName(first)} to ${monthName(newest)}`}
          caption="Each column is one month: H-1B in lime at the foot, L-1 in blue above. A dashed outline is a month this site doesn't have State's table for. State calls the figures preliminary."
          source="U.S. Department of State, monthly nonimmigrant visa issuances by post"
          className="mt-8"
        >
          <ColumnChart
            columns={columns}
            label={`H-1B and L-1 visas issued in ${name} each month`}
            first={monthTick(first) ?? ""}
            last={monthTick(newest) ?? ""}
            unit="visas"
            gapKey="No table for this month"
          />
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Colour key">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-3 bg-primary" /><KeepWhole>{" H-1B"}</KeepWhole>
            </li>{" "}
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-3 bg-chart-blue" /><KeepWhole>{" L-1"}</KeepWhole>
            </li>
          </ul>
        </FigurePlate>
      ) : null}

      <h3 className="mt-8 font-heading text-lg font-bold">Every visa class issued here</h3>{" "}
      <p className="mt-1 max-w-3xl text-base text-muted-foreground">
        <KeepWhole>
          {"Work visas first, then everything else, visitors, students and K-1 fiancé(e) visas among them."}
        </KeepWhole>
      </p>
      <PagedTable
        label={`Nonimmigrant visas issued in ${name}, by class`}
        className="mt-3"
        boxClassName="border-t-2 border-[var(--object-border)] bg-card"
        tableClassName="w-full text-left sm:min-w-[36rem] text-base"
        caption={<caption className="sr-only">Nonimmigrant visas issued in {name} by class, {monthName(newest)} and {span} to it{" "}</caption>}
        headClassName="border-b-2 border-border bg-sage"
        noun="visa classes"
        columns={[
          { label: "Visa", className: "px-3 py-3 font-bold sm:px-4", keys: rows.map((r) => r.symbol) },
          { label: "What it is", className: "px-4 py-3 font-bold", keys: rows.map((r) => r.what), fold: true },
          { label: monthName(newest), className: "px-2 py-3 text-right font-bold sm:px-4", keys: rows.map((r) => r.newest), descending: true },
          { label: `${data.held.length} ${data.held.length === 1 ? "month" : "months"}`, className: "px-2 py-3 text-right font-bold sm:px-4", keys: rows.map((r) => r.year), descending: true },
        ]}
        rows={rows.map((r) => (
              <tr key={r.symbol} className="border-b border-border last:border-b-0">
                <th scope="row" className="px-3 py-3 font-bold sm:whitespace-nowrap sm:px-4">
                  {keepWhole(r.symbol === "K1" ? "K-1 fiancé(e)" : r.name)}{" "}
                  {/* On a phone the meaning sits under the class, so both counts stay on the screen. */}
                  <div className="text-sm font-normal text-muted-foreground sm:hidden">{visaMeaning(r)}</div>{" "}
                </th>
                <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">
                  {visaMeaning(r)}{" "}
                </td>
                <td className="px-2 py-3 text-right align-top font-mono tabular-nums sm:px-4">{formatInt(r.newest)}{" "}</td>
                <td className="px-2 py-3 text-right align-top font-mono tabular-nums sm:px-4">{formatInt(r.year)}{" "}</td>
              </tr>
            ))}
      />
      <p className="mt-3 text-sm text-muted-foreground">
        Why a visa is refused, worldwide and year by year:{" "}
        <Link href="/visa-refusals" className="link">
          visa refusals by ground
        </Link>
        .
      </p>
    </section>
  );
}
