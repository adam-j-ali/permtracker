import type { ReactNode } from "react";

import { SectionNext } from "@/components/board/perm/BoardParts";
import { SeasonalNowStrip } from "@/components/board/seasonal/BoardParts";
import { FORM_ORDER, SeasonalFormsSection } from "@/components/board/seasonal/FormsSection";
import { SeasonalMonthsSection } from "@/components/board/seasonal/MonthsSection";
import { ProgramSwitch } from "@/components/board/seasonal/ProgramSwitch";
import { SeasonalTodaySection } from "@/components/board/seasonal/TodaySection";
import { SeasonalWaitSection, type TimingRow } from "@/components/board/seasonal/WaitSection";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { ChapterNav } from "@/components/entities/Chapters";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { BOARD_GRAINS, type BoardBar, type BoardGrain } from "@/lib/boardMonths";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import type { FlagSummary } from "@/lib/db/flagCases";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getDailyDecisions, type DailyDecisions } from "@/lib/db/publicData";
import { getSeasonalBoardReads, type SeasonalBoardReads } from "@/lib/db/seasonalBoard";
import { getSeasonalPublishedSummary, getSeasonalSummary } from "@/lib/db/seasonalCases";
import { getSeasonalTiming } from "@/lib/db/seasonalTiming";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { filedLastMonth, waitingSplit } from "@/lib/figureVisuals";
import { formatInt } from "@/lib/format";
import { filingMonthDays } from "@/lib/pwdBoardMonths";
import { lineFromDays, waitPhrase, type PwdLine } from "@/lib/pwdLine";
import {
  counts,
  fileDecidedBars,
  h2aShortFrom,
  programDays,
  programFiledBars,
  programMonths,
  programVisas,
  programWords,
  PROGRAM_VISA,
  seasonalDayOf,
  seasonalDays,
  seasonalFlow,
  seasonalReading,
  seasonalWaits,
  SEASONAL_FLOOR,
  SEASONAL_PROGRAMS,
  type FileSeries,
  type FormRole,
  type LeftOut,
  type SeasonalProgram,
} from "@/lib/seasonalBoard";
import type { SeasonalVisa } from "@/lib/seasonalForms";
import type { SeasonalTiming } from "@/lib/seasonalTiming";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { longDate, monthDay } from "@convex/lib/months";
import { BOARD_DATASETS, LIST_DATASETS } from "./datasets";

/**
 * The seasonal and CNMI work board (U1 stage 4, Dec 2026): one page for H-2A, H-2B and CW-1, with a picker for one
 * program or all three. For each: where DOL is in the wage request line, what it decided on its newest working day,
 * every filing month (filed in or decided in, by month, quarter or fiscal year, each against the same period a year
 * earlier, a month opened in place to its days), each day's work and filings, how long these take, each form and what
 * DOL decides, and every filing, findable by employer. The PERM, wage request and LCA boards' shape
 * (src/components/board/lca/LcaBoard.tsx).
 *
 * In reading order: the search box (the list's own, so a search opens its answer in place), the picker, then the
 * picked program's strip of figures, filing months, newest day, each day, wait and forms, and the list of filings in
 * short pages.
 *
 * TWO RECORDS, SAID APART. Our check of DOL's case-status service holds every H-2A, H-2B and CW-1 filing DOL has
 * confirmed, pending ones included, read every morning (the rules are src/lib/seasonalBoard.ts). DOL's quarterly files
 * hold every decided application with the wage, the workers and the work period, through the last published quarter:
 * the decided months, each visa's outcomes and the typical wait are theirs.
 */

export interface SeasonalBoardData {
  summary: FlagSummary | null;
}

/** DOL's decisions per day in its H-2A, H-2B and CW-1 files (scripts/build_daily_decisions.py). */
const DECIDED_SERIES: readonly { visa: SeasonalVisa; source: string }[] = [
  { visa: "H-2A", source: "dol-disclosure-h2a" },
  { visa: "H-2B", source: "dol-disclosure-h2b" },
  { visa: "CW-1", source: "dol-disclosure-cw1" },
];

