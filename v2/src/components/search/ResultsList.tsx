"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { Fragment } from "react";

import type { SearchCase } from "./searchParts";
import { CaseStatusChip } from "@/components/ui/badge";
import { IntentLink } from "@/components/ui/intent-link";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import { SortMark } from "@/components/ui/sort-mark";
import { caseHref } from "@/lib/caseLinks";
import { entityHref } from "@/lib/entityPayload";
import { formatDollars, formatInt } from "@/lib/format";
import { PROGRAM_ONE, SOURCE_LABEL } from "@/lib/search/address";
import type { Program, Sort, Source } from "@/lib/search/query";
import { RECEIVED_DAYS_ON } from "@/lib/search/receivedDays";
import { daysBetween } from "@/lib/time";
import { upperFirst } from "@convex/lib/format";
import { shortDate, monthAbbrWords } from "@convex/lib/months";
import { cn } from "@/lib/utils";
import { statusShown } from "@/lib/search/words";
import { prettyStatus } from "@/lib/statusTone";
import { worksitePhrase } from "@/lib/seasonalDetails";
import { seasonalForm } from "@/lib/seasonalForms";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { formatWage } from "@/lib/wageFormat";
import { dolCountry } from "@/lib/dolCountry";
import { workerStatus } from "@/lib/workerStatus";
import { YearlyPayNote } from "@/components/data/YearlyPayNote";

/**
 * A page of cases: on a wide screen a table where every field a row shows sorts both ways (Dec 9 2026: the case
 * number, its status, the employer, the job, the occupation, the worksite, the law firm, the visa, the dates, the days
 * and the wage, and a receipt's form and the day it last moved), each sort read through its own index by the search;
 * on a phone a short card per case (number and status, then who, then when), with the sort above it in the page's sort
 * control.
 *
 * Every case says which sources hold it (DOL's file, its live record, a job posting, a reader's report), its number
 * opens its own page (which shows each source side by side), and a decision day our check saw before DOL published
 * one is marked "seen", with the line that says what that means under the list.
 *
 * What the old lists of each program showed stays (Dec 9 2026): a seasonal case's form, how long it has held its
 * status, its occupation, worksite, law firm (linked to its page) and visa class, and a wage as filed when it isn't a
 * yearly one. On a phone the card keeps the law firm, the list's only way to the firm's page, as the old rows did.
 *
 * A USCIS receipt our sample checked (Dec 9 2026) shows its form, its block, the month USCIS received it, the day its
 * status last moved and the day the sample last checked it. USCIS publishes no employer for a receipt, and the row
 * says so rather than leave a gap. A page of receipts alone has its own columns.
 */

type Column =
  | "case"
  | "status"
  | "employer"
  | "job"
  | "occupation"
  | "state"
  | "firm"
  | "visa"
  | "country"
  | "filed"
  | "decided"
  | "days"
  | "wage"
  | "form"
  | "received"
  | "moved";

/** Each sortable field's two orders, the one a first press gives first. */
const COLUMN_SORTS: Record<Column, [Sort, Sort]> = {
  case: ["case-asc", "case-desc"],
  status: ["status-asc", "status-desc"],
  employer: ["employer-asc", "employer-desc"],
  job: ["job-asc", "job-desc"],
  occupation: ["occupation-asc", "occupation-desc"],
  state: ["state-asc", "state-desc"],
  firm: ["firm-asc", "firm-desc"],
  visa: ["visa-asc", "visa-desc"],
  country: ["country-asc", "country-desc"],
  filed: ["filed-desc", "filed-asc"],
  decided: ["decided-desc", "decided-asc"],
  days: ["days-asc", "days-desc"],
  wage: ["wage-desc", "wage-asc"],
  form: ["form-asc", "form-desc"],
  received: ["received-desc", "received-asc"],
  moved: ["moved-desc", "moved-asc"],
};

function dirOf(column: Column, sort: Sort): "asc" | "desc" | null {
  if (!COLUMN_SORTS[column].includes(sort)) return null;
  return sort.endsWith("-asc") ? "asc" : "desc";
}

