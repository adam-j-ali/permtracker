import { IntentLink } from "@/components/ui/intent-link";
import type { ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { FinePrint } from "@/components/data/FinePrint";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { keepWhole } from "@/components/ui/keep-whole";
import { KindsBreakNote } from "@/components/uscis/KindsBreakNote";
import { NoteBanner } from "@/components/ui/note";
import { ReceiptMonthShare, type ReceiptMonthShareProps } from "@/components/uscis/ReceiptMonthShare";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { buildFormMonthShare, formMonthRow, monthRowId, type SampleMix } from "@/lib/uscisMonthShare";
import {
  monthProgress,
  monthReached,
  progressShare as shareOf,
  type MonthProgress,
  type SampleMonthsDoc,
} from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { MONTH_NAMES } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";

/** How many columns the chart draws at most: the newest months that have a share to show. */
const COLUMNS = 12;
/** Under this decided share a month draws nothing: it's counted in one sentence instead. */
const DRAWN_FROM = 0.01;

const monthWords = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const cases = (n: number) => `${formatInt(n)} ${n === 1 ? "case" : "cases"}`;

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
    ? `Of the ${formatInt(r.counted)} ${withIoeNumbers(`${form}s`)} filed in ${monthWords(r.month)}, ${formatInt(r.counts.open)} (${shareOf(r.open, r.counted)}) were still open on ${dated}. We checked every one.`
    : `Of the ${formatInt(r.counted)} ${withIoeNumbers(`${form}s`)} filed in ${monthWords(r.month)} that we checked, ${shareOf(r.open, r.counted)} were still open on ${dated}.`) + (MONTH_NOTE[r.month] ?? "");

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
  const counted = r.full ? `of ${formatInt(r.counted)} ${withIoeNumbers(`${form}s`)}, every one checked` : `of ${formatInt(r.counted)} ${withIoeNumbers(`${form}s`)} we checked`;
  return `${monthWords(month)}: ${shareOf(r.approved, r.counted)} approved and ${shareOf(r.open, r.counted)} still open, ${counted}, as of ${formatAsOf(doc.as_of) ?? doc.as_of}.`;
}

/** Whole months from a filing month to the month the figures are read. */
const monthsAgo = (month: string, asOf: string) =>
  (Number(asOf.slice(0, 4)) - Number(month.slice(0, 4))) * 12 + Number(asOf.slice(5, 7)) - Number(month.slice(5, 7));
const decidedOf = (r: MonthProgress) => 1 - r.open;
const agoWords = (n: number) => `${n} ${n === 1 ? "month" : "months"} ago`;

