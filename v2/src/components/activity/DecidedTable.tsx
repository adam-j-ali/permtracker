"use client";

import { ROW_LINK } from "@/components/entities/caseRows";
import { useRef, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { PendingLink } from "@/components/ui/pending-link";

import { SortableHeader, SortableSortBox } from "@/components/tools/SortableHeader";
import type { SortState } from "@/lib/tableSort";
import { DECIDED_COLUMNS } from "@/lib/lists/activityList";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PROGRAM_LABEL } from "@/lib/changeProgram";
// One line, deliberately: no-server-only-in-client.test.ts checks each import
// line on its own, so a type import wrapped over several lines reads as a
// runtime import of a "server-only" module.
import type { DecidedCase } from "@/lib/db/decidedDays";
import { YearlyPayNote } from "@/components/data/YearlyPayNote";
import { CaseStatusChip } from "@/components/ui/badge";
import { entityHref } from "@/lib/entityPayload";
import { dolCountry } from "@/lib/dolCountry";
import { workerStatus } from "@/lib/workerStatus";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";

/**
 * A wage, with the period DOL quoted it per.
 *
 * NEVER ANNUALISED ON THE PAGE. The amount is printed as DOL published it,
 * with its unit (PERM rows say nothing: `perm_cases` stores the wage yearly
 * and carries no unit). The SORT compares yearly figures (`comparableWage`),
 * so an hourly rate isn't ranked against salaries as if it were one.
 */
function wageText(c: DecidedCase): string {
  if (c.wage === null) return "";
  const n = c.wage.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: c.wage < 1000 ? 2 : 0,
  });
  return c.wageUnit ? `${n} / ${c.wageUnit.toLowerCase()}` : n;
}

// The columns live with the list's rules, because the route sorts by them too (src/lib/lists/activityList.ts).
export { DECIDED_COLUMNS };

/**
 * The cases DOL decided on the chosen dates, from the quarterly files.
 *
 * A SEPARATE TABLE FROM `ChangeTable`, NOT A WIDER ONE. That table shows a
 * TRANSITION, with a from and a to, because a status alone cannot tell an RFI
 * being issued apart from one being answered. This one shows an OUTCOME on a
 * date DOL published, and it carries four columns the live record does not
 * have at all. Rendering both shapes through one table would mean half the
 * columns are always blank and the reader cannot tell which half is missing
 * because DOL withholds it and which because nothing happened.
 *
 * NO WHITESPACE TEXT NODE MAY SIT BETWEEN CELLS. A JSX space expression placed
 * after a closing cell tag is a text node whose parent is the row, which is
 * invalid HTML and a hydration error; the separator lives inside the cell
 * instead. `no-whitespace-in-table-rows.test.ts` is the gate.
 */
/**
 * Rows a page in the decided table: fifty on a wide screen (the owner's call, Oct 21 2026) and ten on a phone, where
 * fifty of these rows ran six screens, until the reader picks a size.
 */
export const DECIDED_PAGE = { wide: 50, narrow: 10 } as const;

/** A page the route cut (/api/decided-cases): which page it is, how many there are, and the size choice. */
export interface DecidedPaging {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  total: number;
  perPage: number;
  per: { per: number; options: readonly number[]; setPer: (n: number) => void };
  /** The next page is on its way: the rows in hand stay, dimmed. */
  busy?: boolean;
}

