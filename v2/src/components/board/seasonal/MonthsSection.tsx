import type { MonthBarsScheme } from "@/components/board/MonthBars";
import type { MonthDaysMonth } from "@/components/board/MonthDays";
import { PackedMonthBars, PackedMonthDays } from "@/components/board/perm/PackedBoard";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoardBar, BoardGrain, BoardLens } from "@/lib/boardMonths";
import { packBars, packMonthDays } from "@/lib/packBoard";

/**
 * The seasonal and CNMI work board's filing months (/seasonal-cases#months), for the program picked: every month as a
 * bar, filed in (how its applications stand now, by our check) or decided in (what DOL certified, denied or saw
 * withdrawn in it, by DOL's published files), by month, quarter or fiscal year. Each bar is set against the same
 * period a year earlier when the chart opens: these filings follow the seasons (H-2B's cap opens in halves, for April
 * and October starts), so a month is unlike the one before it. Then a filing month opened in place, its days and a link
 * to its filings in the list below. Server component; the bars and the month picker are the shared client parts.
 */

export interface SeasonalMonthsProps {
  bars: Readonly<Record<BoardLens, Readonly<Record<BoardGrain, readonly BoardBar[]>>>>;
  /** The filing months the record holds whole, each with its days, oldest first. */
  months: readonly MonthDaysMonth[];
  /** "H-2B applications", or "H-2A, H-2B and CW-1 applications". */
  nouns: string;
  /** The day DOL's published files run through, in words. */
  filesThrough: string | null;
  /** Said when part of the record is left out (our check's H-2A shortfall). */
  shortNote: string | null;
  /** The address value of the program picked, kept on the link to a month's filings. */
  program: string;
}

export function SeasonalMonthsSection({ bars, months, nouns, filesThrough, shortNote, program }: SeasonalMonthsProps) {
  const scheme: MonthBarsScheme = {
    nouns,
    parts: {
      filed: [
        { key: "decided", text: "Decided" },
        { key: "waiting", text: "Still waiting" },
      ],
      decided: [
        { key: "certified", text: "Certified" },
        { key: "denied", text: "Denied" },
        { key: "withdrawn", text: "Withdrawn" },
      ],
    },
    units: { filed: "Applications filed", decided: "Applications decided" },
    decidedWord: "decided",
    monthPages: false,
    gapKey: "Not counted",
    decidedNote: `DOL's published files${filesThrough ? `, through ${filesThrough}` : ""}, by the day DOL decided each application. October 2025 is the government shutdown, when DOL stopped processing.`,
  };
  const query = program === "all" ? "" : `program=${program}&`;
  return (
    <section id="months" aria-labelledby="months-h" className="mt-12 scroll-mt-24">
      <h2 id="months-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
        Every filing month
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        {keepWhole(
          `These filings follow the seasons, so each bar is set against the same period a year earlier. Wage requests and job orders are counted in their own figures.`,
        )}
        {shortNote ? <> {keepWhole(shortNote)}</> : null}
      </p>{" "}
      <div className="mt-6">
        <PackedMonthBars packed={packBars(bars)} scheme={scheme} initialCompare="last-year" />
      </div>{" "}
      {months.length ? (
        <PackedMonthDays
          packed={packMonthDays(months)}
          initial={null}
          frontDay={null}
          nouns="applications"
          casesHref={`/seasonal-cases?${query}month={month}#browse`}
        />
      ) : null}
    </section>
  );
}
