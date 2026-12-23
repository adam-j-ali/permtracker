import { BarRows } from "@/components/data/BarRows";
import { barRow, byCount, cell, countWords, quarterPoint } from "@/components/uscis/figurePoints";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import type { WaiverApplications } from "@/lib/db/uscisFigures";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";

/**
 * USCIS's quarterly waiver report: every waiver form together on the I-601's page, and one form's own row on the
 * I-212's and I-612's. These pages have no quarterly count of their own.
 */

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";
const SERIES = [
  { key: "received", label: "Received" },
  { key: "approved", label: "Approved" },
  { key: "denied", label: "Denied" },
  { key: "pending", label: "Waiting at the quarter's end" },
] as const;

export function WaiverFigures({ form, data }: { form: "I-601" | "I-212" | "I-612"; data: WaiverApplications | null }) {
  if (!data) return null;
  const every = form === "I-601";
  const figures = every ? data.history : data.forms.filter((f) => f.item === form);
  const quarters = new Map<string, FigurePoint>();
  for (const f of figures) {
    const at = f.span === "quarter" ? quarterPoint(f.period) : null;
    if (!at) continue;
    const point = quarters.get(f.period) ?? { key: f.period, label: at.label, month: at.month, cells: {} };
    point.cells[f.measure] = cell(f);
    quarters.set(f.period, point);
  }
  const points = [...quarters.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  const newest = points.at(-1);
  const at = (measure: string) => figures.find((f) => f.measure === measure && f.period === newest?.key);
  const approved = at("approved");
  const denied = at("denied");
  if (!newest || !approved || !denied) return null;
  const what = every ? "waiver applications, across every waiver form" : `${form} applications`;
  const byForm = every ? data.forms.filter((f) => f.period === newest.key && f.measure === "approved").sort(byCount) : [];
  // The newest quarter is "2026Q3": the search counts by fiscal year and quarter.
  const [, fy, q] = /^(\d{4})Q([1-4])$/.exec(newest.key) ?? [];
  const forms = byForm.map((f) => f.item);
  const rowsOf = (item: string) =>
    searchOn() && fy && q && onlyName(item, forms) ? searchRows("uscis-waivers", { form: item, fy, quarter: q }) : undefined;
  return (
    <UscisFigurePart
      id="waivers"
      title={every ? "How many waivers are approved?" : `How many ${form} applications are approved?`}
      answer={`From ${newest.label}, USCIS approved ${countWords(approved)} and denied ${countWords(denied)} ${what}.`}
      chart={{ kind: "bars", label: `${every ? "Waiver" : form} applications each quarter`, periodName: "Quarter", noun: "applications", series: SERIES, points }}
      source={{ label: "USCIS's waiver applications report", href: DATA_PAGE, quarterEnd: data.report.quarterEnd }}
    >
      {byForm.length > 0 ? (
        <div className="mt-8 max-w-xl">
          <h3 className="font-heading text-lg font-bold">{`Approved by form, ${newest.label}`}</h3>{" "}
          <BarRows className="mt-3" label={`Waivers approved by form, ${newest.label}`} rows={byForm.map((f) => ({ ...barRow(f.item, f.item, f), href: rowsOf(f.item) }))} />
        </div>
      ) : null}
    </UscisFigurePart>
  );
}
