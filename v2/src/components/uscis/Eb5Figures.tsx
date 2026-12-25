import { BarRows } from "@/components/data/BarRows";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { barRow, byCount, cell } from "@/components/uscis/figurePoints";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import type { Eb5Receipts } from "@/lib/db/uscisFigures";
import { formatInt } from "@/lib/format";
import { addFigures, type UscisFigure } from "@/lib/uscisFigures";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * EB-5 petitions USCIS received, on the I-526 and I-526E pages: each month, then the newest fiscal year by investment
 * category and by country of birth. A category's name changed in FY2026, so none is drawn as one line across years.
 */

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";

/** Each country's petitions in the newest year, over every category, "at least" where a count was withheld. */
function byCountry(figures: readonly UscisFigure[]) {
  const countries = new Map<string, UscisFigure[]>();
  for (const f of figures) countries.set(f.item2, [...(countries.get(f.item2) ?? []), f]);
  return [...countries]
    .flatMap(([country, list]) => {
      const sum = addFigures(list);
      return sum ? [{ key: country, label: country, value: sum.atLeast, text: `${sum.exact ? "" : "At least "}${formatInt(sum.atLeast)}` }] : [];
    })
    .sort((a, b) => b.value - a.value);
}

export function Eb5Figures({ form, data }: { form: "I-526" | "I-526E"; data: Eb5Receipts | null }) {
  if (!data) return null;
  const fy = String(data.report.fy);
  const inYear = (f: UscisFigure) => f.span !== "month" && f.period === fy;
  // The search holds every month's petitions by category and country, which add up to these counts.
  const rowsOf = (filters: Record<string, string>) => (searchOn() ? searchRows("uscis-eb5-receipts", { form, ...filters }) : undefined);
  const points: FigurePoint[] = data.total
    .filter((f) => f.span === "month")
    .map((f) => ({ key: f.period, label: monthYear(f.period) ?? f.period, month: f.period, cells: { received: { ...cell(f), href: rowsOf({ month: f.period }) } } }));
  const year = data.total.find(inYear);
  if (!year || year.kind !== "counted" || points.length === 0) return null;
  const through = data.report.quarter < 4 ? `, through ${longDate(data.report.quarterEnd)}` : "";
  // The tallest month, named, so a spike in the monthly columns is told what it is.
  const busiest = data.total.reduce<UscisFigure | null>((top, f) => (f.span === "month" && f.kind === "counted" && (top?.kind !== "counted" || f.value > top.value) ? f : top), null);
  const categories = data.categories.filter(inYear).sort(byCount);
  const inFy = `${Number(fy) - 1}-10..${fy}-09`;
  const countryNames = data.countries.map((f) => f.item2);
  const categoryNames = data.categories.map((f) => f.item);
  const countries = byCountry(data.countries.filter(inYear)).map((c) => ({
    ...c,
    href: onlyName(c.key, countryNames) ? rowsOf({ country: c.key, month: inFy }) : undefined,
  }));
  return (
    <UscisFigurePart
      id="eb5"
      title={`Who's filing the ${form}?`}
      answer={`USCIS received ${formatInt(year.value)} ${form} petitions in FY${fy}${through}. A fiscal year runs from October to September.${busiest?.kind === "counted" ? ` The busiest month the reports hold is ${monthYear(busiest.period)}, with ${formatInt(busiest.value)}.` : ""}`}
      chart={{
        kind: "bars",
        label: `${form} petitions received each month`,
        periodName: "Month",
        noun: "petitions",
        series: [{ key: "received", label: "Received" }],
        points,
      }}
      source={{ label: `USCIS's EB-5 petitions report (Forms I-526 and I-526E)`, href: DATA_PAGE, quarterEnd: data.report.quarterEnd }}
    >
      <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2 [&>*]:min-w-0">
        {categories.length > 0 ? (
          <div>
            <h3 className="font-heading text-lg font-bold">{`By investment category, FY${fy}`}</h3>{" "}
            <BarRows className="mt-3" label={`${form} petitions by investment category, FY${fy}`} rows={categories.map((f) => ({ ...barRow(f.item, f.item, f), href: onlyName(f.item, categoryNames) ? rowsOf({ category: f.item, month: inFy }) : undefined }))} />
          </div>
        ) : null}{" "}
        {countries.length > 0 ? (
          <div>
            <h3 className="font-heading text-lg font-bold">{`By country of birth, FY${fy}`}</h3>{" "}
            <BarRows className="mt-3" label={`${form} petitions by country of birth, FY${fy}`} rows={countries} />
          </div>
        ) : null}
      </div>
    </UscisFigurePart>
  );
}