export function DecidedTable({
  rows,
  sort,
  onSort,
  caption,
  sortable = true,
  paging,
}: {
  rows: DecidedCase[];
  sort: SortState;
  onSort: (key: string) => void;
  caption: string;
  sortable?: boolean;
  /** The route paged the list and `rows` is the page; without it the table pages `rows` itself. */
  paging?: DecidedPaging;
}) {
  // A page for the screen; a new day or a new order starts at page 1.
  const local = usePagedRows(rows, DECIDED_PAGE);
  const [seen, setSeen] = useState(rows);
  if (!paging && seen !== rows) {
    setSeen(rows);
    local.setPage(1);
  }
  const paged = paging
    ? { page: paging.page, pageCount: paging.pageCount, setPage: paging.onPage, shown: rows, perPage: paging.perPage, per: paging.per }
    : local;
  const total = paging ? paging.total : rows.length;
  const top = useRef<HTMLDivElement>(null);
  return (
    <>
    <div ref={top} className="mt-4 scroll-mt-28">
    {sortable ? <SortableSortBox columns={DECIDED_COLUMNS} sort={sort} onSort={onSort} className="mb-3" /> : null}{" "}
    <ScrollBox cue label={caption}>
      <table className="w-full border-collapse sm:min-w-[1720px] text-left text-base">
        <caption className="sr-only">{caption}</caption>
        <SortableHeader
          columns={DECIDED_COLUMNS}
          sort={sort}
          onSort={onSort}
          disabled={!sortable}
        />
        <tbody
          translate="no"
          aria-busy={paging?.busy ? true : undefined}
          className={paging?.busy ? "bg-card opacity-60" : "bg-card"}
        >
          {paged.shown.map((c) => (
            <tr
              key={`${c.program}:${c.caseNumber}`}
              className="border-t-2 border-border/30 align-top"
            >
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
                  className="whitespace-normal font-sans"
                  items={[
                    { key: "program", label: "Program", value: PROGRAM_LABEL[c.program] },
                    { key: "decided", label: "Decided", value: c.decidedOn },
                    { key: "employer", label: "Employer", value: c.employerSlug ? <IntentLink href={entityHref("employer", c.employerSlug)} className="link">{c.employerName}</IntentLink> : c.employerName },
                    { key: "title", label: "Job title", value: c.jobTitle },
                    { key: "soc", label: "Occupation", value: c.socTitle ?? c.socCode },
                    { key: "state", label: "State", value: c.state },
                    { key: "city", label: "City", value: c.worksiteCity },
                    { key: "wage", label: "Wage", value: c.wage === null ? null : <>{wageText(c)} <YearlyPayNote wage={c.wage} unit={c.wageUnit} short /></> },
                    { key: "firm", label: "Law firm", value: c.attorneySlug ? <IntentLink href={entityHref("attorney", c.attorneySlug)} className="link">{c.attorneyName}</IntentLink> : c.attorneyName },
                    { key: "citizenship", label: "Citizenship", value: c.citizenship && dolCountry(c.citizenship) },
                    { key: "visa", label: "Visa", value: c.visaClass && workerStatus(c.visaClass) },
                    { key: "education", label: "Education", value: c.education },
                  ]}
                />
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm text-soft max-sm:hidden">
                {PROGRAM_LABEL[c.program]}{" "}
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-sm:hidden">
                {c.decidedOn}{" "}
              </td>
              <td className="px-3 py-3 font-bold max-sm:hidden">
                {c.employerSlug ? (
                  <IntentLink
                    href={entityHref("employer", c.employerSlug)}
                    className="link -my-3 inline-flex min-h-11 items-center"
                  >
                    {c.employerName}
                  </IntentLink>
                ) : (
                  (c.employerName ?? "")
                )}{" "}
              </td>
              <td className="px-3 py-3 text-soft max-sm:hidden">{c.jobTitle ?? ""}{" "}</td>
              <td className="px-3 py-3 text-sm text-soft max-sm:hidden">
                {c.socTitle ?? c.socCode ?? ""}{" "}
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-sm:hidden">
                {c.state ?? ""}{" "}
              </td>
              <td className="px-3 py-3 text-sm text-soft max-sm:hidden">
                {c.worksiteCity ?? ""}{" "}
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm tabular-nums max-sm:hidden">
                {wageText(c)}{" "}
                <YearlyPayNote wage={c.wage} unit={c.wageUnit} short />
              </td>
              <td className="px-3 py-3 text-sm text-soft max-sm:hidden">
                {c.attorneySlug ? (
                  <IntentLink
                    href={entityHref("attorney", c.attorneySlug)}
                    className="link"
                  >
                    {c.attorneyName}
                  </IntentLink>
                ) : (
                  (c.attorneyName ?? "")
                )}{" "}
              </td>
              <td className="px-3 py-3 text-sm text-soft max-sm:hidden">{c.citizenship ? dolCountry(c.citizenship) : ""}{" "}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-sm max-sm:hidden">{c.visaClass ? workerStatus(c.visaClass) : ""}{" "}</td>
              <td className="px-3 py-3 text-sm text-soft max-sm:hidden">{c.education ?? ""}{" "}</td>
              <td className="whitespace-nowrap px-3 py-3">
                <CaseStatusChip status={c.status} />{" "}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
    </div>{" "}
    <Pagination
      page={paged.page}
      pageCount={paged.pageCount}
      onPage={paged.setPage}
      total={total}
      perPage={paged.perPage}
      per={paged.per}
      noun="decided cases"
      label="Pages of decided cases"
      scrollTo={top}
      className="mt-5"
    />
    </>
  );
}
