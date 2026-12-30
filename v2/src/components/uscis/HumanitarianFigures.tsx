import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { BarRows } from "@/components/data/BarRows";
import { barRow, cell, countWords, shareApproved, shareSentence, shareTrend } from "@/components/uscis/figurePoints";
import { UscisFigurePart } from "@/components/uscis/UscisFigurePart";
import type { FigurePoint } from "@/components/uscis/UscisFigureChart";
import type { HumanitarianFamily, HumanitarianPetitions, SijTiming } from "@/lib/db/uscisFigures";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * The U, T, VAWA and juvenile (SIJ) reports on their forms' pages: what USCIS decided each fiscal year, and for juvenile
 * petitions how long they're waiting. The page's own quarterly counts answer what's waiting now; these add the years and
 * the share approved of those decided.
 */

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";
const SERIES = [
  { key: "approved", label: "Approved" },
  { key: "denied", label: "Denied" },
  { key: "received", label: "Received" },
  { key: "pending", label: "Waiting at the year's end" },
] as const;

/** `who`: the people the counts add together, said after them. `share`: which view the chart opens on. */
const WORDS: Record<HumanitarianFamily, { id: string; title: string; noun: string; who?: string; share: "first" | "last"; source: string; note?: string }> = {
  u_visa: { id: "u-decisions", title: "How many U visa petitions are approved?", noun: "U visa petitions", who: "victims and family members together", share: "first", source: "USCIS's U visa report (Form I-918)", note: "USCIS says its counts of family members before FY2013 are incomplete." },
  t_visa: { id: "t-decisions", title: "How many T visa applications are approved?", noun: "T visa applications", who: "victims and family members together", share: "first", source: "USCIS's T visa report (Form I-914)" },
  vawa: { id: "vawa-decisions", title: "How many VAWA self-petitions are approved?", noun: "VAWA self-petitions", share: "first", source: "USCIS's VAWA report (Form I-360)" },
  sij: { id: "sij-decisions", title: "How many juvenile (SIJ) petitions are approved?", noun: "special immigrant juvenile petitions", share: "last", source: "USCIS's juvenile petitions report (Form I-360)" },
};

export function PetitionsByYear({ family, data }: { family: HumanitarianFamily; data: HumanitarianPetitions | null }) {
  if (!data) return null;
  const years = new Map<string, FigurePoint>();
  for (const f of data.petitions) {
    if (f.item !== "all" || (f.span !== "fiscal_year" && f.span !== "year_to_date")) continue;
    const soFar = f.span === "year_to_date";
    const point = years.get(f.period) ?? {
      key: f.period,
      label: `FY${f.period}${soFar ? " so far" : ""}`,
      // A fiscal year ends in September; the year so far ends with the report's quarter.
      month: soFar ? data.report.quarterEnd.slice(0, 7) : `${f.period}-09`,
      cells: {},
    };
    // One row of the search holds this year's counts for the petition.
    const href = searchOn()
      ? searchRows("uscis-humanitarian", { petition: family, who: "all", fy: f.period, covers: f.span })
      : undefined;
    point.cells[f.measure] = { ...cell(f), href };
    years.set(f.period, point);
  }
  const points = [...years.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  const lead = [...points].reverse().find((p) => !p.label.endsWith("so far")) ?? points.at(-1);
  const at = (measure: string) => data.petitions.find((f) => f.item === "all" && f.measure === measure && f.period === lead?.key && f.span !== "quarter");
  const approved = at("approved");
  const denied = at("denied");
  if (!lead || !approved || !denied) return null;
  const words = WORDS[family];
  const together = words.who ? `, ${words.who}` : "";
  const before = points[points.indexOf(lead) - 1];
  const share = shareApproved(lead);
  const said =
    shareSentence(lead, words.noun) ?? `USCIS approved ${countWords(approved)} and denied ${countWords(denied)} ${words.noun}`;
  return (
    <UscisFigurePart
      id={words.id}
      title={words.title}
      answer={`In ${lead.label}, ${said}${together}. A fiscal year runs from October to September.`}
      trend={share === null ? undefined : shareTrend(share, shareApproved(before), `in ${before?.label}`)}
      chart={{ kind: "bars", label: `${words.noun} each fiscal year${together}`, periodName: "Fiscal year", noun: "petitions", series: SERIES, points, share: words.share }}
      source={{ label: words.source, href: DATA_PAGE, quarterEnd: data.report.quarterEnd }}
    >
      {words.note ? <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">{words.note}</p> : null}
    </UscisFigurePart>
  );
}

/** Shortest wait first: each row's name starts with its number of days. */
const firstNumber = (s: string) => Number(/\d+/.exec(s)?.[0] ?? 0);

export function SijWaits({ timing }: { timing: SijTiming | null }) {
  if (!timing) return null;
  const total = timing.waiting.find((f) => f.item === "Total");
  const buckets = timing.waiting.filter((f) => f.item !== "Total").sort((a, b) => firstNumber(a.item) - firstNumber(b.item));
  const months = new Map<string, FigurePoint>();
  for (const f of timing.decisions) {
    if (f.span !== "month" || f.measure !== "average_days") continue;
    const point = months.get(f.period) ?? { key: f.period, label: monthYear(f.period) ?? f.period, month: f.period, cells: {} };
    point.cells[f.item] = cell(f);
    months.set(f.period, point);
  }
  const points = [...months.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  if (!total || points.length === 0) return null;
  return (
    <UscisFigurePart
      id="sij-waits"
      title="How long are juvenile petitions waiting?"
      answer={`${countWords(total)} special immigrant juvenile petitions were waiting on ${longDate(total.period)}.`}
      chart={{
        kind: "line",
        label: "Average days to a decision on juvenile petitions, each month",
        periodName: "Month",
        noun: "days",
        series: [
          { key: "approved", label: "Days to an approval" },
          { key: "denied", label: "Days to a denial" },
        ],
        points,
      }}
      source={{ label: "USCIS's juvenile petitions report to Congress", href: DATA_PAGE, quarterEnd: timing.report.quarterEnd }}
    >
      {buckets.length > 0 ? (
        <div className="mt-8 max-w-xl">
          <h3 className="font-heading text-lg font-bold">How long the waiting ones have waited</h3>{" "}
          <BarRows
            className="mt-3"
            label="Juvenile petitions waiting, by how long"
            rows={buckets.map((f) => barRow(f.item, f.item, f))}
          />
        </div>
      ) : null}
    </UscisFigurePart>
  );
}
