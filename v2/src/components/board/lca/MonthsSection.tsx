import { MonthBars, type MonthBarsScheme } from "@/components/board/MonthBars";
import { MonthDays, type MonthDaysMonth } from "@/components/board/MonthDays";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { BoardBar, BoardGrain, BoardLens } from "@/lib/boardMonths";
import { longDate } from "@convex/lib/months";

/**
 * The H-1B LCA board's filing months (/lca-cases#months): every month as a bar, filed in (how its LCAs stand now) or
 * decided in (what DOL certified, denied or saw withdrawn in it), by month, quarter or fiscal year, each set against
 * the period before or a year earlier; then a filing month opened in place, its days and a link to its LCAs in the
 * list below. Both lenses are our check of DOL's case-status service: DOL's files can't be counted by month at render
 * (src/lib/db/lcaBoard.ts says why). The figures are worked out by the board. Server component; the bars and the month
 * picker are the shared client parts.
 */

export interface LcaMonthsProps {
  bars: Readonly<Record<BoardLens, Readonly<Record<BoardGrain, readonly BoardBar[]>>>>;
  /** The filing months the record holds whole, each with its days, oldest first. */
  months: readonly MonthDaysMonth[];
  /** The filing day DOL is deciding by our check, and the month it falls in. */
  frontDay: string | null;
  frontMonth: string | null;
  /** The sentence that says where DOL is, dated. */
  where: string | null;
  /** The first day the decided lens counts. */
  decidedFrom: string | null;
}

export function LcaMonthsSection({ bars, months, frontDay, frontMonth, where, decidedFrom }: LcaMonthsProps) {
  const from = longDate(decidedFrom);
  const scheme: MonthBarsScheme = {
    nouns: "H-1B LCAs",
    parts: {
      filed: [
        { key: "decided", text: "Decided" },
        { key: "waiting", text: "Still in process" },
      ],
      decided: [
        { key: "certified", text: "Certified" },
        { key: "denied", text: "Denied" },
        { key: "withdrawn", text: "Withdrawn" },
      ],
    },
    units: { filed: "LCAs filed", decided: "LCAs decided" },
    decidedWord: "decided",
    monthPages: false,
    ...(from
      ? { decidedNote: `Our check of DOL's case status, which saw DOL decide each LCA from ${from} on, dated by the morning it did.` }
      : {}),
  };
  return (
    <section id="months" aria-labelledby="months-h" className="mt-12 scroll-mt-24">
      <h2 id="months-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
        Every filing month
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        Count <KeepWhole>H-1B</KeepWhole> LCAs by the month they were filed to see how each month stands now. Or count
        them by the month DOL decided them. Each bar is set against the period before it or the same period a year earlier. DOL has
        seven working days to certify an LCA (20 CFR 655.740), so only the newest filings are still in process.
        {where ? ` ${where}` : ""}
      </p>{" "}
      <div className="mt-6">
        <MonthBars bars={bars} scheme={scheme} />
      </div>{" "}
      {months.length ? (
        <MonthDays months={months} initial={frontMonth} frontDay={frontDay} nouns="LCAs" casesHref="/lca-cases?month={month}#browse" />
      ) : null}
    </section>
  );
}
