import { BarRows, type BarRow } from "@/components/data/BarRows";
import { PageSection } from "@/components/data/PageSection";
import { dolYearSub, DOL_YEARLY_NAMES, DOL_PERFORMANCE_PAGE, type DolYear, type DolYearly, type DolYearlyProgram } from "@/lib/dolYearly";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";
import { andWords } from "@convex/lib/format";

/**
 * DOL's own yearly count (its Selected Statistics), beside the boards' counts from our check and DOL's case files. One
 * program draws its years, newest first; several draw each program's newest year side by side.
 */
export function DolYearlySection({ yearly, programs }: { yearly: DolYearly; programs: readonly DolYearlyProgram[] }) {
  const held = programs.flatMap((p) => (yearly[p] ? [{ program: p, years: yearly[p] }] : []));
  if (!held.length) return null;
  const single = held.length === 1 ? held[0]! : null;
  const newest = held.map(({ program, years }) => ({ program, year: years.at(-1)! }));
  const row = (program: DolYearlyProgram, y: DolYear): BarRow => ({
    key: `${program}-${y.fy}`,
    label: single ? `Fiscal year ${y.fy}` : `${DOL_YEARLY_NAMES[program]}, fiscal year ${y.fy}`,
    sub: dolYearSub(y),
    value: y.received.year,
    text: `${formatInt(y.received.year)} received`,
    tone: "blue",
  });
  const rows = single ? [...single.years].reverse().map((y) => row(single.program, y)) : newest.map(({ program, year }) => row(program, year));
  const oneYear = newest.every((n) => n.year.fy === newest[0]!.year.fy) ? newest[0]!.year.fy : null;
  const applications = (n: number, p: DolYearlyProgram) =>
    `${formatInt(n)} ${DOL_YEARLY_NAMES[p]}${p === "lca" ? "s" : " applications"}`;
  return (
    <PageSection
      id="dol-years"
      title="DOL's count, year by year"
      lede={
        oneYear
          ? `In fiscal year ${oneYear}, DOL received ${andWords(newest.map((n) => applications(n.year.received.year, n.program)))}.`
          : undefined
      }
    >
      <BarRows rows={rows} label="Applications DOL received, by fiscal year" />{" "}
      <p className="mt-4 max-w-2xl text-base text-soft">
        DOL&apos;s{" "}
        <a href={DOL_PERFORMANCE_PAGE} className="link" target="_blank" rel="noopener noreferrer">
          Selected Statistics
        </a>
        , rounded as DOL prints them, to {longDate(newest[0]!.year.asOf)}. A fiscal year runs from October 1 to September
        30.
      </p>
    </PageSection>
  );
}
