import { PageSection } from "@/components/data/PageSection";
import { FoldCaret } from "@/components/data/Fold";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";
import { formatInt } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { asylumYears, fearYears, isPartYear, SCREENINGS, type AsylumMonth, type AsylumYear, type FearRow, type Screening } from "@/lib/uscisRecords";

export const ASYLUM_HISTORY_ID = "asylum-office-history";
export const ASYLUM_HISTORY_LABEL = "Asylum offices by year";
export const FEAR_SCREENINGS_ID = "fear-screenings";
export const FEAR_SCREENINGS_LABEL = "Fear screenings";

const RECEIVED_SET = "uscis-asylum-office-months";
const FEAR_SET = "uscis-fear-office-months";

/** The words that date every figure here: the record stops and leaves years out. */
export const ASYLUM_YEARS_NOTE =
  "USCIS published these by office from fiscal year 2010 to December 2024, some offices and years only in part, and nothing for 2020, 2021 or 2024. It's history, and today's counts may be very different.";

const yearName = (y: { fy: number; months: number }): string => (isPartYear(y) ? `FY${y.fy}, ${y.months} months` : `FY${y.fy}`);

const span = (years: readonly { fy: number }[]) => ({ first: `FY${years[0]!.fy}`, last: `FY${years.at(-1)!.fy}` });

const said = (n: number | null, word: string): string => (n === null ? `No ${word} figure` : `${formatInt(n)} ${word}`);

const CHART_KEYS = { gapKey: "USCIS published nothing by office", partialKey: "Part of the year only" } as const;

function column(y: AsylumYear, value: number | null, tip: string[]): Column {
  return { key: String(y.fy), label: yearName(y), value: value ?? 0, gap: value === null, partial: isPartYear(y), tip: [yearName(y), ...tip].join("\n") };
}

/** I-589s received each year with those completed as a mark across each column, then those waiting at each year's end. */
export function AsylumOfficeYears({ rows, office, place }: { rows: readonly AsylumMonth[]; office?: string; place: string }) {
  const years = asylumYears(rows, office);
  if (!years.length) return null;
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 [&>*]:min-w-0 lg:grid-cols-2">
      <div>
        <p className="text-base font-bold">
          <KeepWhole>I-589s received each year</KeepWhole>
        </p>{" "}
        <ColumnChart
          {...CHART_KEYS}
          {...span(years)}
          label={`I-589s received by ${place} each fiscal year, with cases completed`}
          unit="Received"
          markKey="Completed that year"
          columns={years.map((y) => ({
            ...column(y, y.received, [said(y.received, "received"), said(y.completed, "completed")]),
            mark: y.completed ?? undefined,
          }))}
        />
      </div>{" "}
      <div>
        <p className="text-base font-bold">
          <KeepWhole>I-589s waiting at each year&apos;s end</KeepWhole>
        </p>{" "}
        <ColumnChart
          {...CHART_KEYS}
          {...span(years)}
          tone="yellow"
          label={`I-589s waiting at ${place} at the end of each fiscal year`}
          unit="Waiting"
          columns={years.map((y) => column(y, y.pending, [said(y.pending, "waiting")]))}
        />
      </div>
    </div>
  );
}

/** How one screening came out each year: fear found in green, not found in red. */
export function FearScreeningYears({ rows, screening, office, place }: { rows: readonly FearRow[]; screening: Screening; office?: string; place: string }) {
  const years = fearYears(rows, screening, office);
  if (!years.length) return null;
  const name = SCREENINGS.find((s) => s.id === screening)!.label;
  return (
    <div>
      <p className="text-base font-bold">{name}</p>{" "}
      <p aria-hidden="true" className="mt-1 flex flex-wrap gap-x-5 text-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-chart-green" /> Fear found
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-chart-red" /> Not found
        </span>
      </p>{" "}
      <ColumnChart
        {...CHART_KEYS}
        partialKey="Part of the year only, outlined"
        {...span(years)}
        label={`${name} screenings decided by ${place} each fiscal year`}
        unit="Decided"
        columns={years.map((y) => {
          const total = y.found === null && y.notFound === null ? null : (y.found ?? 0) + (y.notFound ?? 0);
          return {
            key: String(y.fy),
            label: yearName(y),
            value: total ?? 0,
            gap: total === null,
            partial: isPartYear(y),
            tip: `${yearName(y)}\n${said(y.found, "found")}\n${said(y.notFound, "not found")}`,
            parts: total === null ? undefined : [
              { value: y.found ?? 0, fill: "bg-chart-green", label: "Fear found" },
              { value: y.notFound ?? 0, fill: "bg-chart-red", label: "Not found" },
            ],
          };
        })}
      />
    </div>
  );
}

