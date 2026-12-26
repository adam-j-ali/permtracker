import { BarRows } from "@/components/data/BarRows";
import { barRow, byCount, cell, countWords, quarterPoint } from "@/components/uscis/figurePoints";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import { ListPages } from "@/components/ui/list-pages";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import type { TpsApplications } from "@/lib/db/uscisFigures";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";

/** "Yemen", "Yemen and Syria", "Yemen, Syria and Sudan". */
const inWords = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

/** TPS applications (Form I-821) from USCIS's quarterly report: each quarter's decisions, and approvals by country. */

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";
const TOP = 10;
const SERIES = [
  { key: "received", label: "Received" },
  { key: "approved", label: "Approved" },
  { key: "denied", label: "Denied" },
] as const;

export function TpsDecisions({ tps }: { tps: TpsApplications | null }) {
  if (!tps) return null;
  const quarters = new Map<string, FigurePoint>();
  for (const f of tps.history) {
    const at = f.span === "quarter" ? quarterPoint(f.period) : null;
    if (!at) continue;
    const point = quarters.get(f.period) ?? { key: f.period, label: at.label, month: at.month, cells: {} };
    point.cells[f.measure] = cell(f);
    quarters.set(f.period, point);
  }
  const points = [...quarters.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  const newest = points.at(-1);
  const at = (measure: string) => tps.history.find((f) => f.measure === measure && f.period === newest?.key);
  const approved = at("approved");
  const denied = at("denied");
  if (!newest || !approved || !denied) return null;
  const soFar = tps.report.quarter < 4;
  const held = tps.countries
    // The year's own row alone (whole, or so far): never a quarter beside it.
    .filter((f) => f.measure === "approved" && f.period === String(tps.report.fy) && (f.span === "fiscal_year" || f.span === "year_to_date"))
    .sort(byCount);
  // A country with none approved draws no bar: they're named together in a sentence.
  const countries = held.filter((f) => !(f.kind === "counted" && f.value === 0)).slice(0, TOP);
  const none = held.filter((f) => f.kind === "counted" && f.value === 0).map((f) => f.item);
  const names = tps.countries.map((f) => f.item);
  // The bar is the year's own row, so the search is asked for that period's row alone.
  const rowsOf = (f: (typeof countries)[number]) =>
    searchOn() && onlyName(f.item, names)
      ? searchRows("uscis-tps", { country: f.item, covers: f.span, fy: String(tps.report.fy) })
      : undefined;
  const title = `Approved by country, FY${tps.report.fy}${soFar ? " so far" : ""}`;
  return (
    <UscisFigurePart
      id="decisions"
      foldOnWide
      title="How many TPS applications are approved?"
      answer={`From ${newest.label}, USCIS approved ${countWords(approved)} TPS applications and denied ${countWords(denied)}.`}
      chart={{ kind: "table", label: "TPS applications each quarter", periodName: "Quarter", noun: "applications", series: SERIES, points }}
      tablePages={{ id: "tps-quarters", noun: "quarters", phonePerPage: 4 }}
      source={{ label: "USCIS's TPS applications report (Form I-821)", href: DATA_PAGE, quarterEnd: tps.report.quarterEnd }}
    >
      {countries.length > 0 ? (
        <div className="mt-8 max-w-xl">
          <h3 className="font-heading text-lg font-bold">{title}</h3>{" "}
          <BarRows
            id="tps-countries"
            className="mt-3"
            label={title}
            rows={countries.map((f) => ({ ...barRow(f.item, f.item, f), href: rowsOf(f) }))}
          />{" "}
          {/* A wide screen shows every country; a phone pages them. */}
          <ListPages listId="tps-countries" total={countries.length} phonePerPage={5} paramKey="approved" noun="approved countries" />{" "}
          {none.length > 0 ? <p className="mt-3 text-base">{`None approved for ${inWords(none)}.`}</p> : null}
        </div>
      ) : null}
    </UscisFigurePart>
  );
}