/** The next order after a press on `column`: its first order, or the other one when it's already sorted by it. */
export function nextSort(column: Column, sort: Sort): Sort {
  const [first, second] = COLUMN_SORTS[column];
  return sort === first ? second : first;
}

/** A receipt's own page: the lookup, which shows what our sample saw for it. */
const receiptHref = (receipt: string) => `/uscis-case-status?receipt=${encodeURIComponent(receipt)}`;
const isReceipt = (c: SearchCase) => c.program === "uscis";

const day = (d: string | null) => (d ? shortDate(d) : null);
// A receipt's filing day is only its month's first, so it has no count of days to a decision.
const daysTaken = (c: SearchCase) => (!isReceipt(c) && c.filedOn && c.decidedOn ? daysBetween(c.filedOn, c.decidedOn) : null);
/**
 * The day a case was decided, or "by" the day our check first found it final: the decision came on that day or before
 * it, so the days it took are at most the days to it.
 */
const decidedWords = (c: SearchCase) => (c.decidedOn ? `${c.decidedSeen ? "by " : ""}${day(c.decidedOn)}` : null);
const daysWords = (c: SearchCase) => {
  const days = daysTaken(c);
  return days === null ? null : `${c.decidedSeen ? "at most " : ""}${formatInt(days)} ${days === 1 ? "day" : "days"}`;
};
/** The case's program, or for a seasonal case its form ("H-2A job order"), which names the program too. */
const programOf = (c: SearchCase) =>
  (["h2a", "h2b", "cw1"].includes(c.program) ? seasonalForm(c.caseNumber)?.label : null) || PROGRAM_ONE[c.program as Program] || c.program.toUpperCase();

/** "In this status since Nov 16, 2026", with "or earlier" when it hasn't changed since the record first saw it. */
function Since({ c }: { c: SearchCase }) {
  if (!c.since) return null;
  return <span className="mt-1 block text-sm text-soft">{`In this status since ${day(c.since)}${c.sinceOrEarlier ? " or earlier" : ""}`}</span>;
}

/** The law firm, linked to its page when it has one. */
function Firm({ c }: { c: SearchCase }) {
  if (!c.firm) return null;
  return (
    <span className="block text-sm text-soft">
      Law firm:{" "}
      {c.firmSlug ? (
        <IntentLink href={entityHref("attorney", c.firmSlug)} className="link max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
          {c.firm}
        </IntentLink>
      ) : (
        c.firm
      )}
    </span>
  );
}

/** What DOL's file says of the job: its occupation, worksite, law firm and visa class, each with the filter's name. */
/** "Austin, Texas"; the state alone where the list has no city. */
function worksiteOf(c: SearchCase): string | null {
  const city = worksitePhrase(c.lca?.city ?? null, null, null);
  return [city, c.state ? US_STATE_NAMES[c.state] || c.state : null].filter(Boolean).join(", ") || null;
}

function Details({ c, socNames }: { c: SearchCase; socNames: Record<string, string> }) {
  if (isReceipt(c)) {
    return (
      <>
        {c.form ? <span className="block text-sm">{keepWhole(`Form: ${c.form}`)}</span> : null}{" "}
        <ReceiptNotes c={c} />
      </>
    );
  }
  const occupation = c.soc ? socNames[c.soc] || c.soc : null;
  const place = worksiteOf(c);
  return (
    <>
      {occupation ? <span className="block text-sm">{keepWhole(`Occupation: ${occupation}`)}</span> : null}{" "}
      {place ? <span className="block text-sm">{`Worksite: ${place}`}</span> : null}{" "}
      <Firm c={c} />{" "}
      {c.visa ? <span className="block text-sm text-soft">{keepWhole(`Visa: ${workerStatus(c.visa)}`)}</span> : null}{" "}
      {c.country ? <span className="block text-sm text-soft">{keepWhole(`Citizen of ${dolCountry(c.country)}`)}</span> : null}
    </>
  );
}

