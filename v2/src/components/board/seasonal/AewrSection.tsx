import { BarRows, type BarRow } from "@/components/data/BarRows";
import { PageSection } from "@/components/data/PageSection";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { KeepWhole } from "@/components/ui/keep-whole";
import { AEWR_PAGE, AEWR_SKILL_COLUMNS, type Aewr, type AewrPeriod } from "@/lib/aewr";
import { longDate, monthYear } from "@convex/lib/months";
import { dollars } from "@convex/lib/offeredWage";

const HEAD = "py-2 pr-3 text-right font-semibold";

/** One period set, as a table: a state a row, a column a figure. */
function RateTable({ label, rows, columns, figures }: { label: string; rows: string[]; columns: string[]; figures: (state: string) => (number | undefined)[] }) {
  const values = rows.map(figures);
  const head: PagedColumn[] = [
    { label: "State", className: "py-2 pr-3 font-semibold", keys: rows },
    ...columns.map((c, i) => ({ label: c, className: HEAD, keys: values.map((v) => v[i] ?? null), descending: true, fold: true })),
  ];
  return (
    <PagedTable
      label={label}
      caption={<caption className="sr-only">{label}</caption>}
      columns={head}
      noun="states"
      bodyClassName="aewr-rows"
      headClassName="border-b-2 border-foreground"
      tableClassName="w-full border-collapse text-left text-sm tabular-nums sm:min-w-[36rem]"
      rows={rows.map((state, i) => (
        <tr key={state} className="border-b border-border/60">
          <th scope="row" className="py-2 pr-3 font-semibold">
            {state}{" "}
            <FoldedFigures wrap items={columns.map((c, j) => ({ key: c, label: c, value: money(values[i]![j]) }))} />
          </th>
          {columns.map((c, j) => (
            <td key={c} className="hidden py-2 pr-3 text-right sm:table-cell">
              {money(values[i]![j])}{" "}
            </td>
          ))}
        </tr>
      ))}
    />
  );
}

/** "the District of Columbia", "the Virgin Islands": the two names a sentence puts "the" before. */
const inPlace = (name: string) => (name === "District of Columbia" || name === "Virgin Islands" ? `the ${name}` : name);

const money = (n: number | undefined) => (n === undefined ? "" : dollars(n));

function extremes(period: AewrPeriod): BarRow[] {
  const ranked = Object.entries(period.rates).sort((a, b) => b[1][0]! - a[1][0]! || a[0].localeCompare(b[0]));
  return [...ranked.slice(0, 5), ...ranked.slice(-5)].map(([state, [rate]]) => ({
    key: state,
    label: state,
    value: rate!,
    text: `${dollars(rate!)} an hour`,
    tone: "blue",
  }));
}

/** The lowest hourly pay for farm work on an H-2A, state by state, as DOL sets it. */
export function AewrSection({ aewr }: { aewr: Aewr }) {
  const now = aewr.periods.at(-1)!;
  const earlier = aewr.periods.slice(0, -1);
  const singles = earlier.filter((p) => p.kind === "single");
  const ranked = Object.entries(now.rates).sort((a, b) => a[1][0]! - b[1][0]!);
  const [low, high] = [ranked[0]!, ranked.at(-1)!];
  const range = aewr.range.at(-1);
  return (
    <PageSection
      id="aewr"
      title="The lowest H-2A pay, state by state"
      lede={
        `Since ${longDate(now.from)}, the lowest hourly pay for an H-2A farm worker at skill level I runs from ` +
        `${dollars(low[1][0]!)} in ${inPlace(low[0])} to ${dollars(high[1][0]!)} in ${inPlace(high[0])}.`
      }
    >
      <h3 className="mb-3 font-heading text-lg font-bold">The five highest and the five lowest</h3>
      <BarRows rows={extremes(now)} label="Lowest hourly pay for an H-2A worker at level I, the five highest and lowest states" />{" "}
      <h3 className="mt-8 mb-3 font-heading text-lg font-bold">Every state now</h3>
      <RateTable
        label={`H-2A wage rates by state from ${longDate(now.from)}`}
        rows={Object.keys(now.rates)}
        columns={[...AEWR_SKILL_COLUMNS]}
        figures={(s) => now.rates[s] ?? []}
      />{" "}
      {singles.length ? (
        <>
          <h3 className="mt-8 mb-3 font-heading text-lg font-bold">Before October 2025: one rate a state</h3>
          <RateTable
            label="H-2A wage rates by state before October 2025"
            rows={Object.keys(singles.at(-1)!.rates)}
            columns={singles.map((p) => `From ${monthYear(p.from.slice(0, 7))}`)}
            figures={(s) => singles.map((p) => p.rates[s]?.[0])}
          />{" "}
        </>
      ) : null}
      <p className="mt-4 max-w-2xl text-base text-soft">
        {range ? <KeepWhole>{`Range herding and livestock work has one monthly rate in every state: ${dollars(range.monthly)} since ${longDate(range.from)}. `}</KeepWhole> : null}
        From{" "}
        <a href={AEWR_PAGE} className="link" target="_blank" rel="noopener noreferrer">
          <KeepWhole>{"DOL's H-2A wage rates page"}</KeepWhole>
        </a>
        . These rates are for field and livestock work; other jobs have their own, and a state or local minimum or a
        prevailing wage can be higher.
      </p>
    </PageSection>
  );
}
