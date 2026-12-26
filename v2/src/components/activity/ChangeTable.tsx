"use client";

import { ROW_LINK } from "@/components/entities/caseRows";
import { IntentLink } from "@/components/ui/intent-link";
import { PendingLink } from "@/components/ui/pending-link";

import { SortableHeader, SortableSortBox } from "@/components/tools/SortableHeader";
import { CaseStatusChip } from "@/components/ui/badge";
import type { SortState } from "@/lib/tableSort";
// One line, deliberately: no-server-only-in-client.test.ts checks each import
// line on its own, so a type import wrapped over several lines reads as a
// runtime import of a "server-only" module.
import type { CaseChange } from "@/lib/db/changes";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PROGRAM_LABEL } from "@/lib/changeProgram";
import { prettyStatus } from "@/lib/statusTone";
import { shortDate } from "@convex/lib/months";
import { entityHref } from "@/lib/entityPayload";
import { ScrollBox } from "@/components/ui/scroll-box";

// The columns live with the list's rules, because the route sorts by them too (src/lib/lists/activityList.ts).
import { CHANGE_COLUMNS, CHANGE_COLUMNS_WITH_DAY } from "@/lib/lists/activityList";
export { CHANGE_COLUMNS, CHANGE_COLUMNS_WITH_DAY };

/**
 * Which cases DOL moved, one row each, sortable on every column.
 *
 * THE TRANSITION IS THE POINT, SO BOTH ENDS ARE COLUMNS. A status on its own
 * cannot tell an RFI being issued apart from one being answered: both rows say
 * "RFI ISSUED" somewhere. `ANALYST REVIEW -> RFI ISSUED` and
 * `RFI ISSUED -> ANALYST REVIEW` are opposite events, which is the whole
 * reason this reads from the event table rather than from a status column, and
 * why "changed from" and "changed to" sort independently.
 *
 * NO WHITESPACE TEXT NODE MAY SIT BETWEEN CELLS. A JSX space expression placed
 * after a closing cell tag is a text node whose parent is the row, which is
 * invalid HTML and a hydration error; a separator has to live inside the cell
 * instead. `no-whitespace-in-table-rows.test.ts` is the gate, and it matches on
 * the file's text - so quoting the offending form in a comment trips it, which
 * is how this very docstring first failed it.
 */
export function ChangeTable({
  rows,
  sort,
  onSort,
  caption,
  sortable = true,
  showDay = false,
}: {
  rows: CaseChange[];
  sort: SortState;
  onSort: (key: string) => void;
  caption: string;
  /** False while the rows are only the prerendered head of the day. */
  sortable?: boolean;
  /** True for a range of days: the day each change was seen leads the row. */
  showDay?: boolean;
}) {
  return (
    <>
    {sortable ? <SortableSortBox columns={showDay ? CHANGE_COLUMNS_WITH_DAY : CHANGE_COLUMNS} sort={sort} onSort={onSort} className="mt-4 sm:flex xl:hidden" /> : null}{" "}
    <ScrollBox cue label={caption} className="mt-4">
      <table className="w-full border-collapse xl:min-w-[1040px] text-left text-base">
        <caption className="sr-only">{caption}</caption>
        <SortableHeader
          columns={showDay ? CHANGE_COLUMNS_WITH_DAY : CHANGE_COLUMNS}
          sort={sort}
          onSort={onSort}
          disabled={!sortable}
        />
        <tbody translate="no" className="bg-card">
          {rows.map((c) => (
            <tr
              // One case can move twice inside a range, so the day and the new status are part of the key.
              key={`${c.program}:${c.caseNumber}:${c.observedOn}:${c.toStatus}`}
              className="border-t-2 border-border/30 align-top"
            >
              {/* A SEPARATOR INSIDE EVERY CELL. JSX puts nothing between
                  sibling cells, so a row reached extractors as one run:
                  "G-100-25269-338692PERMAbercrombie & Fitch...2025-09-26DENIED".
                  270 pairs on this page in the rendered sweep while the
                  source gate stayed green, because it cannot see .map()
                  output. It goes INSIDE the cell, before the closing tag: a
                  whitespace text node whose parent is <tr> is invalid HTML and
                  React warns it breaks hydration, which
                  no-whitespace-in-table-rows.test.ts pins. */}
              {showDay ? (
                <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-xl:hidden">
                  {c.observedOn}{" "}
                </td>
              ) : null}
              <td className="px-3 py-3 font-mono text-base sm:whitespace-nowrap">
                {/* PendingLink: the case page asks DOL live for a case it doesn't hold, seconds of a press that
                    looked ignored. The dot holds its place, so the column never widens under the press. */}
                <PendingLink
                  href={`/perm-case-status?case=${encodeURIComponent(c.caseNumber)}`}
                  className={ROW_LINK}
                >
                  {c.caseNumber}
                </PendingLink>{" "}
                <FoldedFigures
                  wrap
                  className="whitespace-normal font-sans sm:flex xl:hidden"
                  items={[
                    { key: "seen", label: "Seen", value: showDay ? (shortDate(c.observedOn) ?? c.observedOn) : null },
                    { key: "program", label: "Program", value: PROGRAM_LABEL[c.program] },
                    { key: "employer", label: "Employer", value: c.employerName ? (c.employerSlug ? <IntentLink href={entityHref("employer", c.employerSlug)} className="link">{c.employerName}</IntentLink> : c.employerName) : "Not named in the live record yet" },
                    { key: "title", label: "Job title", value: c.jobTitle },
                    { key: "filed", label: "Filed", value: c.filingDate ? (shortDate(c.filingDate) ?? c.filingDate) : c.filingDate },
                    { key: "from", label: "Changed from", value: c.fromStatus ? prettyStatus(c.fromStatus) : c.fromStatus },
                  ]}
                />
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                <CaseStatusChip status={c.toStatus} />{" "}
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm text-soft max-xl:hidden">
                {PROGRAM_LABEL[c.program]}{" "}
              </td>
              <td className="px-3 py-3 font-bold max-xl:hidden">
                {c.employerName && c.employerSlug ? (
                  <IntentLink href={entityHref("employer", c.employerSlug)} className="link -my-3 inline-flex min-h-11 items-center">
                    {c.employerName}
                  </IntentLink>
                ) : (
                  c.employerName ?? (
                    <span className="font-normal text-muted-foreground">
                      Not named in the live record yet
                    </span>
                  )
                )}{" "}
              </td>
              <td className="px-3 py-3 text-soft max-xl:hidden">{c.jobTitle ?? ""}{" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-xl:hidden">
                {c.filingDate ?? ""}{" "}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-sm text-muted-foreground max-xl:hidden">
                {c.fromStatus ? prettyStatus(c.fromStatus) : null}{" "}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
    </>
  );
}

