import { BarRows, type BarRow } from "@/components/data/BarRows";
import { cell, countWords, quarterPoint, shareApproved, shareSentence, shareTrend } from "@/components/uscis/figurePoints";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import type { WaiverApplications } from "@/lib/db/uscisFigures";
import { formatWholeShare } from "@/lib/format";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { FORM_FACES } from "@/lib/uscisFormFaces";
import type { UscisFigure } from "@/lib/uscisFigures";

/**
 * USCIS's quarterly waiver report on the I-192, I-212, I-601 and I-612 pages: how many of that form's decisions were
 * approvals, quarter by quarter, and the newest quarter for every waiver form side by side. These pages have no
 * quarterly count of their own.
 */

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";
const SERIES = [
  { key: "received", label: "Received" },
  { key: "approved", label: "Approved" },
  { key: "denied", label: "Denied" },
  { key: "pending", label: "Waiting at the quarter's end" },
] as const;

/** The forms this report is drawn for. */
export type WaiverForm = "I-192" | "I-212" | "I-601" | "I-612";
const WAIVER_FORMS: ReadonlySet<string> = new Set<WaiverForm>(["I-192", "I-212", "I-601", "I-612"]);
export const isWaiverForm = (form: string): form is WaiverForm => WAIVER_FORMS.has(form);

/** The newest quarter's count of one form's applications waiting at its end; null where the report withholds it. */
export function waiverWaiting(data: WaiverApplications | null, form: WaiverForm): { quarter: string; waiting: number } | null {
  const newest = quartersOf((data?.forms ?? []).filter((f) => f.item === form)).at(-1);
  const waiting = newest?.cells.pending?.value;
  return newest && waiting != null ? { quarter: newest.label, waiting } : null;
}

/** The report's waiver forms that have no page here, in plain words from the report's own titles. */
const OTHER_FORMS: Readonly<Record<string, string>> = {
  "I-191": "Relief under the old section 212(c)",
  "I-193": "Waiver of a passport or visa",
  "I-602": "Refugee's waiver of inadmissibility",
};

/** Fewer decisions than this in a quarter and one or two cases move the share: the counts are said and no bar is drawn. */
const SHARE_MIN_DECIDED = 100;

/** One form's rows as chart points, a quarter each, oldest first. */
function quartersOf(figures: readonly UscisFigure[]): FigurePoint[] {
  const quarters = new Map<string, FigurePoint>();
  for (const f of figures) {
    const at = f.span === "quarter" ? quarterPoint(f.period) : null;
    if (!at) continue;
    const point = quarters.get(f.period) ?? { key: f.period, label: at.label, month: at.month, cells: {} };
    point.cells[f.measure] = cell(f);
    quarters.set(f.period, point);
  }
  return [...quarters.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** The same quarter of the year before: "2026Q4" to "2025Q4". */
const yearBefore = (quarter: string) => `${Number(quarter.slice(0, 4)) - 1}${quarter.slice(4)}`;

export function WaiverFigures({ form, data }: { form: WaiverForm; data: WaiverApplications | null }) {
  if (!data) return null;
  const figures = data.forms.filter((f) => f.item === form);
  const points = quartersOf(figures);
  const newest = points.at(-1);
  const at = (measure: string) => figures.find((f) => f.measure === measure && f.period === newest?.key);
  const approved = at("approved");
  const denied = at("denied");
  if (!newest || !approved || !denied) return null;
  const what = `${form} applications`;
  const share = shareApproved(newest);

  // The newest quarter is "2026Q3": the search counts by fiscal year and quarter.
  const [, fy, q] = /^(\d{4})Q([1-4])$/.exec(newest.key) ?? [];
  const forms = [...new Set(data.forms.map((f) => f.item))];
  const rowsOf = (item: string) =>
    searchOn() && fy && q && onlyName(item, forms) ? searchRows("uscis-waivers", { form: item, fy, quarter: q }) : undefined;
  const rowOf = (key: string, label: string, sub: string | undefined, from: readonly UscisFigure[]): (BarRow & { decided: number }) | null => {
    const point = quartersOf(from).find((p) => p.key === newest.key);
    const [yes, no] = [point?.cells.approved, point?.cells.denied];
    if (!point || !yes || !no) return null;
    const rate = shareApproved(point);
    const decided = (yes.value ?? 0) + (no.value ?? 0);
    const counts = `${yes.text} approved, ${no.text} denied`;
    const drawn = rate !== null && decided >= SHARE_MIN_DECIDED;
    return {
      key,
      label,
      sub: [sub, drawn ? counts : null].filter(Boolean).join(". "),
      value: drawn ? rate * 100 : null,
      text: drawn ? formatWholeShare(rate) : counts,
      nullText: counts,
      tone: key === form ? "primary" : "green",
      decided,
    };
  };
  const rows = forms
    .map((item) => {
      const row = rowOf(item, item, FORM_FACES[item]?.called ?? OTHER_FORMS[item], data.forms.filter((f) => f.item === item));
      return row ? { ...row, href: rowsOf(item) } : null;
    })
    .filter((r) => r !== null)
    // Highest share first; a form with too few decisions for a share comes after them, by its count.
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || b.decided - a.decided);
  const all = rowOf("all", "Every waiver form together", undefined, data.history);

  return (
    <UscisFigurePart
      id="waivers"
      title={`How many ${what} are approved?`}
      answer={`From ${newest.label}, ${shareSentence(newest, what) ?? `USCIS approved ${countWords(approved)} and denied ${countWords(denied)} ${what}`}.`}
      trend={share === null ? undefined : shareTrend(share, shareApproved(points.find((p) => p.key === yearBefore(newest.key))), "a year earlier")}
      chart={{ kind: "bars", label: `${what} each quarter`, periodName: "Quarter", noun: "applications", series: SERIES, points, share: "first" }}
      source={{ label: "USCIS's waiver applications report", href: DATA_PAGE, quarterEnd: data.report.quarterEnd }}
    >
      {rows.length > 1 ? (
        <div className="mt-8 max-w-xl">
          <h3 className="font-heading text-lg font-bold">{`Approved of those decided, by waiver form, ${newest.label}`}</h3>{" "}
          <BarRows className="mt-3" label={`Share of waivers approved by form, ${newest.label}`} max={100} rows={all ? [...rows, all] : rows} />
        </div>
      ) : null}
    </UscisFigurePart>
  );
}
