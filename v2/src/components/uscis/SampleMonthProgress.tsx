import Link from "next/link";
import type { ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { keepWhole } from "@/components/ui/keep-whole";
import { NoteBanner } from "@/components/ui/note";
import { ReceiptMonthShare, type ReceiptMonthShareProps } from "@/components/uscis/ReceiptMonthShare";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { buildFormMonthShare, formMonthRow, monthRowId, type SampleMix } from "@/lib/uscisMonthShare";
import {
  monthProgress,
  monthReached,
  PROGRESS_PART_WORD,
  progressShare as shareOf,
  type MonthProgress,
  type SampleMonthsDoc,
} from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { MONTH_NAMES } from "@convex/lib/months";

/** How many filing months stand open before "Show every month". */
const MONTHS_OPEN = 6;

const monthWords = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const cases = (n: number) => `${formatInt(n)} ${n === 1 ? "case" : "cases"}`;

// The site's one status code: approved green, denied red, withdrawn purple; the bar's empty part is still open. The
// -ink tokens hold 3:1 against the page (the plain warn and good fills don't), in light and dark.
const PARTS = [
  { key: "approved", fill: "bg-data-good-ink" },
  { key: "closed", fill: "bg-data-bad-ink" },
  { key: "withdrawn", fill: "bg-data-purple-ink" },
] as const;

/**
 * Why a month looks small beside its neighbours, for the reader who opened it. USCIS dates a case by the day it
 * received it, and spent the first days of 2026 numbering December's: our record holds 80 to 2,000 notices a day dated
 * December 30 to January 12, against 10,000 to 20,000 on an ordinary day (read December 22, 2026).
 */
const MONTH_NOTE: Partial<Record<string, string>> = {
  "2026-01": " January 2026 is a small month: hardly any USCIS notice is dated from December 30 to January 12, because USCIS was still numbering cases it received in December.",
};

/** How many filed that month are still open, in words: a count where every number was checked, else the share of those checked. */
const stillOpen = (r: MonthProgress, form: string, dated: string) =>
  (r.counts
    ? `Of the ${formatInt(r.counted)} online ${form}s filed in ${monthWords(r.month)}, ${formatInt(r.counts.open)} (${shareOf(r.open, r.counted)}) were still open on ${dated}. We checked every one.`
    : `Of the ${formatInt(r.counted)} online ${form}s filed in ${monthWords(r.month)} that we checked, ${shareOf(r.open, r.counted)} were still open on ${dated}.`) + (MONTH_NOTE[r.month] ?? "");

const tip = (r: MonthProgress) =>
  [
    `Filed in ${monthWords(r.month)}`,
    `${shareOf(r.approved, r.counted)} approved`,
    `${shareOf(r.closed, r.counted)} denied or closed`,
    `${shareOf(r.withdrawn, r.counted)} withdrawn`,
    `${shareOf(r.open, r.counted)} still open`,
    `${cases(r.counted)}${r.full ? ", every one checked" : " checked"}`,
  ].join("\n");

/** Whether the page draws a row for this month: it lists only the newest ones. */
export function monthHasRow(doc: SampleMonthsDoc, form: string, month: string): boolean {
  return monthProgress(doc, form).some((row) => row.month === month);
}

/** One filing month's figures in a sentence, at any age (a shared link outlives the listed rows), or null where the sample holds none. */
export function monthRowLine(doc: SampleMonthsDoc, form: string, month: string): string | null {
  const r = formMonthRow(doc, form, month);
  if (!r) return null;
  const counted = r.full ? `of ${formatInt(r.counted)} online ${form}s, every one checked` : `of ${formatInt(r.counted)} online ${form}s we checked`;
  return `${monthWords(month)}: ${shareOf(r.approved, r.counted)} approved and ${shareOf(r.open, r.counted)} still open, ${counted}, as of ${formatAsOf(doc.as_of) ?? doc.as_of}.`;
}

/**
 * Which filing months USCIS is deciding, for one form's online cases (Nov 30 2026, replacing three cards of the newest
 * months alone, which always read low because their cases had barely started): the newest month at least half
 * decided first, then a bar per month that has ended, its filled part the decided cases by outcome and its empty part
 * the cases still open. Every figure is in the row's text, so the bar is never the only way to read it.
 *
 * On a form's own page (`share`), each month has a Share button (ReceiptMonthShare), and the month a shared link
 * names (`marked`) carries a lime edge on the tint and says so in words; the page's first screen repeats its figures
 * and links to it (`monthRowLine`), so a shared link opens at the page's title.
 */
export function SampleMonthProgress({
  doc,
  form,
  note,
  share,
  marked,
  mix = null,
  markedNote,
  paper,
  coverage = null,
}: {
  doc: SampleMonthsDoc;
  form: string;
  note?: string;
  /** The form page's slug, for each month's share: only the form's own page, where the link lands. */
  share?: { slug: string };
  /** The month a shared link opened, `YYYY-MM`. */
  marked?: string | null;
  /** For a form whose months mix kinds: that they do, and the page's own figures for one kind (`sampleMix`). */
  mix?: SampleMix | null;
  /** What the marked month's row says under its count: the page's own facts for someone who filed that month. */
  markedNote?: ReactNode;
  /** For a form filed on paper: what its months are counted from, in place of the online sample's words. */
  paper?: { source: string; how: string };
  /** How much of USCIS's own total these months hold, and why the decisions have no such figure yet (uscisCoverage). */
  coverage?: { line: string; decisions: string | null } | null;
}) {
  const rows = monthProgress(doc, form);
  if (rows.length === 0) return null;
  const reached = monthReached(rows);
  const dated = formatAsOf(doc.as_of);
  const which = `${paper ? "" : "online "}${form}s`;
  const shareFor = (r: MonthProgress): ReceiptMonthShareProps | null => {
    if (!share || !dated || r.counted <= 0) return null;
    const s = buildFormMonthShare({ form, slug: share.slug, row: r, asOf: doc.as_of, mix });
    return { form: s.form, slug: s.slug, month: s.month, label: s.label, text: s.text, url: s.url, path: s.path, alt: s.alt };
  };
  const landOn = marked && rows.some((r) => r.month === marked) ? marked : null;
  // The newest months stand open and the older ones wait behind one handle; a shared link to an older month opens it.
  // Two months or fewer aren't worth a handle.
  const shown = rows.length > MONTHS_OPEN + 2 ? rows.slice(0, MONTHS_OPEN) : rows;
  const older = rows.slice(shown.length);
  function monthRow(r: MonthProgress) {
            const shared = shareFor(r);
            const on = r.month === landOn;
            return (
              <li
                key={r.month}
                id={monthRowId(r.month)}
                data-source-kind="measured"
                data-marked={on ? "" : undefined}
                className={cn(
                  "grid scroll-mt-24 gap-x-4 gap-y-1 sm:items-center [&>*]:min-w-0",
                  shared ? "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[7.5rem_1fr_9rem_auto]" : "grid-cols-1 sm:grid-cols-[7.5rem_1fr_9rem]",
                  on && "-mx-4 border-l-4 border-primary bg-tint py-3 pl-3 pr-4",
                )}
              >
                <div>
                  <p className="font-heading text-base font-bold">{monthWords(r.month)}</p>{" "}
                  {on ? <p className="text-sm font-bold">The month you opened</p> : null}
                </div>{" "}
                <div
                  className={cn("flex h-5 w-full gap-[2px] border-2 border-foreground bg-background", shared && "col-span-2 sm:col-span-1")}
                  data-tip={tip(r)}
                  aria-hidden="true"
                >
                  {PARTS.map((p) =>
                    r[p.key] > 0 ? (
                      <div key={p.key} className={`h-full ${p.fill}`} style={{ width: `${r[p.key] * 100}%` }} />
                    ) : null,
                  )}
                </div>{" "}
                <p className={cn("font-mono text-base font-bold sm:text-right", shared && "col-span-2 sm:col-span-1")}>
                  {`${shareOf(r.approved, r.counted)} approved`}
                </p>{" "}
                {on ? (
                  <div className={cn("space-y-2 text-base leading-relaxed", shared ? "col-span-2 sm:col-start-2 sm:col-end-5" : "sm:col-start-2 sm:col-end-4")}>
                    <p className="font-semibold">{keepWhole(stillOpen(r, form, dated ?? doc.as_of))}</p>{" "}
                    {markedNote}
                  </div>
                ) : null}{" "}
                {on && r.full ? null : (
                  <p className={cn("text-sm text-soft", shared ? "col-span-2 sm:col-start-2 sm:col-end-5" : "sm:col-start-2 sm:col-end-4")}>
                    {r.full
                      ? `${shareOf(r.open, r.counted)} still open, of ${cases(r.counted)}, every one checked.`
                      : `${on ? "" : `${shareOf(r.open, r.counted)} still open, of ${cases(r.counted)} checked. `}${paper ? "" : `Approved: likely ${shareOf(r.approvedLow, r.counted)} to ${shareOf(r.approvedHigh, r.counted)}.`}`}
                  </p>
                )}{" "}
                {/* After the text, so the fold opens under it; the button itself sits at the row's top right. */}
                {shared ? <ReceiptMonthShare share={shared} className="col-start-2 row-start-1 justify-self-end sm:col-start-4" /> : null}
              </li>
            );
  }
  return (
    <div>
      {reached ? (
        <p className="max-w-3xl text-lg leading-relaxed">
          {keepWhole(
            `USCIS has decided at least half the ${which} filed through ${monthWords(reached.reached.month)}: ${shareOf(reached.reached.decided, reached.reached.counted)} of that month's ${formatInt(reached.reached.counted)} cases.${reached.next ? ` For ${monthWords(reached.next.month)}, it's ${shareOf(reached.next.decided, reached.next.counted)}.` : ""}`,
          )}
        </p>
      ) : (
        <p className="max-w-3xl text-lg leading-relaxed">
          {keepWhole(`No month has half its ${which} decided yet, among months with 30 or more cases in our sample.`)}
        </p>
      )}{" "}
      {mix ? (
        <NoteBanner alert className="mt-4 max-w-3xl">
          <p>{keepWhole(mix.note)}</p>{" "}
          {mix.premium ? <p className="mt-1">{keepWhole(mix.premium)}</p> : null}{" "}
          {mix.pointer ? <p className="mt-1">{keepWhole(mix.pointer)}</p> : null}
        </NoteBanner>
      ) : null}{" "}
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="What the bars show">
        {PARTS.map((p) => (
          <li key={p.key} className="inline-flex items-center gap-2">
            <span className={`inline-block h-3.5 w-3.5 ${p.fill}`} aria-hidden="true" />
            {PROGRESS_PART_WORD[p.key]}{" "}
          </li>
        ))}{" "}
        <li className="inline-flex items-center gap-2">
          <span className="inline-block h-3.5 w-3.5 border-2 border-foreground bg-background" aria-hidden="true" />
          {PROGRESS_PART_WORD.open} (the bar&apos;s empty part)
        </li>
      </ul>{" "}
      <ChartTips label={`${paper ? "" : "Online "}${form}s by the month filed: where they stand`} className="mt-4">
        <ol className="space-y-4">
          {shown.map(monthRow)}
        </ol>{" "}
        {older.length > 0 ? (
          <details className="group/months mt-4" open={older.some((r) => r.month === landOn) || undefined}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 hover:border-foreground border-2 border-border px-4 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <CaretDownIcon weight="bold" aria-hidden="true" className="size-5 shrink-0 group-open/months:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />{" "}
              <span>{`Show every month (${older.length} more)`}</span>
            </summary>{" "}
            <ol className="mt-4 space-y-4">{older.map(monthRow)}</ol>
          </details>
        ) : null}
      </ChartTips>{" "}
      {coverage ? <p className="mt-4 max-w-3xl text-base leading-relaxed">{keepWhole(coverage.line)}</p> : null}{" "}
      {/* What is counted and when stays open under the bars; how a month is counted is folded. */}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        {keepWhole(
          paper ? `${paper.source} As of ${dated ?? doc.as_of}.` : `Online (IOE) ${form}s only: paper filings aren't in these months. ${note ? `${note} ` : ""}From the receipt numbers we check on USCIS's Case Status page, each counted at its newest status, as of ${dated ?? doc.as_of}.`,
        )}{" "}
        <Link href="/uscis-receipt-blocks" className="link font-bold">
          Where approvals stand, block by block
        </Link>
      </p>{" "}
      <FinePrint summary="How these are counted" className="mt-1">
        <p>{keepWhole(paper?.how ?? "A month our check read number by number is a full count. The rest come from a random daily draw, with the range the draw allows.")}</p>{" "}
        {coverage?.decisions ? <p className="mt-2">{keepWhole(coverage.decisions)}</p> : null}
      </FinePrint>
    </div>
  );
}