/** A phone card's own part of those: the worker's visa and citizenship, and the field the list is sorted by, so an order always shows. */
function PhoneDetails({ c, socNames, sort }: { c: SearchCase; socNames: Record<string, string>; sort: Sort }) {
  if (isReceipt(c)) return null;
  const occupation = c.soc && dirOf("occupation", sort) ? socNames[c.soc] || c.soc : null;
  const place = c.lca || dirOf("state", sort) ? worksiteOf(c) : null;
  // An H-1B LCA's class and a PERM wage request's are in the program's own name above.
  const visa = c.visa ? workerStatus(c.visa) : null;
  const worker = [visa && !programOf(c).includes(visa) ? `Visa: ${visa}` : null, c.country ? `citizen of ${dolCountry(c.country)}` : null].filter(Boolean).join(", ");
  return (
    <>
      {occupation ? <span className="block text-sm text-soft">{keepWhole(`Occupation: ${occupation}`)}</span> : null}{" "}
      {place ? <span className="block text-sm text-soft">{`Worksite: ${place}`}</span> : null}{" "}
      {worker ? <span className="block text-sm text-soft">{keepWhole(upperFirst(worker))}</span> : null}
    </>
  );
}

/** The wage as DOL's file printed it, when that isn't the yearly figure beside it ("$25.50 per hour"). */
function AsFiled({ c }: { c: SearchCase }) {
  const shown = formatWage(c.wage, c.wageUnit);
  if (!shown) return null;
  const yearly = c.wageYearly !== null && c.wage !== null && c.wage !== undefined && Math.round(c.wageYearly) === Math.round(c.wage);
  if (yearly) return null;
  return (
    <span className="block text-sm font-normal text-soft">
      {`${shown} as filed`}{" "}
      <YearlyPayNote wage={c.wage} unit={c.wageUnit} short />
    </span>
  );
}

/** The least an LCA's employer may pay for the job there, beside the wage it offers. */
function Prevailing({ c }: { c: SearchCase }) {
  const wage = formatWage(c.lca?.prevailing, c.lca?.prevailingUnit);
  return wage ? (
    <span className="block text-sm font-normal text-soft">{keepWhole(`Prevailing wage: ${wage}${c.lca?.level ? `, Level ${c.lca.level}` : ""}`)}</span>
  ) : null;
}

/** On a search about moves: the move that matched this case, in its program's words, and its day. */
function Moved({ c }: { c: SearchCase }) {
  if (!c.moved) return null;
  const words = (status: string) => prettyStatus(statusShown(c.program, status));
  return (
    <p className="mt-1 text-sm">
      {keepWhole(`Moved from ${words(c.moved.from)} to ${words(c.moved.to)}, ${day(c.moved.day) ?? c.moved.day}`)}
    </p>
  );
}

function Sources({ list }: { list: string[] }) {
  const known = list.filter((s): s is Source => s in SOURCE_LABEL && s !== "app");
  if (known.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {known.map((s) => (
        <span key={s} className="inline-flex items-center whitespace-nowrap border border-input px-1.5 text-sm leading-6 text-soft">
          {SOURCE_LABEL[s]}{" "}
        </span>
      ))}
    </span>
  );
}

function CaseNumber({ c }: { c: SearchCase }) {
  if (c.program === "report") {
    const where = [c.place, c.premium === "yes" ? "premium processing" : null].filter(Boolean).join(", ");
    return (
      <span className="font-mono text-base">
        Reported timeline{" "}
        {where ? <span className="block font-sans text-sm text-soft">{where}</span> : null}
      </span>
    );
  }
  return (
    <IntentLink
      href={isReceipt(c) ? receiptHref(c.caseNumber) : caseHref(c.caseNumber)}
      className="link inline-flex min-h-11 items-center whitespace-nowrap font-mono text-sm sm:text-[0.9375rem]"
    >
      {c.caseNumber}
    </IntentLink>
  );
}

/** A receipt's block, linked to its page, and the day the sample last checked it. */
function ReceiptNotes({ c }: { c: SearchCase }) {
  return (
    <>
      {c.block ? (
        <span className="block text-sm text-soft">
          Block{" "}
          <IntentLink href={`/uscis-receipt-blocks/${encodeURIComponent(c.block)}`} className="link max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
            {c.block}
          </IntentLink>
        </span>
      ) : null}{" "}
      {c.checkedOn ? <span className="block text-sm text-soft">{`Checked ${day(c.checkedOn)}`}</span> : null}
    </>
  );
}

