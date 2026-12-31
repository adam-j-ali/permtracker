import { BarRows } from "@/components/data/BarRows";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { PendingLink } from "@/components/ui/pending-link";
import { ASYLUM_COUNTS as history, ASYLUM_COUNTS_SET } from "@/lib/asylumOfficeCounts";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";

export const ASYLUM_BY_OFFICE_ID = "asylum-by-office";
export const ASYLUM_BY_OFFICE_LABEL = "Each asylum office";

const FIRST = Object.keys(history.all.waiting).sort()[0]!;
const END = history.end;
const day = (iso: string): string => longDate(iso) ?? iso;

const OFFICES = history.offices
  .map((o) => ({
    id: o.id,
    name: o.name,
    now: o.waiting[END]!,
    before: o.waiting[FIRST]!,
    quarter: o.quarter,
  }))
  .sort((a, b) => b.now - a.now);

/** An office's finished cases are the last three added up; the sentence above the table gives the total. */
const COLUMNS = [
  { id: "filed", label: "Filed" },
  { id: "granted", label: "Granted" },
  { id: "refused", label: "Denied or sent to a judge" },
  { id: "closed", label: "Closed" },
] as const;
// The narrowest phones have no room for these two beside the decisions; they print under the office.
const NARROW_FOLDED = new Set<string>(["filed", "closed"]);

function officeRow(o: { id: string; name: string; quarter: Record<(typeof COLUMNS)[number]["id"], number> }) {
  return (
    <tr key={o.id} className="border-b border-border">
      <th scope="row" className="py-3 pr-2 text-left font-semibold sm:whitespace-nowrap sm:px-3">
        {o.name}{" "}
        <FoldedFigures wrap className="min-[360px]:hidden" items={COLUMNS.filter((c) => NARROW_FOLDED.has(c.id)).map((c) => ({ key: c.id, label: c.label, value: formatInt(o.quarter[c.id]) }))} />
      </th>
      {COLUMNS.map((c) => (
        <td key={c.id} className={`px-1 py-3 text-right tabular-nums sm:px-3 ${NARROW_FOLDED.has(c.id) ? "max-[359px]:hidden" : ""}`}>{formatInt(o.quarter[c.id])}{" "}</td>
      ))}
    </tr>
  );
}

/**
 * I-589s waiting at each asylum office on the last day USCIS published, with FY2022's last day beside each, then what
 * each office did in the last three months. History (scripts/read_asylum_office_counts.py), so every part names its
 * day. Two days and never a line: USCIS lists no workbook for FY2024.
 */
export function AsylumByOffice() {
  const total = history.all;
  const most = OFFICES[0]!;
  return (
    <PageSection id={ASYLUM_BY_OFFICE_ID} title="How many were waiting at each asylum office">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`On ${day(END)}, ${formatInt(total.waiting[END]!)} I-589s were waiting at USCIS's asylum offices, the most of them in ${most.name}. That's the last day USCIS has published by office: as of ${day(history.readOn)}, it had posted nothing newer. So this is history, and an office's count today may be very different.`}
        </KeepWhole>
      </p>{" "}
      <BarRows
        className="mt-5"
        inline
        label={`I-589s waiting at each asylum office on ${day(END)}`}
        rows={OFFICES.map((o) => ({
          key: o.id,
          label: o.name,
          sub: `${formatInt(o.before)} on ${day(FIRST)}`,
          value: o.now,
          text: formatInt(o.now),
          tone: "yellow" as const,
        }))}
      />{" "}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {`Each bar is ${day(END)}. Since January 1, 2024, USCIS counts a case as waiting until its decision is served, so part of the rise can come from that change. The workbook has no separate count for Atlanta or for Newark's Manhattan Branch, and none for San Antonio, which opened in May 2026.`}
      </p>{" "}
      <h3 id="asylum-office-quarter" className="mt-8 font-heading text-lg font-bold">
        What each office did, October to December 2024
      </h3>{" "}
      <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>
          {`The offices finished ${formatInt(total.quarter.finished)} I-589s, and closed ${formatInt(total.quarter.closed)} of those without deciding on asylum, for example because the application was withdrawn, the person missed the interview, or the case wasn't USCIS's to decide.`}
        </KeepWhole>
      </p>{" "}
      <PagedTable
        label="I-589s at each asylum office, October to December 2024"
        className="mt-3 max-w-4xl"
        tableClassName="w-full border-collapse text-sm sm:text-base"
        caption={<caption className="sr-only">What each office did, October to December 2024</caption>}
        headClassName="border-b-2 border-border text-left"
        noun="offices"
        unpaged
        columns={[
          { label: "Office", className: "py-2 pr-2 align-bottom sm:px-3", keys: OFFICES.map((o) => o.name) },
          ...COLUMNS.map((c) => ({
            label: c.label,
            className: `px-1 py-2 text-right align-bottom sm:px-3 ${NARROW_FOLDED.has(c.id) ? "max-[359px]:hidden" : ""}`,
            keys: OFFICES.map((o) => o.quarter[c.id]),
            descending: true,
          })),
        ]}
        rows={OFFICES.map((o) => officeRow(o))}
        foot={officeRow({ id: "all", name: "All offices", quarter: total.quarter })}
      />{" "}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        One application can cover a whole family, and the cases an office finished may have been filed years before. USCIS says these counts may not match its other reports.
      </p>{" "}
      <p className="max-w-3xl text-base leading-relaxed text-soft">
        <a href={history.page} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
          USCIS&apos;s data page, with the workbooks (opens in a new tab)
        </a>{" "}
        <PendingLink href={`/case-search?programs=${ASYLUM_COUNTS_SET}`} className="link flex min-h-11 items-center font-bold">
          Sort, filter and download these counts in the search
        </PendingLink>
      </p>
    </PageSection>
  );
}