function officeNames(rows: readonly { office: string }[]): string[] {
  return [...new Set(rows.map((r) => r.office))].sort();
}

function EachOffice({ names, what, children }: { names: readonly string[]; what: string; children: (name: string) => React.ReactNode }) {
  return (
    <details className="group/fold mt-6">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {`Each office, year by year (${names.length})`} <FoldCaret />
      </summary>{" "}
      <ul className="mt-3 grid grid-cols-1 gap-4 [&>*]:min-w-0">
        {names.map((n) => (
          <li key={n} className="border-2 border-border bg-card p-4">
            <h3 className="mb-2 font-heading text-lg font-bold">{`${n}: ${what}`}</h3>{" "}
            {children(n)}
          </li>
        ))}
      </ul>
    </details>
  );
}

function RowsLink({ set, label }: { set: string; label: string }) {
  return searchOn() ? (
    <PendingLink href={searchRows(set)} className="link mt-2 flex min-h-11 items-center font-bold">
      {label}
    </PendingLink>
  ) : null;
}

/** The I-589 page's history of the asylum offices: all offices by year, then each one. */
export function AsylumHistory({ rows }: { rows: readonly AsylumMonth[] }) {
  const years = asylumYears(rows);
  const full = years.filter((y) => y.months === 12 && y.received !== null && y.completed !== null).at(-1);
  if (!years.length) return null;
  return (
    <PageSection id={ASYLUM_HISTORY_ID} title="Asylum office cases, year by year" foldOnPhone foldLine="Received, completed and waiting, FY2010 to December 2024.">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${full ? `USCIS's asylum offices received ${formatInt(full.received!)} I-589s and completed ${formatInt(full.completed!)} in fiscal year ${full.fy}. ` : ""}${ASYLUM_YEARS_NOTE}`}
        </KeepWhole>
      </p>{" "}
      <div className="mt-5">
        <AsylumOfficeYears rows={rows} place="every asylum office" />
      </div>{" "}
      <EachOffice names={officeNames(rows)} what="cases">{(n) => <AsylumOfficeYears rows={rows} office={n} place={`the ${n} asylum office`} />}</EachOffice>{" "}
      <RowsLink set={RECEIVED_SET} label="Every office and month in the search, with a CSV" />
    </PageSection>
  );
}

/** The I-589 page's credible and reasonable fear screenings, all offices then each. */
export function FearScreenings({ rows }: { rows: readonly FearRow[] }) {
  if (!rows.length) return null;
  const last = fearYears(rows, "credible").filter((y) => y.months === 12 && y.found !== null).at(-1);
  const charts = (office: string | undefined, place: string) => (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 [&>*]:min-w-0 lg:grid-cols-2">
      {SCREENINGS.map((s) => (
        <FearScreeningYears key={s.id} rows={rows} screening={s.id} office={office} place={place} />
      ))}
    </div>
  );
  return (
    <PageSection id={FEAR_SCREENINGS_ID} title="Credible and reasonable fear screenings" foldOnPhone foldLine="How each year came out, FY2010 to December 2024.">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${last ? `In fiscal year ${last.fy} asylum officers found a credible fear in ${formatInt(last.found!)} cases and didn't in ${formatInt(last.notFound ?? 0)}. ` : ""}A credible fear screening is given at the border or a port of entry, and a reasonable fear screening when a removal order is reinstated. ${ASYLUM_YEARS_NOTE}`}
        </KeepWhole>
      </p>{" "}
      <div className="mt-5">{charts(undefined, "every asylum office")}</div>{" "}
      <EachOffice names={officeNames(rows)} what="screenings">{(n) => charts(n, `the ${n} asylum office`)}</EachOffice>{" "}
      <RowsLink set={FEAR_SET} label="Every office, screening and month in the search, with a CSV" />
    </PageSection>
  );
}
