import Link from "next/link";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { monthProgress, monthReached, type MonthProgress, type SampleMonthsDoc } from "@/lib/uscisSample";
import { MONTH_NAMES } from "@convex/lib/months";

const monthWords = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
// The site's one share rule, but an exact none reads "0%", never "0.0%".
const shareOf = (share: number, counted: number) => (share <= 0 ? "0%" : formatShareOf(share * counted, counted));
const cases = (n: number) => `${formatInt(n)} ${n === 1 ? "case" : "cases"}`;

// The site's one status code: approved green, denied red, withdrawn purple; the bar's empty part is still open. The
// -ink tokens hold 3:1 against the page (the plain warn and good fills don't), in light and dark.
const PARTS = [
  { key: "approved", word: "Approved", fill: "bg-data-good-ink" },
  { key: "closed", word: "Denied or closed", fill: "bg-data-bad-ink" },
  { key: "withdrawn", word: "Withdrawn", fill: "bg-data-purple-ink" },
] as const;

const tip = (r: MonthProgress) =>
  [
    `Filed in ${monthWords(r.month)}`,
    `${shareOf(r.approved, r.counted)} approved`,
    `${shareOf(r.closed, r.counted)} denied or closed`,
    `${shareOf(r.withdrawn, r.counted)} withdrawn`,
    `${shareOf(r.open, r.counted)} still open`,
    `${cases(r.counted)}${r.full ? ", every one checked" : " checked"}`,
  ].join("\n");

/**
 * Which filing months USCIS is deciding, for one form's online cases (Nov 30 2026, replacing three cards of the newest
 * months alone, which always read low because their cases had barely started): the newest month at least half
 * decided first, then a bar per month that has ended, its filled part the decided cases by outcome and its empty part
 * the cases still open. Every figure is in the row's text, so the bar is never the only way to read it.
 */
export function SampleMonthProgress({ doc, form, note }: { doc: SampleMonthsDoc; form: string; note?: string }) {
  const rows = monthProgress(doc, form);
  if (rows.length === 0) return null;
  const reached = monthReached(rows);
  return (
    <div>
      {reached ? (
        <p className="max-w-3xl text-lg leading-relaxed">
          {keepWhole(
            `USCIS has decided most online ${form}s filed through ${monthWords(reached.reached.month)}: ${shareOf(reached.reached.decided, reached.reached.counted)} of that month's ${formatInt(reached.reached.counted)} cases.${reached.next ? ` For ${monthWords(reached.next.month)}, it's ${shareOf(reached.next.decided, reached.next.counted)}.` : ""}`,
          )}
        </p>
      ) : (
        <p className="max-w-3xl text-lg leading-relaxed">
          {keepWhole(`No month has half its online ${form}s decided yet, among months with 30 or more cases in our sample.`)}
        </p>
      )}{" "}
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="What the bars show">
        {PARTS.map((p) => (
          <li key={p.key} className="inline-flex items-center gap-2">
            <span className={`inline-block h-3.5 w-3.5 ${p.fill}`} aria-hidden="true" />
            {p.word}{" "}
          </li>
        ))}{" "}
        <li className="inline-flex items-center gap-2">
          <span className="inline-block h-3.5 w-3.5 border-2 border-foreground bg-background" aria-hidden="true" />
          Still open (the bar&apos;s empty part)
        </li>
      </ul>{" "}
      <ChartTips label={`Online ${form}s by the month filed: where they stand`} className="mt-4">
        <ol className="space-y-4">
          {rows.map((r) => (
            <li key={r.month} data-source-kind="measured" className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[7.5rem_1fr_9rem] sm:items-center [&>*]:min-w-0">
              <p className="font-heading text-base font-bold">{monthWords(r.month)}</p>{" "}
              <div
                className="flex h-5 w-full gap-[2px] border-2 border-foreground bg-background"
                data-tip={tip(r)}
                aria-hidden="true"
              >
                {PARTS.map((p) =>
                  r[p.key] > 0 ? (
                    <div key={p.key} className={`h-full ${p.fill}`} style={{ width: `${r[p.key] * 100}%` }} />
                  ) : null,
                )}
              </div>{" "}
              <p className="font-mono text-base font-bold sm:text-right">{`${shareOf(r.approved, r.counted)} approved`}</p>{" "}
              <p className="text-sm text-soft sm:col-start-2 sm:col-end-4">
                {r.full
                  ? `${shareOf(r.open, r.counted)} still open, of ${cases(r.counted)}, every one checked.`
                  : `${shareOf(r.open, r.counted)} still open, of ${cases(r.counted)} checked. Approved: likely ${shareOf(r.approvedLow, r.counted)} to ${shareOf(r.approvedHigh, r.counted)}.`}
              </p>{" "}
            </li>
          ))}
        </ol>
      </ChartTips>{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        {keepWhole(
          `Online (IOE) ${form}s only: paper filings aren't in the sample. ${note ? `${note} ` : ""}From the receipt numbers we check on USCIS's Case Status page, each counted at its newest status, as of ${formatAsOf(doc.as_of) ?? doc.as_of}. A month our check read number by number is a full count. The rest come from a random daily draw, with the range the draw allows.`,
        )}{" "}
        <Link href="/uscis-receipt-blocks" className="link font-bold">
          Where approvals stand, block by block
        </Link>
      </p>
    </div>
  );
}
