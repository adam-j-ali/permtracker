import { MonthBars, type MonthBarsScheme } from "@/components/board/MonthBars";
import { MonthDays, type MonthDaysMonth } from "@/components/board/MonthDays";
import type { BoardBar, BoardGrain, BoardLens } from "@/lib/boardMonths";
import { longDate } from "@convex/lib/months";

/**
 * The wage request board's filing months (/pwd-cases#months): every month as a bar, filed in (how its requests stand
 * now, by our check of DOL's case-status service) or decided in (DOL's published files), by month, quarter or fiscal
 * year, each set against the period before or a year earlier; then a filing month opened in place, its days and a
 * link to its requests in the list below. The figures are worked out by the board (src/lib/pwdBoardMonths.ts).
 * Server component; the bars and the month picker are the shared client parts.
 */

export interface PwdMonthsProps {
  bars: Readonly<Record<BoardLens, Readonly<Record<BoardGrain, readonly BoardBar[]>>>>;
  /** The filing months the record holds whole, each with its days, oldest first. */
  months: readonly MonthDaysMonth[];
  /** The filing day DOL is deciding by our check, and the month it falls in. */
  frontDay: string | null;
  frontMonth: string | null;
  /** The sentence that says where DOL is, dated. */
  where: string | null;
  /** The last day DOL's files hold. */
  filesThrough: string | null;
}

export function PwdMonthsSection({ bars, months, frontDay, frontMonth, where, filesThrough }: PwdMonthsProps) {
  const through = longDate(filesThrough);
  const scheme: MonthBarsScheme = {
    nouns: "PERM wage requests",
    parts: {
      filed: [
        { key: "decided", text: "Decided" },
        { key: "waiting", text: "Still waiting" },
      ],
      decided: [{ key: "decided", text: "Determinations" }],
    },
    units: { filed: "Requests filed", decided: "Determinations" },
    decidedWord: "determinations",
    monthPages: false,
    gapKey: "Too few in DOL's files to count",
    ...(through
      ? { decidedNote: `DOL's published files, through ${through}, withdrawals left out. Our check counts the days since, under Each day.` }
      : {}),
  };
  return (
    <section id="months" aria-labelledby="months-h" className="mt-12 scroll-mt-24">
      <h2 id="months-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
        Every filing month
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        Count PERM wage requests by the month they were filed, to see how each month stands now, or by the month DOL
        decided them. Each bar is set against the period before it or the same period a year earlier.
        {where ? ` ${where}` : ""}
      </p>{" "}
      <div className="mt-6">
        <MonthBars bars={bars} scheme={scheme} />
      </div>{" "}
      {months.length ? (
        <MonthDays
          months={months}
          initial={frontMonth}
          frontDay={frontDay}
          nouns="wage requests"
          casesHref="/pwd-cases?month={month}#browse"
        />
      ) : null}
    </section>
  );
}
