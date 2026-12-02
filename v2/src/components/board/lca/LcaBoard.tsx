import type { ReactNode } from "react";

import { SectionNext } from "@/components/board/perm/BoardParts";
import { LcaNowStrip } from "@/components/board/lca/BoardParts";
import { BOARD_DATASETS, LIST_DATASETS } from "./datasets";
import { LcaMonthsSection } from "@/components/board/lca/MonthsSection";
import { LcaTodaySection } from "@/components/board/lca/TodaySection";
import { LcaWaitSection } from "@/components/board/lca/WaitSection";
import { StepBothSources } from "@/components/community/StepBothSources";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { ChapterNav } from "@/components/entities/Chapters";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { BOARD_GRAINS, BOARD_SPANS, decidedBars, type BoardBar, type BoardGrain } from "@/lib/boardMonths";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getLcaBoardReads } from "@/lib/db/lcaBoard";
import { getLcaDisclosureSummary, getLcaSummary } from "@/lib/db/lcaCases";
import type { FlagDisclosureSummary, FlagSummary } from "@/lib/db/flagCases";
import { formatMonth } from "@/lib/dolFormat";
import { filedLastMonth, waitingSplit } from "@/lib/figureVisuals";
import { chartMonths } from "@/lib/filingMonths";
import { formatInt } from "@/lib/format";
import { lcaDays, lcaFlow, lcaToday, lcaWaits, wholeMonthDays, workdayRunning } from "@/lib/lcaBoard";
import { filingMonthDays, pwdFiledBars } from "@/lib/pwdBoardMonths";
import { lineFromDays, waitPhrase } from "@/lib/pwdLine";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { longDate } from "@convex/lib/months";

/**
 * The H-1B LCA board (U1 stage 4, Dec 2026): one page for where DOL is in the LCA line, what it decided today, every
 * filing month (filed in or decided in, by month, quarter or fiscal year, each against the period before or a year
 * earlier, a month opened in place to its days), each day's work and filings, how long an LCA takes, and every LCA,
 * findable by employer. The PERM and wage request boards' shape (src/components/board/perm/PermBoard.tsx,
 * src/components/board/pwd/PwdBoard.tsx).
 *
 * In reading order: the search box (the LCA list's own, so a search opens its answer in place), then the strip of
 * figures, the filing months, today, each day, the wait, and the list of LCAs in short pages.
 *
 * TWO RECORDS, SAID APART. Our check of DOL's case-status service holds every LCA DOL has confirmed since January 2026,
 * in process ones included, with no wage; it reads DOL every morning, after DOL's batch of certifications (the rules
 * are src/lib/lcaBoard.ts). DOL's quarterly files hold every decided LCA with the wage offered, through the last
 * published quarter, on the LCA database. Every figure on the board is our check's; the files' count and the wage are
 * the list's and the strip's last figure.
 */

export interface LcaBoardData {
  summary: FlagSummary | null;
  disclosure: FlagDisclosureSummary | null;
}

/**
 * The board, with the LCA list as its slot: the page passes a function that draws the list around the board's body
 * (the list's search first, the body, then its pages of LCAs). The list reads a route behind the browser check, which
 * a frame on another site can't pass, so a frame of this board would leave the slot out and draw the body alone
 * (scripts/test_data_routes.py follows the imports).
 */