/** When a receipt last moved, as our sample saw it. */
function ReceiptMoved({ c }: { c: SearchCase }) {
  return c.movedOn ? <>{day(c.movedOn)}</> : <span className="text-soft">No move seen</span>;
}

/** When USCIS received it: the day where its own page gave one, else the month. */
function Received({ c }: { c: SearchCase }) {
  return c.receivedOn ? <>{`Received ${day(c.receivedOn)}`}</> : c.received ? <>{`Received ${monthAbbrWords(c.received)}`}</> : <span className="text-soft">Month not known</span>;
}

function Employer({ c }: { c: SearchCase }) {
  if (isReceipt(c)) return <span className="text-sm text-soft">USCIS publishes no employer for a receipt</span>;
  const name = c.employer ?? (c.program === "report" ? "Employer not shared" : "Employer not given");
  return (
    <>
      {c.employerSlug ? (
        <IntentLink href={entityHref("employer", c.employerSlug)} className="link">
          {name}
        </IntentLink>
      ) : (
        name
      )}
      {" "}
      {c.jobTitle ? <span className="block text-sm text-soft">{c.jobTitle}</span> : null}
    </>
  );
}

function Decided({ c }: { c: SearchCase }) {
  const decided = decidedWords(c);
  if (!decided) return <span className="text-soft">Not yet</span>;
  const days = daysWords(c);
  return (
    <>
      {decided.charAt(0).toUpperCase() + decided.slice(1)}{" "}
      {days ? <span className="block text-sm text-soft">{days}</span> : null}
    </>
  );
}

const TH = "px-2 py-2 text-left align-bottom text-sm font-semibold";
const TD = "px-2 py-2 align-top";