/**
 * Which filing months USCIS is deciding, for one form's IOE numbers (Nov 30 2026, replacing three cards of the newest
 * months alone, which always read low because their cases had barely started): how many of the newest half-decided
 * month still wait, then a column per month, how many of every 100 are decided, the newest at the right. Every month's
 * outcomes are written out in the list under it.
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
  /** For a form with service center numbers: what its months are counted from, in place of the IOE sample's words. */
  paper?: { source: string; how: string };
  /** How much of USCIS's own total these months hold, and why the decisions have no such figure yet (uscisCoverage). */
  coverage?: { line: string; decisions: string | null } | null;
}) {
  const rows = monthProgress(doc, form);
  if (rows.length === 0) return null;
  const reached = monthReached(rows);
  const dated = formatAsOf(doc.as_of);
  const which = paper ? `${form}s` : withIoeNumbers(`${form}s`);
  const shareFor = (r: MonthProgress): ReceiptMonthShareProps | null => {
    if (!share || !dated || r.counted <= 0) return null;
    const s = buildFormMonthShare({ form, slug: share.slug, row: r, asOf: doc.as_of, mix });
    return { form: s.form, slug: s.slug, month: s.month, label: s.label, text: s.text, url: s.url, path: s.path, alt: s.alt };
  };
  const landOn = marked && rows.some((r) => r.month === marked) ? marked : null;
  // The month a shared link opened stands above the chart; every other month is in the list under it.
  const opened = rows.find((r) => r.month === landOn);
  const listed = rows.filter((r) => r !== opened);
  // Rows run newest first. Months with nothing to draw yet are the newest ones, said in one sentence.
  const drawn = rows.filter((r) => decidedOf(r) >= DRAWN_FROM).slice(0, COLUMNS).reverse();
  const tooNew = rows.findIndex((r) => decidedOf(r) >= DRAWN_FROM);
  const barely = tooNew > 0 ? rows.slice(0, tooNew) : [];
  const columns: Column[] = drawn.map((r) => ({
    key: r.month,
    value: decidedOf(r) * 100,
    label: `Filed in ${monthWords(r.month)}`,
    top: `${Math.round(decidedOf(r) * 100)}`,
    now: r.month === landOn,
    tip: `${tip(r)}\nFiled ${agoWords(monthsAgo(r.month, doc.as_of))}`,
  }));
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
          "grid scroll-mt-24 gap-x-4 gap-y-1 sm:items-baseline [&>*]:min-w-0",
          shared ? "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[9rem_1fr_auto]" : "grid-cols-1 sm:grid-cols-[9rem_1fr]",
          on && "-mx-4 border-l-4 border-primary bg-tint py-3 pl-3 pr-4",
        )}
      >
        <div>
          <p className="font-heading text-base font-bold">{monthWords(r.month)}</p>{" "}
          {on ? <p className="text-sm font-bold">The month you opened</p> : null}
        </div>{" "}
        <div className={cn("space-y-1", shared && "col-span-2 sm:col-span-1")}>
          <p className="text-base">
            {`${shareOf(r.approved, r.counted)} approved, ${shareOf(r.closed, r.counted)} denied or closed, ${shareOf(r.withdrawn, r.counted)} withdrawn.`}
          </p>{" "}
          {on ? <p className="font-semibold">{keepWhole(stillOpen(r, form, dated ?? doc.as_of))}</p> : null}{" "}
          {on ? markedNote : null}{" "}
          {on && r.full ? null : (
            <p className="text-sm text-soft">
              {r.full
                ? `${shareOf(r.open, r.counted)} still open, of ${cases(r.counted)}, every one checked.`
                : `${on ? "" : `${shareOf(r.open, r.counted)} still open, of ${cases(r.counted)} checked. `}${paper ? "" : `Approved: likely ${shareOf(r.approvedLow, r.counted)} to ${shareOf(r.approvedHigh, r.counted)}.`}`}
            </p>
          )}
        </div>{" "}
        {shared ? <ReceiptMonthShare share={shared} className="col-start-2 row-start-1 justify-self-end sm:col-start-3" /> : null}
      </li>
    );
  }
  return (
    <div>
      {reached ? (
        <p className="mb-2 max-w-3xl font-heading text-xl font-bold leading-snug sm:text-2xl">
          {keepWhole(`${shareOf(1 - reached.reached.decided, reached.reached.counted)} of the ${which} filed in ${monthWords(reached.reached.month)} are still waiting.`)}
        </p>
      ) : null}{" "}
      {reached ? (
        <p className="max-w-3xl text-lg leading-relaxed">
          {keepWhole(
            `That's the newest month with at least half its cases decided, out of ${formatInt(reached.reached.counted)} in our sample.${reached.next ? ` For ${monthWords(reached.next.month)}, ${shareOf(reached.next.decided, reached.next.counted)} are decided.` : ""}`,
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
      <KindsBreakNote form={form} className="mt-4 max-w-3xl" />{" "}
      {opened ? <ol className="mt-5 px-4">{monthRow(opened)}</ol> : null}{" "}
      {columns.length > 1 ? (
        <>
          <p className="mt-5 text-base font-bold">How many of every 100 are decided, by how long ago they filed</p>{" "}
          <ColumnChart
            className="mt-3 max-w-3xl"
            tone="green"
            label={`${which} decided of every 100 filed, by filing month`}
            unit="Decided of every 100"
            format={(n) => `${Math.round(n)}`}
            showMax={false}
            scaleMax={100}
            columns={columns}
            first={`Filed ${agoWords(monthsAgo(drawn[0]!.month, doc.as_of))}`}
            last={agoWords(monthsAgo(drawn[drawn.length - 1]!.month, doc.as_of))}
          />
        </>
      ) : null}{" "}
      {barely.length > 0 ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          {keepWhole(
            `Fewer than 1 in 100 are decided so far of the ${which} filed ${barely.length === 1 ? `in ${monthWords(barely[0]!.month)}` : `from ${monthWords(barely[barely.length - 1]!.month)} to ${monthWords(barely[0]!.month)}`}.`,
          )}
        </p>
      ) : null}{" "}
      {listed.length > 0 ? (
        <details className="group/months mt-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 hover:border-foreground border-2 border-border px-4 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <CaretDownIcon weight="bold" aria-hidden="true" className="size-5 shrink-0 fold-caret" />{" "}
            <span>{share ? "Every month, each with its share button" : "Every month"}</span>
          </summary>{" "}
          <ol className="mt-4 space-y-4">{listed.map(monthRow)}</ol>
        </details>
      ) : null}{" "}
      {coverage ? <p className="mt-4 max-w-3xl text-base leading-relaxed">{keepWhole(coverage.line)}</p> : null}{" "}
      {/* What is counted and when stays open under the chart; how a month is counted is folded. */}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        {keepWhole(
          paper ? `${paper.source} As of ${dated ?? doc.as_of}.` : `Only ${which} are in these months. ${note ? `${note} ` : ""}From our large sample of USCIS receipts, each counted at its newest status, as of ${dated ?? doc.as_of}.`,
        )}{" "}
        <IntentLink href="/uscis-receipt-blocks" className="link font-bold">
          Where approvals stand, block by block
        </IntentLink>
      </p>{" "}
      <FinePrint summary="How these are counted" className="mt-1">
        <p>{keepWhole(paper?.how ?? "A month checked number by number is a full count. The rest are estimated from a random sample, with the range it allows.")}</p>{" "}
        {coverage?.decisions ? <p className="mt-2">{keepWhole(coverage.decisions)}</p> : null}
      </FinePrint>
    </div>
  );
}