export async function LcaBoard({ cases }: { cases?: (body: ReactNode, data: LcaBoardData) => ReactNode } = {}) {
  const [summary, disclosure] = await Promise.all([getLcaSummary(), getLcaDisclosureSummary()]);
  // The filing months the record holds whole: the check's walk reached only slivers of the months before January 2026.
  const held = chartMonths(summary?.byMonth ?? [], BOARD_SPANS.month);
  const reads = await getLcaBoardReads(held[0] ? `${held[0].month}-01` : null).catch(softFail("lca-cases/board.getLcaBoardReads", null));

  // The render's clock comes with the reads, so every "today" on the board is said against one.
  const now = reads?.now ?? Date.parse(`${easternDay()}T12:00:00Z`);
  const today = easternDay(now);
  const asOf = reads?.asOf ?? null;
  const readDay = asOf !== null ? easternDay(asOf) : null;
  const days = reads ? lcaDays(reads.moves, readDay) : [];
  const reading = reads ? lcaToday(days, asOf, now) : null;
  const waits = reads ? lcaWaits(reads.waits) : [];
  const newestWait = waits.at(-1) ?? null;
  const flow = reads ? lcaFlow(days, reads.filedByDay, today) : null;
  // Where DOL is: the earliest busy filing day it hasn't decided half of (the wage request line's rule).
  const line = reads && readDay ? lineFromDays(reads.filedByDay, reads.inProcessByDay, readDay) : null;
  const lineDay = line ? longDate(line.day) : null;

  // The period bars, both lenses at every grain, worked out here so the page carries a few hundred numbers.
  const frontMonth = line ? line.day.slice(0, 7) : null;
  const decidedDays = wholeMonthDays(days);
  const through = readDay ?? decidedDays.at(-1)?.date ?? today;
  const grains = (f: (g: BoardGrain) => BoardBar[]) =>
    Object.fromEntries(BOARD_GRAINS.map((g) => [g, f(g)])) as Record<BoardGrain, BoardBar[]>;
  const bars = {
    filed: grains((g) => pwdFiledBars(summary?.byMonth ?? [], g, frontMonth, today)),
    // A period still running is set against the other period's first working days: LCAs move on no other day.
    decided: grains((g) => workdayRunning(decidedBars(decidedDays, g, through), decidedDays, g)),
  };
  // Each filing month our check holds from its first day, opened in place to its days.
  const monthDays = reads
    ? held.flatMap(({ month }) => {
        const d = filingMonthDays(reads.filedByDay, reads.inProcessByDay, month);
        return d ? [{ key: month, label: formatMonth(month) ?? month, days: d }] : [];
      })
    : [];

  const split = waitingSplit(summary, "LCAs");
  const lastMonth = summary?.asOf ? filedLastMonth(summary.byMonth, summary.asOf) : undefined;
  const where =
    line && lineDay
      ? `By our check of ${longDate(line.asOf)}, DOL is deciding LCAs filed ${lineDay}${
          line.before ? ` and has decided ${Math.round(line.before.decidedShare * 100)}% of those filed ${longDate(line.before.day)}` : ""
        }.`
      : null;
  const lede = line && lineDay ? `DOL is deciding H-1B LCAs filed ${lineDay}, ${waitPhrase(line.waitDays)} after they were filed.` : "";

  const datasetSchema = datasetSchemaFor(SITE_URL, BOARD_DATASETS, {
    name: "H-1B labor condition applications by filing month",
    description:
      "How many H-1B, H-1B1 and E-3 labor condition applications DOL has decided and how many are still in process, by the month they were filed, with the filing day DOL is deciding and what it decided each day. Read per LCA from DOL's own case-status service.",
    url: `${SITE_URL}/lca-cases`,
  });

  const sections = [
    { id: "now", label: "Now" },
    { id: "months", label: "Filing months" },
    ...(reading && (reading.today || reading.last) ? [{ id: "today", label: "Today" }] : []),
    { id: "days", label: "Each day" },
    { id: "wait", label: "How long" },
    ...(cases ? [{ id: "browse", label: "LCAs" }] : []),
  ];

  const body = (
    <>
      <ChapterNav items={sections} />{" "}
      {/* Where DOL is, today with the read's time and the last whole day, what's still in process, the wait, the last
          month's filings and DOL's files: the boards' strip, DOL's line in lime, the colour that marks it on the bars. */}
      <section aria-label="H-1B LCAs at DOL now">
        <LcaNowStrip
          reading={reading}
          working={
            line && lineDay
              ? {
                  value: lineDay,
                  split: {
                    parts: [
                      { value: Math.round(line.filed * line.decidedShare), tone: "good" as const },
                      { value: line.filed - Math.round(line.filed * line.decidedShare), tone: "wait" as const },
                    ],
                    label: `${Math.round(line.decidedShare * 100)}% of the ${formatInt(line.filed)} LCAs filed that day are decided.`,
                  },
                  // No link on the lime card: a link's colour on lime falls under the contrast floor.
                  note: `${Math.round(line.decidedShare * 100)}% of that day's ${formatInt(line.filed)} decided, our check of ${longDate(line.asOf)}.`,
                }
              : null
          }
          waiting={
            summary
              ? { n: summary.pending, note: "DOL has seven working days to decide one", ...(split ? { split } : {}) }
              : null
          }
          wait={newestWait ? { workdays: newestWait.workdays, on: newestWait.date } : null}
          filed={lastMonth ?? null}
          file={disclosure ? { rows: disclosure.rows, through: longDate(disclosure.latestDecision) } : null}
        />{" "}
        <FinePrint summary="How these are measured" className="mt-3">
          <div className="space-y-3 text-base leading-relaxed text-soft">
            <p>
              The day DOL is deciding is the earliest busy filing day it hasn&apos;t decided half of. It comes from our
              check of every LCA still in process. DOL issues its certifications in one batch early each working
              morning. Our check reads DOL every morning after that batch, so today&apos;s count is the batch itself. Each
              day is dated by the morning DOL issued it, and a withdrawal an employer makes during a day is counted the
              next morning.
            </p>{" "}
            <p>
              The wait is how long the LCAs DOL certified on its newest morning had waited, counted in DOL working days
              from the day the middle one was filed. The decided count is DOL&apos;s own published files, which carry the
              wage offered on every decided LCA through the last published quarter.
            </p>
          </div>
        </FinePrint>
      </section>{" "}

      <LcaMonthsSection
        bars={bars}
        months={monthDays}
        frontDay={line?.day ?? null}
        frontMonth={frontMonth}
        where={where}
        decidedFrom={decidedDays[0]?.date ?? null}
      />{" "}
      <SectionNext
        label="Next steps for a filed LCA"
        steps={[
          { href: "/perm-case-status", label: "Look up an LCA by its number" },
          { href: "/perm-case-alerts", label: "Email me the day my LCA is decided" },
          { href: "#wait", label: "When mine will likely be certified" },
        ]}
      />{" "}

      <LcaTodaySection reading={reading} days={days} filedByDay={reads?.filedByDay ?? []} flow={flow} />{" "}

      <LcaWaitSection waits={waits} today={today} asOf={asOf} />{" "}
      <SectionNext
        label="Next steps after the LCA"
        steps={[
          { href: "/lca-wages", label: "H-1B salaries, from DOL's LCA files" },
          { href: "/h1b-employers", label: "Top H-1B employers" },
          { href: "/h1b-lottery-odds", label: "H-1B lottery odds" },
        ]}
      />
    </>
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />

      <header>
        <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">
          Where <KeepWhole>H-1B</KeepWhole> LCAs stand at DOL
        </h1>{" "}
        {/* The answer first: the sentence a search result or an AI answer quotes. */}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {lede ? <>{keepWhole(lede)} </> : null}
          Search by the employer&apos;s name to find one.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          The employer files it with DOL before the <KeepWhole>H-1B</KeepWhole> petition. The search gives its number, the
          job title, the filing date and the status.
        </p>
      </header>{" "}

      <div className="mt-10">{cases ? cases(body, { summary, disclosure }) : <div className="space-y-10">{body}</div>}</div>{" "}

      <StepBothSources here="/lca-cases" groups={["h1b"]} />{" "}
      <PageBasics page="lca-cases" />{" "}
      <DataProvenance datasets={[...new Set([...BOARD_DATASETS, ...LIST_DATASETS])]} className="mt-8 border-t-2 border-border pt-4" />
    </div>
  );
}
