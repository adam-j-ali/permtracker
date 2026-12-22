import { BarRows } from "@/components/data/BarRows";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import type { DacaActive, DacaRequests } from "@/lib/db/uscisFigures";
import { formatInt } from "@/lib/format";
import { figureText, type UscisFigure } from "@/lib/uscisFigures";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * DACA from USCIS's quarterly reports: how many people hold it and where from, and what USCIS did with requests each
 * fiscal year. A part is left out while its report hasn't loaded.
 */

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";
const TOP = 10;

/** The biggest places on the newest day, the report's own "Total" row aside. */
function Places({ title, figures, asOf }: { title: string; figures: readonly UscisFigure[]; asOf: string }) {
  const top = figures
    .filter((f) => f.item !== "Total")
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
    .slice(0, TOP);
  if (top.length === 0) return null;
  return (
    <div className="min-w-0">
      <h3 className="font-heading text-lg font-bold">{title}</h3>{" "}
      <BarRows
        className="mt-3"
        label={`${title}, people with DACA on ${longDate(asOf)}`}
        rows={top.map((f) => ({ key: f.item, label: f.item, value: f.value, text: figureText(f), nullText: figureText(f) }))}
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
    cells: { people: f },
  }));
  const newest = active.history.at(-1);
  if (!newest) return null;
  return (
    <UscisFigurePart
      id="holders"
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
        {byCountry ? <Places title="Where they were born" figures={byCountry.groups} asOf={byCountry.asOf} /> : null}{" "}
        {byState ? <Places title="Where they live" figures={byState.groups} asOf={byState.asOf} /> : null}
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
    point.cells[`${f.item}.${f.measure}`] = f;
    years.set(f.period, point);
  }
  const points = [...years.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  const lead = [...points].reverse().find((p) => !p.label.endsWith("so far")) ?? points.at(-1);
  const approved = lead?.cells["renewal.approved"];
  const denied = lead?.cells["renewal.denied"];
  if (!lead || !approved || !denied) return null;
  const count = (f: Pick<UscisFigure, "value" | "withheld">) => (f.value === null ? "a count it withheld" : formatInt(f.value));
  return (
    <UscisFigurePart
      id="requests"
      title="Are DACA renewals being approved?"
      answer={`In ${lead.label}, USCIS approved ${count(approved)} DACA renewals and denied ${count(denied)}. A fiscal year runs from October to September.`}
      chart={{ kind: "bars", label: "DACA requests decided each fiscal year", periodName: "Fiscal year", noun: "requests", series: SERIES, points }}
      source={{ label: "USCIS's DACA requests report (Form I-821D)", href: DATA_PAGE, quarterEnd: requests.report.quarterEnd }}
    />
  );
}
