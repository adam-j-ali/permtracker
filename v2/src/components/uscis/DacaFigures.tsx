import { BarRows } from "@/components/data/BarRows";
import { barRow, byCount, cell, countWords } from "@/components/uscis/figurePoints";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import { searchOn } from "@/lib/search/switch";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import type { DacaActive, DacaRequests } from "@/lib/db/uscisFigures";
import { figureText, type UscisFigure } from "@/lib/uscisFigures";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * DACA from USCIS's quarterly reports: how many people hold it and where from, and what USCIS did with requests each
 * fiscal year. A part is left out while its report hasn't loaded.
 */

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";
const TOP = 10;
/** Countries of birth drawn under the sentence that names them. */
const TOP_BORN = 5;

/** The biggest places on the newest day, the report's own "Total" row aside. */
function Places({ title, figures, asOf, counted }: { title: string; figures: readonly UscisFigure[]; asOf: string; counted: "country" | "state" }) {
  const top = figures
    .filter((f) => f.item !== "Total")
    .sort(byCount)
    .slice(0, counted === "country" ? TOP_BORN : TOP);
  if (top.length === 0) return null;
  const born = counted === "country" && top[0]!.kind === "counted" ? `Most were born in ${top[0]!.item}: ${figureText(top[0]!)} people.` : null;
  const names = figures.map((f) => f.item);
  const rowsOf = (item: string) =>
    searchOn() && onlyName(item, names) ? searchRows("uscis-daca-active", { counted, who: item, quarter_end: asOf.slice(0, 7) }) : undefined;
  return (
    <div className="min-w-0">
      <h3 className="font-heading text-lg font-bold">{title}</h3>{" "}
      {born ? <p className="mt-2 text-base leading-relaxed">{born}</p> : null}{" "}
      <BarRows
        className="mt-3"
        label={`${title}, people with DACA on ${longDate(asOf)}`}
        rows={top.map((f) => ({ ...barRow(f.item, f.item, f), href: rowsOf(f.item) }))}
      />
    </div>
  );
}

export function DacaHolders({ byCountry, byState }: { byCountry: DacaActive | null; byState: DacaActive | null }) {
  const active = byState ?? byCountry;
  if (!active) return null;
  const points: FigurePoint[] = active.history.map((f) => ({
    key: f.period,
    label: monthYear(f.period.slice(0, 7)) ?? f.period,
    month: f.period.slice(0, 7),
    cells: { people: cell(f) },
  }));
  const newest = active.history.at(-1);
  if (!newest) return null;
  return (
    <UscisFigurePart
      id="holders"
      foldOnPhone
      foldOnWide
      title="How many people have DACA now?"
      answer={`${figureText(newest)} people had DACA on ${longDate(newest.period)}. USCIS rounds its counts to the nearest ten.`}
      chart={{
        kind: "line",
        label: "People with DACA at the end of each quarter",
        periodName: "Quarter ending",
        noun: "people",
        series: [{ key: "people", label: "People with DACA" }],
        points,
      }}
      source={{ label: "USCIS's active DACA recipients report", href: DATA_PAGE, quarterEnd: active.report.quarterEnd }}
    >
      <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2 [&>*]:min-w-0">
        {byCountry ? <Places title="Where they were born" figures={byCountry.groups} asOf={byCountry.asOf} counted="country" /> : null}{" "}
        {byState ? <Places title="Where they live" figures={byState.groups} asOf={byState.asOf} counted="state" /> : null}
      </div>
    </UscisFigurePart>
  );
}

const SERIES = [
  { key: "renewal.approved", label: "Renewals approved" },
  { key: "renewal.denied", label: "Renewals denied" },
  { key: "initial.approved", label: "First requests approved" },
  { key: "initial.denied", label: "First requests denied" },
] as const;

export function DacaRequestsByYear({ requests }: { requests: DacaRequests | null }) {
  if (!requests) return null;
  const years = new Map<string, FigurePoint>();
  for (const f of requests.periods) {
    if (f.span !== "fiscal_year" && f.span !== "year_to_date") continue;
    if (f.item !== "initial" && f.item !== "renewal") continue;
    const soFar = f.span === "year_to_date";
    const point = years.get(f.period) ?? {
      key: f.period,
      label: `FY${f.period}${soFar ? " so far" : ""}`,
      // A fiscal year ends in September; the year so far ends with the report's quarter.
      month: soFar ? requests.report.quarterEnd.slice(0, 7) : `${f.period}-09`,
      cells: {},
    };
    // One row of the search holds this year's counts for one kind of request.
    const href = searchOn()
      ? searchRows("uscis-daca-requests", { counted: "period", request: f.item, fy: f.period, covers: f.span })
      : undefined;
    point.cells[`${f.item}.${f.measure}`] = { ...cell(f), href };
    years.set(f.period, point);
  }
  // A year the reports hold no count for at all draws nothing and says nothing.
  const points = [...years.values()].filter((p) => Object.values(p.cells).some((c) => c?.value !== null)).sort((a, b) => (a.key < b.key ? -1 : 1));
  const lead = [...points].reverse().find((p) => !p.label.endsWith("so far")) ?? points.at(-1);
  const renewal = (measure: string) => requests.periods.find((f) => f.item === "renewal" && f.measure === measure && f.period === lead?.key);
  const approved = renewal("approved");
  const denied = renewal("denied");
  if (!lead || !approved || !denied) return null;
  return (
    <UscisFigurePart
      id="requests"
      foldOnPhone
      foldOnWide
      title="Are DACA renewals being approved?"
      answer={`In ${lead.label}, USCIS approved ${countWords(approved)} DACA renewals and denied ${countWords(denied)}. A fiscal year runs from October to September.`}
      chart={{ kind: "bars", label: "DACA requests decided each fiscal year", periodName: "Fiscal year", noun: "requests", series: SERIES, points }}
      source={{ label: "USCIS's DACA requests report (Form I-821D)", href: DATA_PAGE, quarterEnd: requests.report.quarterEnd }}
    />
  );
}
