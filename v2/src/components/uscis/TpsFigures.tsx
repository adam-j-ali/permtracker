import { BarRows } from "@/components/data/BarRows";
import { countWords, quarterPoint } from "@/components/uscis/figurePoints";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import type { TpsApplications } from "@/lib/db/uscisFigures";
import { figureText } from "@/lib/uscisFigures";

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
    point.cells[f.measure] = f;
    quarters.set(f.period, point);
  }
  const points = [...quarters.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  const newest = points.at(-1);
  const approved = newest?.cells.approved;
  const denied = newest?.cells.denied;
  if (!newest || !approved || !denied) return null;
  const soFar = tps.report.quarter < 4;
  const countries = tps.countries
    .filter((f) => f.measure === "approved" && f.span !== "quarter")
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
    .slice(0, TOP);
  const title = `Approved by country, FY${tps.report.fy}${soFar ? " so far" : ""}`;
  return (
    <UscisFigurePart
      id="decisions"
      title="How many TPS applications are approved?"
      answer={`From ${newest.label}, USCIS approved ${countWords(approved)} TPS applications and denied ${countWords(denied)}.`}
      chart={{ kind: "line", label: "TPS applications each quarter", periodName: "Quarter", noun: "applications", series: SERIES, points }}
      source={{ label: "USCIS's TPS applications report (Form I-821)", href: DATA_PAGE, quarterEnd: tps.report.quarterEnd }}
    >
      {countries.length > 0 ? (
        <div className="mt-8 max-w-xl">
          <h3 className="font-heading text-lg font-bold">{title}</h3>{" "}
          <BarRows
            className="mt-3"
            label={title}
            rows={countries.map((f) => ({ key: f.item, label: f.item, value: f.value, text: figureText(f), nullText: figureText(f) }))}
          />
        </div>
      ) : null}
    </UscisFigurePart>
  );
}