const ALL_ROLES: readonly FormRole[] = ["application", "wage", "jobOrder"];
/** The filing months a month picker offers: a year of them. */
const MONTHS_OPENED = 12;

/** The forms each program files, in words: H-2A has no wage request, H-2B and CW-1 no job order. */
const FORMS_WORDS: Readonly<Record<SeasonalProgram, string>> = {
  all: "applications, wage requests and job orders",
  "h-2a": "applications and job orders",
  "h-2b": "applications and wage requests",
  "cw-1": "applications and wage requests",
};

/** The last whole month before `today`, "YYYY-MM". */
function lastMonthKey(today: string): string {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Several visas' days summed into one series, for the one chart. */
function sumDays(series: readonly (readonly DailyDecisions[])[]): DailyDecisions[] {
  const by = new Map<string, DailyDecisions>();
  for (const days of series) {
    for (const d of days) {
      const t = by.get(d.date) ?? { date: d.date, total: 0, certified: 0, denied: 0, withdrawn: 0 };
      t.total += d.total;
      t.certified += d.certified;
      t.denied += d.denied;
      t.withdrawn += d.withdrawn;
      by.set(d.date, t);
    }
  }
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** A visa's typical wait in DOL's files, as the wait section prints it: from filing, or before the first day of work. */
function timingRow(visa: SeasonalVisa, t: SeasonalTiming | null): TimingRow | null {
  const v = t?.[visa];
  if (!v) return null;
  const start = visa === "H-2A" && v.leadDays ? v.leadDays : null;
  const p = start ?? v.daysToDecision;
  if (!p) return null;
  return {
    visa,
    basis: start ? "start" : "filed",
    n: p.n,
    p25: p.p25,
    p50: p.p50,
    p75: p.p75,
    from: v.decidedFrom,
    to: v.decidedTo,
    ...(start && v.onTime ? { onTime: { share: v.onTime.share, deadlineDays: v.onTime.deadlineDays } } : {}),
  };
}

export async function SeasonalBoard({ cases }: { cases?: (body: ReactNode, data: SeasonalBoardData) => ReactNode } = {}) {
  const [summary, published, timing, times, ...decided] = await Promise.all([
    getSeasonalSummary(),
    getSeasonalPublishedSummary().catch(softFail("seasonal-cases/board.getSeasonalPublishedSummary", [])),
    getSeasonalTiming(),
    getProcessingTimes().catch(softFail("seasonal-cases/board.getProcessingTimes", null)),
    // No catch: one visa's series missing would leave that visa out of the decided months and the rates, so a failed
    // read fails the render and the last good page stays.
    ...DECIDED_SERIES.map((s) => getDailyDecisions(s.source)),
  ]);
  const reads: SeasonalBoardReads | null = await getSeasonalBoardReads().catch(softFail("seasonal-cases/board.getSeasonalBoardReads", null));

  // The render's clock comes with the reads, so every day on the board is said against one.
  const now = reads?.now ?? Date.parse(`${easternDay()}T12:00:00Z`);
  const today = easternDay(now);
  const asOf = reads?.asOf ?? null;
  const readDay = asOf !== null ? seasonalDayOf(asOf) : null;
  const since = reads?.since ?? null;
  const wholeFrom = since ? since.slice(0, 7) : null;
  const shortFrom = reads ? h2aShortFrom(reads.filed) : null;
  const filesOf = (visa: SeasonalVisa) => published.find((p) => p.visa === visa)?.summary ?? null;
  const series: FileSeries[] = DECIDED_SERIES.map((s, i) => ({ visa: s.visa, days: decided[i] ?? [], files: filesOf(s.visa)?.files ?? {} }));
  const dolQueue = (visa: SeasonalVisa) =>
    (times?.pwdQueues ?? []).find((q) => q.program.replace(/[^A-Z0-9]/gi, "").toUpperCase() === visa.replace("-", ""))?.oewsReceiptDate ?? null;

  /** Everything one program's body draws, worked out here so the page carries a few hundred numbers per program. */
  const viewOf = (program: SeasonalProgram) => {
    const visas = programVisas(program);
    const short = shortFrom && (program === "all" || program === "h-2a") ? shortFrom : null;
    const leftOut: LeftOut[] = short ? [{ code: "H-300", from: short }] : [];
    const shortNote = short
      ? `Our check is missing most H-2A applications filed since ${formatMonth(short)}, when DOL began numbering each one with its job order's number, so they're left out.`
      : null;
    const nouns = program === "all" ? "H-2A, H-2B and CW-1 filings" : `${PROGRAM_VISA[program]} filings`;
    const grains = (f: (g: BoardGrain) => BoardBar[]) =>
      Object.fromEntries(BOARD_GRAINS.map((g) => [g, f(g)])) as Record<BoardGrain, BoardBar[]>;
    const bars = {
      filed: grains((g) => (reads && wholeFrom ? programFiledBars(reads.filed, reads.inProcess, program, g, today, wholeFrom, shortFrom) : [])),
      decided: grains((g) => fileDecidedBars(series.filter((s) => visas.includes(s.visa)), g)),
    };

    // A filing month opened in place: the newest year of application months the check holds whole and in full.
    const appFiled = reads ? programDays(reads.filed, program, ["application"], leftOut) : [];
    const appWaiting = reads ? programDays(reads.inProcess, program, ["application"], leftOut) : [];
    const opened = [...new Set(appFiled.map(([d]) => d.slice(0, 7)))]
      .filter((m) => !short || m < short)
      .sort()
      .slice(-MONTHS_OPENED)
      .flatMap((m) => {
        const d = filingMonthDays(appFiled, appWaiting, m);
        return d ? [{ key: m, label: formatMonth(m) ?? m, days: d }] : [];
      });

    // H-2A alone, while the check runs short: its days would read as a handful, so they're withheld and said so.
    const withheld =
      program === "h-2a" && short
        ? `Each day's H-2A decisions aren't counted here while our check is missing most H-2A applications filed since ${formatMonth(short)}. DOL's published files count them in the decided months above.`
        : null;
    const days = reads && !withheld ? seasonalDays(reads.moves, program, readDay, leftOut) : [];
    const reading = reads && !withheld ? seasonalReading(days, asOf, now) : null;
    const decidedFiled = reads ? programDays(reads.filed, program, ["application", "wage"], leftOut) : [];
    const flow = reads ? seasonalFlow(days, decidedFiled, reading?.last?.date ?? null) : null;
    const wageWaits = reads ? seasonalWaits(reads.moves, program, "wage", leftOut) : [];
    const appWaits = reads && !withheld ? seasonalWaits(reads.moves, program, "certified", leftOut) : [];

    // Where DOL is: the earliest busy filing day of wage requests it hasn't decided half of (the wage request line's rule).
    const line: PwdLine | null =
      reads && asOf !== null
        ? lineFromDays(programDays(reads.filed, program, ["wage"]), programDays(reads.inProcess, program, ["wage"]), easternDay(asOf))
        : null;
    const wageVisas = visas.filter((v) => v !== "H-2A");

    // Waiting now: every form's filings since the board's first month. DOL's service still reads IN PROCESS on H-2B
    // applications filed years ago, whose seasons are long over; they're counted apart, never as waiting.
    const inWindow = (d: string) => since !== null && d >= since;
    const waitingRows = reads ? programDays(reads.inProcess, program, ALL_ROLES) : [];
    const waitingNow = waitingRows.filter(([d]) => inWindow(d)).reduce((n, [, c]) => n + c, 0);
    const stale = waitingRows.filter(([d]) => !inWindow(d)).reduce((n, [, c]) => n + c, 0);
    const heldNow = reads ? programDays(reads.filed, program, ALL_ROLES).reduce((n, [, c]) => n + c, 0) : 0;
    const split = heldNow > 0 ? waitingSplit({ total: heldNow, pending: waitingNow, decided: heldNow - waitingNow }, nouns) : undefined;

    // Last month's filings against the same month a year earlier, every form; none of a month the check runs short in.
    const monthsAll = reads ? programMonths(reads.filed, reads.inProcess, program, ALL_ROLES, leftOut) : [];
    const counted = filedLastMonth(monthsAll, today, "last-year");
    // A change is drawn only from SEASONAL_FLOOR filings or more a year earlier: CW-1 is small.
    const shown = lastMonthKey(today);
    const yearBefore = monthsAll.find((m) => m.month === `${Number(shown.slice(0, 4)) - 1}${shown.slice(4)}`);
    const lastShort = !!short && !!counted && today.slice(0, 7) > short;
    // A month the check runs short in is set against nothing.
    const lastMonth =
      counted && (lastShort || (yearBefore?.total ?? 0) < SEASONAL_FLOOR)
        ? { label: counted.label, value: counted.value, kind: counted.kind, spark: counted.spark }
        : counted;

    const newestWait = wageWaits.at(-1) ?? appWaits.at(-1) ?? null;
    const fileRows = visas.map((v) => filesOf(v)).filter((x): x is NonNullable<typeof x> => !!x);
    const fileThrough = fileRows.map((f) => f.latestDecision).filter((d): d is string => !!d).sort()[0] ?? null;
    const sumFiles = fileRows.reduce((n, f) => n + f.rows, 0);
    const decidedDays = sumDays(DECIDED_SERIES.map((s, i) => (visas.includes(s.visa) ? (decided[i] ?? []) : [])));
    const perVisa = DECIDED_SERIES.map((s, i) => {
      const d = visas.includes(s.visa) ? (decided[i] ?? []) : [];
      const sum = (k: "total" | "certified" | "denied" | "withdrawn") => d.reduce((n, x) => n + x[k], 0);
      return { visa: s.visa, total: sum("total"), certified: sum("certified"), denied: sum("denied"), withdrawn: sum("withdrawn") };
    }).filter((v) => v.total > 0);
    const forms = FORM_ORDER.filter((p) => counts(p === "JO-A-300" ? "JO-A-" : p, program, ALL_ROLES)).map((p) => ({
      prefix: p,
      n: summary?.byPrefix[p] ?? 0,
      pending: summary?.pendingByPrefix[p] ?? 0,
    }));

    return {
      program,
      nouns,
      shortNote,
      withheld,
      bars,
      opened,
      days,
      reading,
      decidedFiled,
      flow,
      wageWaits,
      appWaits,
      line,
      wageVisas,
      waitingNow,
      stale,
      split,
      lastMonth,
      lastShort,
      newestWait,
      newestWaitWhat: wageWaits.length ? "wage requests" : "applications certified",
      file: sumFiles > 0 ? { rows: sumFiles, through: longDate(fileThrough) } : null,
      fileThrough: longDate(fileThrough),
      decidedDays,
      perVisa,
      forms,
      timing: visas.map((v) => timingRow(v, timing)).filter((r): r is TimingRow => !!r),
      dolQueues: wageVisas.map((v) => ({ visa: v, month: dolQueue(v) })),
    };
  };

  const views = Object.fromEntries(SEASONAL_PROGRAMS.map((p) => [p, viewOf(p)])) as Record<SeasonalProgram, ReturnType<typeof viewOf>>;
  const all = views.all;
  // The opening line holds 25 words at most (scripts/audit_headings.py): the live answer and one short line. The wait
  // and what the page covers go in the paragraph after it.
  const lede = [
    all.reading?.last ? `DOL decided ${formatInt(all.reading.last.total)} ${all.nouns} on ${monthDay(all.reading.last.date)}.` : null,
    all.line ? `It's deciding wage requests filed ${monthDay(all.line.day)}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const waitLine = all.line ? `The ones filed that day have waited ${waitPhrase(all.line.waitDays)}. ` : "";

  const panel = (v: ReturnType<typeof viewOf>) => {
    const lineDay = v.line ? longDate(v.line.day) : null;
    const wageWords = v.wageVisas.length > 1 ? "H-2B and CW-1" : (v.wageVisas[0] ?? "");
    const sections = [
      { id: "now", label: "Now" },
      { id: "months", label: "Filing months" },
      ...(v.reading && (v.reading.last || v.reading.before) ? [{ id: "today", label: "Last working day" }] : []),
      { id: "days", label: "Each day" },
      { id: "wait", label: "How long" },
      { id: "forms", label: "Forms" },
      ...(cases ? [{ id: "browse", label: "Filings" }] : []),
    ];
    return (
      <>
        <ChapterNav items={sections} />{" "}
        <section aria-label={`${programWords(v.program)} filings at DOL now`}>
          {v.shortNote ? <p className="mb-3 max-w-3xl border-l-4 border-data-warn pl-4 text-base leading-relaxed">{keepWhole(v.shortNote)}</p> : null}
          <SeasonalNowStrip
            working={
              v.line && lineDay
                ? {
                    label: `DOL is deciding ${wageWords} wage requests filed on`,
                    value: lineDay,
                    split: {
                      parts: [
                        { value: Math.round(v.line.filed * v.line.decidedShare), tone: "good" as const },
                        { value: v.line.filed - Math.round(v.line.filed * v.line.decidedShare), tone: "wait" as const },
                      ],
                      label: `${Math.round(v.line.decidedShare * 100)}% of the ${formatInt(v.line.filed)} wage requests filed that day are decided.`,
                    },
                    // No link on the lime card: a link's colour on lime falls under the contrast floor.
                    note: `${Math.round(v.line.decidedShare * 100)}% of that day's ${formatInt(v.line.filed)} decided, our check of ${longDate(v.line.asOf)}.`,
                  }
                : null
            }
            reading={v.reading}
            waiting={
              reads && since
                ? {
                    n: v.waitingNow,
                    note: `${v.program === "all" && summary?.asOf ? `Checked ${longDate(summary.asOf)}. ` : ""}Filed since ${formatMonth(since.slice(0, 7))}.${
                      v.stale ? ` ${formatInt(v.stale)} older ones are left out.` : ""
                    }`,
                    ...(v.split ? { split: v.split } : {}),
                  }
                : null
            }
            decided={
              v.program === "all" && summary
                ? {
                    n: summary.decided,
                    note: (() => {
                      const earliest = [...summary.byMonth].map((m) => m.month).sort()[0];
                      return earliest && longDate(`${earliest}-01`) ? `Filed since ${longDate(`${earliest}-01`)}` : "Every filing our check holds";
                    })(),
                  }
                : null
            }
            wait={v.newestWait ? { days: v.newestWait.days, on: v.newestWait.date, what: `${v.newestWaitWhat === "wage requests" ? "Wage requests" : "Applications"} decided ${monthDay(v.newestWait.date)} waited` } : null}
            filed={
              v.lastMonth
                ? {
                    ...v.lastMonth,
                    note: `${programWords(v.program)} ${FORMS_WORDS[v.program]}, by the month filed${v.lastShort ? ". H-2A applications are left out" : ""}`,
                  }
                : null
            }
            file={v.file}
          />{" "}
          <FinePrint summary="How these are measured" className="mt-3">
            <div className="space-y-3 text-base leading-relaxed text-soft">
              <p>
                {keepWhole(
                  "The day DOL is deciding is the earliest busy filing day of wage requests it hasn't decided half of. DOL works wage requests in filing order. It decides H-2A applications against the first day of work and works the H-2B applications filed when a season opens in random groups, so their filing days say less about where it is.",
                )}
              </p>{" "}
              <p>
                {keepWhole(
                  "DOL decides through its working day, and our check reads its case status once a day, early the next morning, so each day's count is whole the morning after. A job order's approval is its own step and isn't counted as a decision: those come on weekends and holidays too.",
                )}
              </p>{" "}
              <p>
                {keepWhole(
                  "Waiting counts every form filed since the board's first month. DOL's service still reads IN PROCESS on some H-2B applications filed years ago, whose seasons are long over, and those are counted apart.",
                )}
              </p>
            </div>
          </FinePrint>
        </section>{" "}

        <SeasonalMonthsSection
          bars={v.bars}
          months={v.opened}
          nouns={`${programWords(v.program)} applications`}
          filesThrough={v.fileThrough}
          shortNote={v.shortNote}
          program={v.program}
        />{" "}
        <SectionNext
          label="Next steps for a filing"
          steps={[
            { href: "/perm-case-status", label: "Look up a filing by its number" },
            { href: "/perm-case-alerts", label: "Email me the day my filing is decided" },
            { href: "#wait", label: "When mine will likely be decided" },
          ]}
        />{" "}

        <SeasonalTodaySection
          reading={v.reading}
          days={v.days}
          filedByDay={v.decidedFiled}
          flow={v.flow}
          nouns={v.nouns}
          withheld={v.withheld}
          filedWords={v.program === "h-2a" ? "applications" : "applications and wage requests"}
        />{" "}

        <SeasonalWaitSection
          wage={v.wageWaits}
          certified={v.appWaits}
          dol={{ queues: v.dolQueues, asOf: formatAsOf(times?.pwdAsOf) }}
          timing={v.timing}
          asOf={asOf}
          withheld={v.withheld}
        />{" "}

        <SeasonalFormsSection
          forms={v.forms}
          total={summary?.total ?? 0}
          decided={v.decidedDays}
          perVisa={v.perVisa}
          published={published
            .filter((p) => programVisas(v.program).includes(p.visa))
            .map((p) => ({ visa: p.visa, rows: p.summary.rows, latestDecision: p.summary.latestDecision }))}
        />{" "}
        <SectionNext
          label="Next steps"
          steps={[
            { href: "/guides/h2a-case-status-and-timing", label: "What each H-2A status means" },
            { href: "/guides/h2b-and-cw1-case-status-and-timing", label: "What each H-2B and CW-1 status means" },
            { href: "/case-search", label: "Search every DOL program at once" },
          ]}
        />
      </>
    );
  };

  const panels = Object.fromEntries(SEASONAL_PROGRAMS.map((p) => [p, panel(views[p])])) as Record<SeasonalProgram, ReactNode>;
  // The wait and what the page covers open the board under the search box: in the header they pushed the box's field
  // below a phone's first screen (886 px of 844, Dec 2 2026). The box itself says to search by employer or number.
  const intro = lede ? (
    <p className="max-w-2xl text-base leading-relaxed text-soft">
      {waitLine}
      {keepWhole("Seasonal farm and non-farm work and the Northern Mariana Islands' CW-1 are all here.")}
    </p>
  ) : null;
  const body = (
    <>
      {intro}{" "}
      <ProgramSwitch panels={panels} />
    </>
  );

  const datasetSchema = datasetSchemaFor(SITE_URL, BOARD_DATASETS, {
    name: "H-2A, H-2B and CW-1 filings by filing month",
    description:
      "How many H-2A, H-2B and CW-1 applications, wage requests and job orders DOL has decided and how many are still waiting, by the month they were filed, with what DOL decided each day and the filing day of the wage requests it's deciding. Read per filing from DOL's own case-status service.",
    url: `${SITE_URL}/seasonal-cases`,
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />

      <header>
        <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">
          Where <KeepWhole>H-2A, H-2B or CW-1</KeepWhole> filings stand at DOL
        </h1>{" "}
        {/* The answer first: the sentence a search result or an AI answer quotes. */}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {lede ? keepWhole(`${lede} Search by employer below.`) : keepWhole("Seasonal farm and non-farm work, and the Northern Mariana Islands' CW-1.")}
        </p>
      </header>{" "}

      <div className="mt-10">{cases ? cases(body, { summary }) : <div className="space-y-10">{body}</div>}</div>{" "}

      <PageBasics page="seasonal-cases" />{" "}
      <DataProvenance datasets={[...new Set([...BOARD_DATASETS, ...LIST_DATASETS])]} className="mt-8 border-t-2 border-border pt-4" />
    </div>
  );
}