export function ResultsList({
  rows,
  sort,
  onSort,
  busy = false,
  socNames = {},
  phoneMax,
  per = 10,
}: {
  rows: SearchCase[];
  sort: Sort;
  onSort: (next: Sort) => void;
  busy?: boolean;
  /** Occupation names by job code, where the page has them; a code stands in for the rest. */
  socNames?: Record<string, string>;
  /** A server-drawn page is the wide screen's 25: a phone shows this many until its own page arrives. */
  phoneMax?: number;
  /** The rows the page being read will hold: the outline drawn while it loads is that long. */
  per?: number;
}) {
  /** Only a PERM case names the worker's citizenship, so its sort is offered once a row has one. */
  const citizens = dirOf("country", sort) !== null || rows.some((c) => c.country);
  /** One field's sort button: a press sorts by it, a second press the other way. Its state is said, not only drawn. */
  const button = (column: Column, label: string, numeric = false) => {
    const dir = dirOf(column, sort);
    return (
      <button
        key={column}
        type="button"
        onClick={() => onSort(nextSort(column, sort))}
        className={cn(
          "inline-flex min-h-11 items-center gap-1 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          numeric && "flex-row-reverse",
        )}
      >
        <span>{label}</span>{" "}
        {dir ? <span className="sr-only">{dir === "asc" ? "(sorted up)" : "(sorted down)"}</span> : null}{" "}
        <SortMark dir={dir} />
      </button>
    );
  };
  /** A column's header: one sort button per field it shows (Dec 9 2026: every field sorts). */
  const head = (fields: readonly [Column, string][], numeric = false) => {
    const dir = fields.map(([column]) => dirOf(column, sort)).find((d) => d !== null) ?? null;
    return (
      <th scope="col" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined} className={cn(TH, numeric && "text-right")}>
        <span className={cn("flex flex-wrap items-center gap-x-3", numeric && "justify-end")}>
          {fields.map(([column, label]) => (
            <Fragment key={column}>
              {button(column, label, numeric)}{" "}
            </Fragment>
          ))}
        </span>
      </th>
    );
  };
  const seen = rows.some((r) => r.decidedSeen);
  // The wage's last day has its own column on a page holding a wage request with one.
  const expiring = rows.some((r) => r.expiresOn);
  // A page of receipts alone has a receipt's columns; a page with any DOL case keeps DOL's, a receipt filling them.
  const receiptsOnly = rows.length > 0 && rows.every(isReceipt);

  // A first search, with nothing to show yet: the list's own outline (a card each on a phone, the table's rows on a
  // wide screen) rather than an empty space: a first search never shows a blank wait.
  if (busy && rows.length === 0) return <ResultsSkeleton per={per} phoneMax={phoneMax} />;

  // A new search over an old answer: the old rows stay, dimmed, until the new ones replace them.
  return (
    <div aria-busy={busy || undefined} className={cn("transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-50")}>
      {/* A phone: a short card each. */}
      <ul className="divide-y-2 divide-border border-b-2 border-border sm:hidden">
        {rows.map((c, i) => {
          return (
            <li key={`${c.program}:${c.caseNumber}`} className={cn("py-3", phoneMax !== undefined && i >= phoneMax && "hidden")}>
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <CaseNumber c={c} />{" "}
                {c.status ? <CaseStatusChip status={statusShown(c.program, c.status)} /> : null}
              </div>{" "}
              {isReceipt(c) ? (
                <p className="mt-1 text-sm text-soft">
                  {keepWhole(
                    [
                      [programOf(c), c.form].filter(Boolean).join(", "),
                      c.receivedOn ? `received ${day(c.receivedOn)}` : c.received ? `received ${monthAbbrWords(c.received)}` : null,
                      c.movedOn ? `status last moved ${day(c.movedOn)}` : null,
                      c.decidedOn ? `decided ${decidedWords(c)}` : null,
                    ]
                      .filter(Boolean)
                      .join(", "),
                  )}
                </p>
              ) : (
                <>
                  <p className="text-base">
                    <Employer c={c} />
                  </p>{" "}
                  <p className="mt-1 text-sm text-soft">
                    {keepWhole([
                      programOf(c),
                      c.filedOn ? `filed ${day(c.filedOn)}` : null,
                      c.decidedOn ? `decided ${decidedWords(c)}` : null,
                      daysWords(c),
                      c.expiresOn ? `wage expires ${day(c.expiresOn)}` : null,
                      c.i140By ? `file the I-140 by ${day(c.i140By)}` : null,
                      c.wageYearly !== null ? `${formatDollars(c.wageYearly)} a year` : null,
                    ]
                      .filter(Boolean)
                      .join(", "))}
                  </p>
                </>
              )}{" "}
              <Since c={c} />{" "}
              {isReceipt(c) ? <ReceiptNotes c={c} /> : null}{" "}
              <Firm c={c} />{" "}
              <PhoneDetails c={c} socNames={socNames} sort={sort} />{" "}
              <AsFiled c={c} />{" "}
              <Prevailing c={c} />{" "}
              <Moved c={c} />{" "}
              <Sources list={c.sources} />{" "}
            </li>
          );
        })}
      </ul>{" "}
      {/* A wide screen: one row each, the case with its status and sources in the first column. Every field a header
          names sorts, each by its own button (the days a decision took sit under its date and sort beside it). */}
      <ScrollBox label="Matching cases" className="hidden sm:block" cue>
        {receiptsOnly ? (
          <table className="w-full border-collapse">
            <caption className="sr-only">Matching USCIS receipts, one per row</caption>
            <thead className="border-b-2 border-foreground">
              <tr>
                {head([
                  ["case", "Receipt"],
                  ["status", "Status"],
                ])}
                {head([["form", "Form"]])}
                {head(RECEIVED_DAYS_ON ? [["filed", "Received month"], ["received", "Received day"]] : [["filed", "Received"]])}
                {head([["moved", "Status last moved"]])}
                {head([["decided", "Decided"]])}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={`${c.program}:${c.caseNumber}`} className="border-b border-border">
                  <td className={TD}>
                    <CaseNumber c={c} />{" "}
                    {c.status ? <CaseStatusChip status={c.status} /> : null}{" "}
                    <Since c={c} />{" "}
                    <ReceiptNotes c={c} />{" "}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-sm")}>{c.form ? keepWhole(c.form) : <span className="text-soft">Not given</span>}{" "}</td>
                  <td className={cn(TD, "whitespace-nowrap text-sm")}>
                    <Received c={c} />{" "}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-sm")}>
                    <ReceiptMoved c={c} />{" "}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-sm")}>
                    <Decided c={c} />{" "}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
        <table className="w-full border-collapse">
          <caption className="sr-only">Matching cases, one per row</caption>
          <thead className="border-b-2 border-foreground">
            <tr>
              {head([
                ["case", "Case"],
                ["status", "Status"],
              ])}
              {head([
                ["employer", "Employer"],
                ["job", "Job"],
              ])}
              {head([
                ["occupation", "Occupation"],
                ["state", "Worksite"],
                ["firm", "Law firm"],
                ["visa", "Visa"],
                ...(citizens ? [["country", "Citizenship"] as [Column, string]] : []),
              ])}
              {head([["filed", "Filed"]])}
              {head([
                ["decided", "Decided"],
                ["days", "Days"],
              ])}
              {expiring ? <th scope="col" className={TH}>Wage expires</th> : null}
              {head([["wage", "Wage a year"]], true)}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
                <Fragment key={`${c.program}:${c.caseNumber}`}>
                  <tr className="border-b border-border">
                    <td className={TD}>
                      <CaseNumber c={c} />{" "}
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {c.status ? <CaseStatusChip status={statusShown(c.program, c.status)} /> : null}{" "}
                        <span className="text-sm text-soft">{keepWhole(programOf(c))}</span>
                      </span>{" "}
                      <Since c={c} />{" "}
                      <Moved c={c} />{" "}
                      <Sources list={c.sources} />{" "}
                    </td>
                    <td className={cn(TD, "min-w-32")}>
                      <Employer c={c} />{" "}
                    </td>
                    <td className={cn(TD, "min-w-32")}>
                      <Details c={c} socNames={socNames} />{" "}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-sm")}>
                      {isReceipt(c) ? <Received c={c} /> : (day(c.filedOn) ?? "Not given")}{" "}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-sm")}>
                      <Decided c={c} />{" "}
                      {c.i140By ? <span className="block text-soft">{keepWhole(`I-140 by ${day(c.i140By)}`)}</span> : null}{" "}
                    </td>
                    {expiring ? <td className={cn(TD, "whitespace-nowrap text-sm")}>{c.expiresOn ? day(c.expiresOn) : null}{" "}</td> : null}
                    <td className={cn(TD, "text-right font-mono tabular-nums")}>
                      {c.wageYearly !== null ? formatDollars(c.wageYearly) : ""}{" "}
                      <AsFiled c={c} />{" "}
                      <Prevailing c={c} />{" "}
                    </td>
                  </tr>
                </Fragment>
            ))}
          </tbody>
        </table>
        )}
      </ScrollBox>{" "}
      {seen ? (
        <p className="mt-3 text-sm text-soft">
          {receiptsOnly
            ? "“By” a day means our check first found the case decided on that day: USCIS decided it then or before."
            : "“By” a day means our check first found the case decided on that day: it was decided then or before. DOL’s own date takes its place once DOL publishes the case in its file."}
        </p>
      ) : null}
    </div>
  );
}


/**
 * The results' outline while a first search loads: a card each on a phone and a row each on a wide screen, as many and
 * as tall as the page that replaces it, so what follows the list isn't on screen only to be pushed off it.
 */
export function ResultsSkeleton({ per, phoneMax }: { per: number; phoneMax?: number }) {
  const rows = Array.from({ length: per }, (_, i) => i);
  return (
    <div role="status" aria-label="Loading the matching cases">
      <ul className="grid gap-3 sm:hidden">
        {rows.map((i) => (
          <li key={i} className={cn(phoneMax !== undefined && i >= phoneMax && "hidden")}>
            <Skeleton className="h-[13.75rem]" />
          </li>
        ))}
      </ul>{" "}
      <div className="hidden sm:block">
        <Skeleton variant="line" className="h-36 border-b-2 border-foreground/40" />
        <div className="mt-1 grid gap-1">
          {rows.map((i) => (
            <Skeleton key={i} className="h-[8.25rem]" />
          ))}
        </div>
      </div>
    </div>
  );
}
