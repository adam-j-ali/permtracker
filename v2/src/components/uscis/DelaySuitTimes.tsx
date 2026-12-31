import { BarRows } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { longDate } from "@convex/lib/months";
import { formatInt, formatShare, formatShareOf } from "@/lib/format";
import { SectionFold } from "@/components/ui/section-fold";
import table from "../../../scripts/data/immigration_suit_times.json";

const LAW = "https://www.law.cornell.edu/uscode/text/28/1361";
/** Days in the file, as a reader counts them. */
const MARKS: readonly [string, string][] = [["30", "1 month"], ["60", "2 months"], ["90", "3 months"], ["120", "4 months"], ["180", "6 months"], ["270", "9 months"], ["365", "1 year"]];

type Row = { year: number; suits: number; halfDays: number | null; ended: Partial<Record<string, number>>; endings: Partial<Record<string, number>> };

/**
 * How long a lawsuit asking a federal court to order an agency to act takes, and how it ends: every one the courts filed
 * as an immigration case under 28 U.S.C. 1361 (scripts/build_immigration_suit_times.py). The newest court year each of
 * whose lawsuits has had a year to end leads. The file doesn't say why a person dropped a case, so neither does this.
 */
/** The newest year of suits old enough to say how many ended within a year, for this section and the card that leads to it. */
export function newestSuitYear(): Row | null {
  return [...(table.years as Row[])].reverse().find((y) => y.ended["365"] !== undefined && y.halfDays !== null) ?? null;
}

export function DelaySuitTimes() {
  const years = table.years as Row[];
  const year = newestSuitYear();
  if (!year) return null;
  const before = years.find((y) => y.year === year.year - 3);
  const over = Object.values(year.endings).reduce<number>((n, v) => n + (v ?? 0), 0);
  const dropped = year.endings.dropped ?? 0;
  const judged = year.endings.judged ?? 0;
  return (
    <section className="mt-12" aria-labelledby="lawsuit-time">
      <SectionFold headingId="lawsuit-time" foldOnWide title="How long a delay lawsuit takes" line={`Half ended within ${year.halfDays} days`}>
      <p className="mt-2 max-w-3xl text-base leading-relaxed">
        <KeepWhole>
          {`A lawsuit can ask a federal court to order USCIS or another agency to decide. Half of the ${formatInt(year.suits)} filed in the year to September 30, ${year.year} ended within ${year.halfDays} days.${
            before?.halfDays ? ` Three years earlier it was ${before.halfDays} days.` : ""
          }`}
        </KeepWhole>
      </p>
      <BarRows
        className="mt-5 max-w-3xl"
        inline
        max={1}
        label={`Share of these lawsuits that had ended, by time since filing, year to September ${year.year}`}
        rows={MARKS.flatMap(([days, words]) => {
          const share = year.ended[days];
          return share === undefined ? [] : [{ key: days, label: `Within ${words}`, value: share, text: formatShare(share), tone: "green" as const }];
        })}
      />{" "}
      <p className="mt-5 max-w-3xl text-base leading-relaxed">
        <KeepWhole>
          {`Of those that ended, ${formatShareOf(dropped, over)} did because the person who sued dropped the case, and a judge ruled on ${formatShareOf(judged, over)}. The records don't say whether a decision on the application came first.`}
        </KeepWhole>
      </p>{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {"Source: our count of the "}
        <NewTabLink href={table.page} inline>Federal Judicial Center&apos;s record of every civil case</NewTabLink>
        {`, through ${longDate(table.through)}: new immigration lawsuits citing `}
        <NewTabLink href={LAW} inline><KeepWhole>28 U.S.C. § 1361</KeepWhole></NewTabLink>
        {". Lawsuits over a delay that cite only another law aren't in it."}
      </p>
      </SectionFold>
    </section>
  );
}
