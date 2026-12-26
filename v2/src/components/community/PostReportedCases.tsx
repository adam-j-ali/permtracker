import { OfficeCaseTable, type CaseColumn } from "@/components/community/OfficeCaseTable";
import { ReportedCaseSources } from "@/components/community/ReportedCaseSources";
import { PageSection } from "@/components/data/PageSection";
import { formatInt } from "@/lib/format";
import { shortSourceName, type PostReportedCase } from "@/lib/reportedCases";
import { monthYear, shortDate } from "@convex/lib/months";

/**
 * The cases people reported at one consulate, a row each with its own dates, in the field office pages' table. Only
 * cases posted in public are rows (src/lib/db/communityReports.ts): a report made on this page counts in its figures
 * and is never shown alone, as the Privacy Policy says.
 */

const day = (iso: string | null) => shortDate(iso) ?? monthYear(iso) ?? "Not given";

const COLUMNS: CaseColumn[] = [
  { key: "category", label: "Category", sort: "text", filter: "Category" },
  { key: "priority", label: "Priority date", sort: "date", descending: true, fold: true },
  { key: "complete", label: "NVC accepted the documents", sort: "date", descending: true, fold: true },
  { key: "scheduled", label: "Interview scheduled", sort: "date", descending: true, fold: true },
  { key: "interview", label: "Interview", sort: "date", descending: true },
  { key: "visa", label: "Visa", sort: "date", descending: true, fold: true },
  { key: "source", label: "Reported in", sort: "text", fold: true },
];

/** How a case without a visa day stands, when its report said. */
const STANDS: Readonly<Record<string, string>> = {
  issued: "Issued",
  approved: "Approved",
  refused: "Refused",
  "221g": "Held, 221(g)",
  pending: "Waiting",
};

/** One case's cells, in COLUMNS' order: words only, and nothing that names the case. */
export function postCaseCells(c: PostReportedCase): string[] {
  return [
    c.category ?? "Not given",
    day(c.priorityDate),
    day(c.nvcComplete),
    day(c.scheduledDate),
    day(c.interviewDate),
    c.visaDate ? day(c.visaDate) : ((c.outcome && STANDS[c.outcome]) ?? "Not given"),
    `${c.sources.map(shortSourceName).join(", ")}${c.maybeRepeats > 0 ? " (may repeat another case)" : ""}`,
  ];
}

export function PostReportedCases({ cases, builtAt, postName, foldOnWide = false }: { cases: readonly PostReportedCase[]; builtAt: number | null; postName: string; foldOnWide?: boolean }) {
  if (cases.length === 0) return null;
  const interviewed = cases.filter((c) => c.interviewDate).length;
  const many = cases.length === 1 ? "1 immigrant visa case" : `${formatInt(cases.length)} immigrant visa cases`;
  const newest = cases.reduce<string | null>((a, c) => (c.interviewDate && (a === null || c.interviewDate > a) ? c.interviewDate : a), null);
  return (
    <PageSection
      id="reported-cases"
      title="Cases people reported here"
      foldOnPhone
      foldOnWide={foldOnWide}
      // Said apart from the lede, which shows under it once the part is open.
      foldLine={newest ? `${many}, the newest interview ${shortDate(newest)}.` : `${many}, each with its dates.`}
      lede={`${many} at ${postName}, reported by the people themselves.${interviewed > 0 ? ` ${formatInt(interviewed)} gave an interview day.` : ""}`}
    >
      <ReportedCaseSources cases={cases} builtAt={builtAt} />{" "}
      <OfficeCaseTable
        label={`Every case people reported at ${postName}, newest interview first`}
        noun="cases"
        cellClassName="whitespace-nowrap py-1.5 pr-3 tabular-nums"
        thClassName="py-1.5 pr-3 text-left font-bold"
        headClassName="border-b-2 border-border text-sm text-muted-foreground"
        columns={COLUMNS}
        rows={cases.map(postCaseCells)}
      />
    </PageSection>
  );
}
