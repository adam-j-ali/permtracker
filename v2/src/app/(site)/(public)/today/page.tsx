import type { Metadata } from "next";
import { NextTool } from "@/components/tools/NextTool";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import {
  BulletinGrid,
  DecidedBar,
  FlowPair,
  moved,
  Station,
  statusMoveOf,
  StatusTiles,
  Track,
  WaitBar,
} from "@/components/board/BoardParts";
import { BulletinPair } from "@/components/board/BulletinPair";
import { packBulletins } from "@/lib/bulletinPair";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { NewestDays } from "@/components/board/NewestDays";
import { BulletinStation, type BulletinLine } from "@/components/board/BulletinStation";
import { StagePicker, type StageCard } from "@/components/board/StagePicker";
import { DecisionPeriods } from "@/components/pulse/DecisionPeriods";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PhonePart } from "@/components/ui/phone-part";
import { SectionFold } from "@/components/ui/section-fold";
import { DataTour } from "@/components/tools/DataTour";
import { loadTourReadings } from "@/components/tools/tourReadings";
import { QueueTape } from "@/components/tools/QueueTape";
import { buttonVariants } from "@/components/ui/button";
import {
  aboutMonths,
  backlogStatus,
  bulletinMoves,
  bulletinShift,
  bulletinStatus,
  cutoffPaceFact,
  lineFlow,
  medianShift,
  paceFacts,
  paceReading,
  paceStatus,
  positionShift,
  rulerOf,
  waitScaleDays,
  type SpanReading,
} from "@/lib/board";
import { decisionViews } from "@/lib/decisionPeriods";
import { packViews } from "@/lib/decisionPeriodsPack";
import { getActivitySeries } from "@/lib/db/activity";
import { easternDay } from "@convex/lib/time";
import { getPermBoard, getPwdBoard } from "@/lib/db/board";
import { getBulletinBoard } from "@/lib/db/bulletin";
import { getDolPosition } from "@/lib/db/dolPosition";
import { getNewestDays } from "@/lib/db/newestDays";
import { getLiveCensus } from "@/lib/db/liveCensus";
import { doc, getVisaBulletins } from "@/lib/db/publicData";
import { TrendChip } from "@/components/data/FigureRow";
import { nvcDirection } from "@/lib/nvcDirection";
import { NVC_STEPS, NVC_TIMES_PATH, nvcWeeks, type NvcReading } from "@/lib/nvcTimes";
import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import { getUscisFormHistory, getUscisFormMedian } from "@/lib/db/uscisQuarterly";
import { parseCutoff, type BulletinMonth, type CountryKey } from "@/lib/perm";
import { CALCULATOR_PAGES } from "@/lib/siteMap";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { cn } from "@/lib/utils";
import { checkedPhrase } from "@/lib/checkTimes";
import { longDate, monthDay, monthYear, shiftMonth, shortDate } from "@convex/lib/months";
import { windowText } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";
import { formatDays, formatInt } from "@/lib/format";
import { DataProvenance } from "@/components/data/DataProvenance";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import ShareButtons from "@/components/content/ShareButtons";
import { PendingLink } from "@/components/ui/pending-link";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";

/**
 * Where every step stands today: the one hub, one place with everything. It
 * gathers the answer each data page gives, step by step, with a link to each,
 * and every page keeps its own address. Every answer is a picture first. The
 * data overview that lived at /tools is folded in (its case box, its queue
 * tape, its tour of every data page and its alerts), and /tools answers 308
 * here.
 *
 * Its order: the case box, the four steps, each step picked, the queue, the
 * day at DOL and the bulletin, then the calculators, every page and the alerts.
 *
 * Expired by the sweep (/api/revalidate-sweep), DOL's readings
 * (/api/revalidate-dol) and the bulletin (/api/revalidate-bulletin).
 */
export const revalidate = 21600;

// Its title holds its one name (src/lib/siteMap.ts, OVERVIEW), as its H1 and its card do. "PERM update" is a common
// search this page answers (Search Console, Oct 28 2026: position 30).
const TITLE = "Where Every Step Stands Today";
const DESCRIPTION =
  "The wage request, PERM, I-140 and visa bulletin on one page: where DOL and the State Department are, whether each line is growing, and what moved today.";

export const metadata: Metadata = withSocialCard(
  {
    title: { absolute: `${TITLE} | PERM Tracker` },
    description: DESCRIPTION,
    alternates: { canonical: "/today" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/today" },
  },
  "today",
);

const WAITING = [
  "ANALYST REVIEW",
  "APPLICATION ON HOLD",
  "RFI ISSUED",
  "RECONSIDERATION APPEALS",
  "BALCA APPEALS",
  "NORD ISSUED",
  "PENDING AUDIT RESPONSE",
];
const DECIDED = ["CERTIFIED", "DENIED", "WITHDRAWN"];
// The archive keys categories as the bulletin codes them (EB2, EW3), not "EB-2".
const BULLETIN_CATEGORIES = ["EB1", "EB2", "EB3", "EW3"];
const BULLETIN_COUNTRIES: CountryKey[] = ["worldwide", "china", "india", "mexico", "philippines"];

/** A fold that stands open from a tablet up as a card of a row, as tall as the one beside it. */
const CARD_FOLD = "sm:flex sm:flex-col sm:[&::details-content]:flex sm:[&::details-content]:flex-1 sm:[&::details-content]:flex-col";

export default async function TodayPage() {
  const [perm, pwd, census, series, checks, i140, bulletins, i485, i485History, bulletinBoard] = await Promise.all([
    getPermBoard().catch(softFail("today/page.getPermBoard", null)),
    getPwdBoard().catch(softFail("today/page.getPwdBoard", null)),
    getLiveCensus().catch(softFail("today/page.getLiveCensus", null)),
    // Both whole records of decisions, DOL's file and our check, for the chart's days, weeks, months and years.
    getActivitySeries().catch(softFail("today/page.getActivitySeries", [])),
    getCheckTimes().catch(softFail("today/page.getCheckTimes", null)),
    getUscisFormHistory("I-140").catch(softFail("today/page.getUscisFormHistory.i140", [])),
    getVisaBulletins().catch(softFail("today/page.getVisaBulletins", [])),
    getUscisFormMedian("I-485", "Employment").catch(softFail("today/page.getUscisFormMedian.i485", null)),
    getUscisFormHistory("I-485").catch(softFail("today/page.getUscisFormHistory.i485", [])),
    getBulletinBoard().catch(softFail("today/page.getBulletinBoard", null)),
  ]);
  // The consulate route's newest NVC reading (State's NVC Timeframes page, read weekly), for its step card, and the
  // filing month DOL is deciding (lib/db/dolPosition.ts, each of its reads soft), for the queue tape.
  const [nvcDoc, where, newestDays, reported] = await Promise.all([
    doc<{ readings?: NvcReading[] }>("nvc_timeframes").catch(softFail("today/page.doc.nvc_timeframes", null)),
    getDolPosition(),
    getNewestDays(),
    getReportedSummary().catch(softFail("today/page.getReportedSummary", null)),
  ]);
  // The days people reported from the I-485's approval to the card in the mail, for the last step's card.
  const cardMail = reported?.steps.find((s) => s.id === "gc-card");
  const cardDays = cardMail?.median ?? null;
  const nvcNewest = nvcDoc?.readings?.[0] ?? null;
  const nvcTrend = nvcDirection(nvcWeeks(NVC_STEPS.find((s) => s.key === "documents")!, nvcDoc?.readings ?? []));

  const views = decisionViews(
    series.find((s) => s.source === "dol-disclosure")?.days ?? [],
    series.find((s) => s.source === "sweep-observed")?.days ?? [],
    easternDay(),
  );

  // How many PERM cases sit in each status now, from the census.
  const nowByStatus = new Map<string, number>();
  for (const r of census?.matrix ?? []) {
    const k = r.status.trim().toUpperCase();
    nowByStatus.set(k, (nowByStatus.get(k) ?? 0) + r.n);
  }
  // A status missing from a list that was read didn't move (a zero move); null is only a board that couldn't be read.
  const moveOf = statusMoveOf;
  const waitingRows = WAITING.map((s) => ({
    status: s,
    now: census ? nowByStatus.get(s) ?? 0 : null,
    day: moveOf(perm?.movesDay, s),
    week: moveOf(perm?.movesWeek, s),
  })).filter((r) => (r.now ?? 0) > 0 || moved(r.day) || moved(r.week));
  // A decided status counts what came into it: a certification lapsing isn't a decision undone.
  const decidedParts = DECIDED.map((s) => ({ status: s, n: moveOf(perm?.movesDay, s)?.in ?? 0 }));
  const decidedRows = DECIDED.map((s) => ({
    status: s,
    now: census ? nowByStatus.get(s) ?? 0 : null,
    day: moveOf(perm?.movesDay, s),
    week: moveOf(perm?.movesWeek, s),
  }));

  const analystNow = census ? (nowByStatus.get("ANALYST REVIEW") ?? 0) : null;

  // The I-140's quarterly medians, newest last.
  const i140Points = i140
    .filter((p) => p.medianMonths !== null)
    .slice(-4)
    .map((p) => ({ key: `${p.fy}-${p.quarter}`, tick: `Q${p.quarter} ’${String(p.fy).slice(2)}`, value: p.medianMonths! }));
  const i140Now = i140Points.at(-1) ?? null;

  // The newest bulletin and the one before, as the archive holds them.
  const months: BulletinMonth[] = bulletins.map((b) => ({
    bulletinMonth: b.bulletinMonth,
    finalAction: (b.finalAction ?? {}) as BulletinMonth["finalAction"],
    datesForFiling: (b.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
  }));
  // Each group's preview in "Every page, step by step", read from its own page's readers (the bulletin from these months).
  const readings = await loadTourReadings(months);
  const latest = months.at(-1) ?? null;
  const previous = months.length > 1 ? months.at(-2)! : null;
  const moves = latest ? bulletinMoves(latest, previous, BULLETIN_CATEGORIES, BULLETIN_COUNTRIES) : [];
  const eb2 = moves.find((r) => r.category === "EB2")?.cells.find((c) => c.country === "worldwide") ?? null;
  const bulletinLabel = latest ? monthYear(latest.bulletinMonth) ?? latest.bulletinMonth : null;

  // Each DOL step's wait in days, its pace and the month's change, folded under its state.
  const factsOf = (b: (SpanReading & { monthBefore: SpanReading | null }) | null) => {
    const r = b ? paceReading(b, b.monthBefore) : null;
    return r ? paceFacts(r, r.since ? (monthDay(r.since) ?? r.since) : null) : undefined;
  };
  const cutoffPace = new Map((bulletinBoard?.finalAction ?? []).map((c) => [`${c.category}|${c.country}`, c.pace]));

  const pwdRuler = pwd?.span ? rulerOf(pwd.span, pwd.day) : null;
  const permRuler = perm?.span ? rulerOf(perm.span, perm.day) : null;
  const eb2Cut = latest ? parseCutoff(latest.finalAction["EB2"]?.worldwide) : null;
  const i140Days = i140Now ? Math.round(i140Now.value * 30.44) : null;
  // Every step's length on one scale, so the bars compare across the track.
  const scaleDays = waitScaleDays([pwdRuler?.waitedDays ?? 0, permRuler?.waitedDays ?? 0, i140Days ?? 0]);
  const dayLabel = perm ? monthDay(perm.day) ?? perm.day : "the last day";
  // Which way each step moved, coloured by direction.
  const pwdShift =
    pwd?.span && pwd.weekBefore?.span ? positionShift(pwd.weekBefore.span.middle, pwd.span.middle, monthDay(pwd.weekBefore.day) ?? pwd.weekBefore.day) : null;
  const permShift =
    perm?.span && perm.weekBefore?.span ? positionShift(perm.weekBefore.span.middle, perm.span.middle, monthDay(perm.weekBefore.day) ?? perm.weekBefore.day) : null;
  const i140Prev = i140Points.length > 1 ? i140Points.at(-2)! : null;
  const i140Shift = i140Now && i140Prev ? medianShift(i140Prev.value, i140Now.value, i140Prev.tick) : null;
  // Each step's state as a status board says it: the backlog and retrogression marks.
  const pwdStatus = pwd ? backlogStatus(pwd.flow) : null;
  const permStatus = perm ? backlogStatus(perm.flow) : null;
  const i140Status = i140Now && i140Prev ? paceStatus(i140Prev.value, i140Now.value) : null;
  // Every line of the newest bulletin, for the station's category and country switch.
  const bulletinMonthName = latest ? (monthYear(latest.bulletinMonth)?.split(" ")[0] ?? "the newest bulletin") : "";
  const bulletinLines: BulletinLine[] = latest
    ? moves.flatMap((row) =>
        row.cells.map((cell) => {
          const cut = parseCutoff(latest.finalAction[row.category]?.[cell.country]);
          const filing = parseCutoff(latest.datesForFiling[row.category]?.[cell.country]);
          return {
            category: row.category,
            country: cell.country,
            finalAction: cell.latest,
            cutoffIso: cut?.kind === "date" ? cut.iso : null,
            datesForFiling: filing ? cutoffLabel(filing) : null,
            status: bulletinStatus(cell.kind),
            shift: bulletinShift(cell.kind, cell.movedDays, bulletinMonthName),
            paceFact: cutoffPaceFact(cutoffPace.get(`${row.category}|${cell.country}`) ?? null),
          };
        }),
      )
    : [];

  // USCIS's two lines in and out, from its quarterly received and completed counts (the owner's
  // call, Oct 27 2026): the I-140's in its card, the I-485's in its tab. USCIS
  // publishes them once a quarter, so the caption names the quarter rather than 30 days; the
  // step already says it's USCIS's.
  const uscisLine = (row: (typeof i140)[number] | undefined) => {
    if (!row || row.received === null || row.completed === null) return null;
    const end = row.quarterEnd;
    const start = shiftMonth(end.slice(0, 7), -2);
    const words = `${monthYear(start)?.split(" ")[0] ?? start} to ${monthYear(end.slice(0, 7)) ?? end}`;
    return { flow: { ...lineFlow(row.received, row.completed), from: `${start}-01`, to: end }, period: words };
  };
  const i140Line = uscisLine(i140.filter((r) => r.received !== null).at(-1));
  const i485Line = uscisLine(i485History.filter((r) => /\(Employment\)/.test(r.title) && r.received !== null).at(-1));

  // Each step to a green card, picked one at a time. How long each takes now comes from the same live figures as
  // the track above.
  const stages: StageCard[] = [
    {
      key: "pwd",
      name: "Wage request",
      who: "The employer, usually through its attorney",
      form: "ETA-9141, filed with DOL's National Prevailing Wage Center in FLAG",
      howLong: pwdRuler ? aboutMonths(pwdRuler.waitedDays) : "Not read yet",
      howLongNote: pwd && pwdRuler ? `Filed to decided, for DOL's middle decision on ${monthDay(pwd.day)}` : "Shows after our next read of DOL's decisions",
      what: "DOL sets the lowest wage the job may offer, for its occupation and where the work is.",
      watch: "The determination is valid for 90 days to a year, and recruitment has to begin before it expires.",
      href: "/pwd-cases",
      linkLabel: "Wage requests now",
    },
    {
      key: "recruitment",
      name: "Recruitment",
      who: "The employer",
      form: "Nothing is filed: a state job order, two Sunday ads and a notice at the worksite, plus three more steps for a professional job",
      howLong: "About 2 months at the least",
      howLongNote: "A 30-day job order, then 30 days before the PERM can be filed",
      what: "The employer tests the job market for qualified US workers who are available.",
      watch: "File no sooner than 30 days after the last step and within 180 days of the first, or the steps have to be run again.",
      href: "/tools/perm-deadline-calculator",
      linkLabel: "Work out the deadlines",
    },
    {
      key: "perm",
      name: "PERM",
      who: "The employer, through its attorney",
      form: "ETA-9089, filed with DOL in FLAG",
      howLong: permRuler ? aboutMonths(permRuler.waitedDays) : "Not read yet",
      howLongNote: perm && permRuler ? `Filed to decided, for DOL's middle decision on ${monthDay(perm.day)}` : "Shows after our next read of DOL's decisions",
      what: "A DOL analyst reviews the application and certifies or denies it, sometimes after asking for more: an audit or a request for information.",
      watch: "Cases wait in filing order. One put on hold, sent an RFI or under appeal leaves that order.",
      href: "/perm-queue",
      linkLabel: "Where the PERM line stands",
    },
    {
      key: "i140",
      name: "I-140",
      who: "The employer",
      form: "I-140, filed with USCIS with the certified ETA-9089",
      howLong: i140Now ? `${i140Now.value} months` : "Not read yet",
      howLongNote: i140Now ? `USCIS's median, ${i140Now.tick}. Premium processing is quicker, for a fee` : "Shows after our next read of USCIS's quarterly file",
      what: "USCIS checks that the worker meets the job's requirements and that the employer can pay the wage. The PERM's filing date becomes the priority date.",
      watch: "File within 180 days of the PERM's certification, or the certification expires.",
      href: "/uscis-processing-times",
      linkLabel: "USCIS processing times",
    },
    {
      key: "bulletin",
      name: "Visa bulletin",
      who: "Nobody files. The State Department posts a new bulletin each month",
      form: "None. Your priority date is set against your line's cutoff date",
      howLong: eb2Cut?.kind === "date" ? `Filed before ${shortDate(eb2Cut.iso)}` : eb2?.latest ?? "Not read yet",
      howLongNote: bulletinLabel ? `EB-2, rest of world, in the ${bulletinLabel} bulletin. Other lines differ` : "Shows after our next read of the visa bulletin",
      what: "Only so many green cards are given out a year, so you wait until your priority date is earlier than your line's cutoff.",
      watch: "A cutoff can move back (retrogression), so a date that's current one month may not be the next.",
      href: "/visa-bulletin",
      linkLabel: "The visa bulletin",
    },
    {
      key: "i485",
      name: "I-485",
      who: "The worker and their family, inside the US",
      form: "I-485, filed with USCIS once the priority date is current",
      howLong: i485 ? `${i485.medianMonths} months` : "Not read yet",
      howLongNote: i485 ? `USCIS's median for employment-based cases, Q${i485.quarter} ’${String(i485.fy).slice(2)}` : "Shows after our next read of USCIS's quarterly file",
      what: "USCIS decides the green card itself. A work permit and a travel document can come while it waits.",
      watch: "The visa bulletin decides the month you can file, from your category, country and priority date.",
      moving: i485Line ? <FlowPair flow={i485Line.flow} period={i485Line.period} labels={["Received", "Completed"]} say /> : undefined,
      href: "/i485-by-field-office",
      linkLabel: "The I-485 by office",
    },
    {
      key: "consular",
      name: "Consulate",
      who: "The worker and their family, abroad",
      form: "DS-260, through the National Visa Center, then an interview at a US consulate",
      howLong: nvcNewest ? `Reviewing ${shortDate(nvcNewest.reviewedThrough)}` : "Not read yet",
      howLongNote: nvcNewest
        ? `The documents the National Visa Center is reviewing, by the day they were sent, as of ${shortDate(nvcNewest.asOf)}`
        : "Shows after our next read of State's National Visa Center dates",
      moving: nvcNewest ? (
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
          {nvcTrend ? <TrendChip trend={nvcTrend} /> : null}{" "}
          <IntentLink href={`${NVC_TIMES_PATH}#yours`} className="link inline-flex min-h-11 items-center text-sm font-semibold">
            When NVC should reach yours
          </IntentLink>
        </p>
      ) : undefined,
      what: "The other way to the same green card: the case goes to the State Department and ends with an immigrant visa.",
      watch: pauseActive()
        ? `Immigrant visa interviews have been paused since ${CONSULAR_PAUSE.sinceLabel}.`
        : "The visa bulletin decides when the National Visa Center schedules the interview.",
      href: "/consular-posts",
      linkLabel: "Consulates",
    },
    {
      key: "card",
      name: "Green card",
      who: "USCIS mails it once it approves the I-485, or once you enter on an immigrant visa",
      form: "Nothing more after an I-485. After an immigrant visa, the USCIS Immigrant Fee",
      howLong: cardDays !== null ? `About ${formatDays(Math.round(cardDays))}` : "Not read yet",
      howLongNote: cardMail && cardDays !== null
        ? `From the I-485's approval to the card in the mail, the middle of ${formatInt(cardMail.n)} people who shared their dates in ${windowText(cardMail.windowDays)}`
        : "Shows after our next count of the timelines people share",
      what: "You're a permanent resident from the day USCIS approves the I-485, or the day you enter on the visa.",
      watch: "You can apply for citizenship up to 90 days before five years as a permanent resident.",
      href: "/tools/n400-early-filing",
      linkLabel: "When you can apply for citizenship",
    },
  ];

  // What "Pick a step" holds, said on its closed row.
  const stepsLine = `${permRuler ? `PERM takes ${aboutMonths(permRuler.waitedDays)} now. ` : ""}Who files each step, and where.`;

  return (
    <>
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-10 sm:px-6 sm:pt-14">
      <header>
        <PagePicture name="date" />{" "}
        <h1 className={PAGE_TITLE}>Where every step stands today</h1>{" "}
        {/* The page's answer in one line, ahead of the box: PERM is the step most people here are waiting on. */}
        {perm?.span ? (
          <p className="mt-4 max-w-3xl text-lg leading-relaxed text-foreground">
            {`Half the PERM cases DOL decided on ${monthDay(perm.day)} were filed by ${longDate(perm.span.middle) ?? perm.span.middle}.`}
          </p>
        ) : null}{" "}
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <p className="text-sm text-soft">
            From DOL, USCIS and the State Department{checks ? <>, PERM cases {checkedPhrase(checks)}</> : null}
          </p>{" "}
          <ShareButtons title="Where every green card step stands today" url="/today" />
        </div>
      </header>{" "}
      {/* The way in first, and one lookup a page (docs/DESIGN_SYSTEM.md, "First things first"): the one box takes a DOL
          case number, a USCIS receipt, an employer or a law firm, and a receipt opens its own USCIS status page. */}
      <section aria-labelledby="your-case" className="object mt-8 bg-sage p-5 sm:p-8">
        <h2 id="your-case" className={CARD_TITLE}>
          Where&apos;s your case? When could it be decided?
        </h2>{" "}
        <p className="mt-1 max-w-xl text-base leading-relaxed text-foreground">
          A DOL case number or a USCIS receipt number: its status, where it stands and an estimate. Free, no account.
        </p>{" "}
        <UniversalCaseBox
          className="mt-4 max-w-2xl"
          source="data-hub"
          searchHref="/tools/perm-timeline-calculator"
          searchLabel="Estimate your wait from your filing month"
          flatFinder
        />{" "}
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-base">
          <IntentLink href="/perm-queue#wait" className="link inline-flex min-h-11 items-center font-semibold">
            Get notified when DOL reaches your month
          </IntentLink>{" "}
          <IntentLink href="/uscis-receipt-blocks" className="link inline-flex min-h-11 items-center">
            Every receipt block
          </IntentLink>{" "}
          <IntentLink href="/uscis-processing-times" className="link inline-flex min-h-11 items-center">
            USCIS processing times
          </IntentLink>{" "}
          <PendingLink href="/case-search" className="link inline-flex min-h-11 items-center">
            Search every case
          </PendingLink>
        </p>
      </section>{" "}
      <div className="mt-10">
        <Track steps={["pwd", "perm", "i140", "bulletin"]}>
          <Station
            step="pwd"
            name="Wage request"
            lead={pwd ? `DOL's middle decision on ${monthDay(pwd.day)} was filed` : "DOL's wage requests"}
            big={pwd?.span ? shortDate(pwd.span.middle) ?? pwd.span.middle : "Not read yet"}
            picture={
              pwdRuler && pwd?.span ? (
                <WaitBar
                  days={pwdRuler.waitedDays}
                  scaleDays={scaleDays}
                  from={<><b className="font-semibold text-foreground">{monthDay(pwd.span.middle)}</b> filed</>}
                  to={<><b className="font-semibold text-foreground">{monthDay(pwd.day)}</b> decided</>}
                  words={aboutMonths(pwdRuler.waitedDays)}
                  label={`A wage request DOL decided on ${monthDay(pwd.day)} had waited ${aboutMonths(pwdRuler.waitedDays)}`}
                />
              ) : null
            }
            detail={pwd ? <FlowPair flow={pwd.flow} /> : null}
            shift={pwdShift}
            status={pwdStatus}
            facts={factsOf(pwd)}
            href="/pwd-cases"
            linkLabel="Wage requests"
          />{" "}
          <Station
            step="perm"
            name="PERM"
            lead={perm ? `DOL's middle decision on ${monthDay(perm.day)} was filed` : "DOL's PERM decisions"}
            big={perm?.span ? shortDate(perm.span.middle) ?? perm.span.middle : "Not read yet"}
            picture={
              permRuler && perm?.span ? (
                <WaitBar
                  days={permRuler.waitedDays}
                  scaleDays={scaleDays}
                  from={<><b className="font-semibold text-foreground">{monthDay(perm.span.middle)}</b> filed</>}
                  to={<><b className="font-semibold text-foreground">{monthDay(perm.day)}</b> decided</>}
                  words={aboutMonths(permRuler.waitedDays)}
                  label={`A PERM case DOL decided on ${monthDay(perm.day)} had waited ${aboutMonths(permRuler.waitedDays)}`}
                />
              ) : null
            }
            detail={perm ? <FlowPair flow={perm.flow} /> : null}
            shift={permShift}
            status={permStatus}
            facts={factsOf(perm)}
            href="/perm-queue"
            linkLabel="PERM backlog"
          />{" "}
          <Station
            step="i140"
            name="I-140"
            lead="USCIS's typical I-140 takes"
            big={i140Now ? `${i140Now.value} months` : "Not read yet"}
            picture={
              i140Days !== null && i140Now ? (
                <WaitBar
                  days={i140Days}
                  scaleDays={scaleDays}
                  from="filed"
                  to="decided"
                  words={`Median, ${i140Now.tick}`}
                  label={`USCIS's median I-140 time in ${i140Now.tick}: ${i140Now.value} months`}
                />
              ) : null
            }
            detail={i140Line ? <FlowPair flow={i140Line.flow} period={i140Line.period} labels={["Received", "Completed"]} say /> : null}
            shift={i140Shift}
            status={i140Status}
            href="/uscis-processing-times"
            linkLabel="USCIS processing times"
          />{" "}
          {latest && bulletinLabel && bulletinLines.length ? (
            <BulletinStation lines={bulletinLines} bulletinMonth={latest.bulletinMonth} monthLabel={bulletinLabel} />
          ) : (
            <Station step="bulletin" name="Visa bulletin" lead="The newest bulletin, after our next read of it" big="Not read yet" picture={null} href="/visa-bulletin" linkLabel="The visa bulletin" />
          )}
        </Track>
      </div>{" "}
      <section aria-labelledby="steps" className="mt-16">
        <SectionFold headingId="steps" headingClass="" title="Pick a step" line={stepsLine}>
        <p className="mt-2 text-base text-soft">Who files it, where, and how long it takes right now.</p>{" "}
        <div className="mt-6">
          <StagePicker stages={stages} />
        </div>{" "}
        <Link href="/tools/green-card-timeline" className={cn(buttonVariants({ size: "lg" }), "mt-6 h-auto min-h-11 max-w-full whitespace-normal py-2 text-left")}>
          Date every step for your case <ArrowRightIcon aria-hidden="true" className="size-4" weight="bold" />
        </Link>
        </SectionFold>
      </section>{" "}
      {/* The PERM line as a tape, every filing month in order with the month DOL is deciding flagged: the one drawing
          that carries how the queue works. */}
      {where.month ? (
        <section aria-labelledby="queue-tape" className="mt-16 border-2 border-border bg-tint p-5 sm:p-8">
          <SectionFold headingId="queue-tape" headingClass="" title="The queue, oldest first" line={`DOL is deciding ${monthYear(where.month) ?? where.month}.`}>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            Every PERM waits in filing-month order.{" "}
            <Link href="/tools/perm-timeline-calculator" className="link">
              Find your month
            </Link>
            .
          </p>{" "}
          <QueueTape frontierMonth={where.month} className="mt-6" />
          </SectionFold>
        </section>
      ) : null}{" "}
      <section aria-labelledby="day" className="mt-16">
        <h2 id="day" className={SECTION_TITLE}>
          PERM at DOL{perm ? <>, {dayLabel}</> : null}
        </h2>{" "}
        {perm ? (
          <div className="mt-6">
            <DecidedBar parts={decidedParts} dayLabel={dayLabel} />
          </div>
        ) : null}{" "}
        <PhonePart
          className="mt-6"
          title="Every status, and decisions over time"
          line={analystNow === null ? "Waiting and decided, by status." : `${formatInt(analystNow)} waiting for analyst review.`}
        >
        <h3 className="mt-10 font-heading text-lg font-bold">Still waiting</h3>{" "}
        <div className="mt-4">
          <StatusTiles rows={waitingRows} dayLabel={dayLabel} />
        </div>{" "}
        <h3 className="mt-10 font-heading text-lg font-bold">Decided, in our record</h3>{" "}
        <div className="mt-4">
          <StatusTiles rows={decidedRows} dayLabel={dayLabel} closed />
        </div>{" "}
        <h3 className="mt-12 font-heading text-lg font-bold">Decisions over time</h3>{" "}
        <div className="mt-4">
          <DecisionPeriods views={packViews(views)} />
        </div>
        </PhonePart>
      </section>{" "}
      <NewestDays days={newestDays} className="mt-16" />{" "}
      {moves.length && bulletinLabel ? (
        <PhonePart shutOn="both" className="mt-16" title={`The ${bulletinLabel} visa bulletin`} line={eb2 ? `EB-2, rest of world: ${eb2.latest}.` : "Every category and country, and how each moved."}>
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
        <section aria-labelledby="bulletin" className="mt-16">
          <h2 id="bulletin" className={SECTION_TITLE}>
            The {bulletinLabel} visa bulletin
          </h2>{" "}
          <div className="mt-6">
            <SearchParamsBoundary>
              <BulletinPair packed={packBulletins(months, BULLETIN_CATEGORIES, BULLETIN_COUNTRIES)}>
                <BulletinGrid rows={moves} monthLabel={bulletinLabel} />
              </BulletinPair>
            </SearchParamsBoundary>
          </div>
        </section>
          </div>
        </PhonePart>
      ) : null}{" "}
      <PhonePart
        className="mt-16 max-sm:mt-6"
        title={`All ${CALCULATOR_PAGES.length} calculators`}
        line="Decision times, queues, priority dates and deadlines."
      >
      <section
        aria-labelledby="all-calculators"
        className="flex flex-wrap items-center justify-between gap-4 border-2 border-black bg-primary p-6 text-black shadow-hard sm:p-8"
      >
        <div>
          <h2 id="all-calculators" className={SECTION_TITLE}>
            All {CALCULATOR_PAGES.length} calculators
          </h2>{" "}
          <p className="mt-1 max-w-xl text-base">
            <KeepWhole>
              {"Decision times, the wage, I-140 and I-485 queues, priority dates, the whole green card dated from " +
                "your own case, and every statutory deadline."}
            </KeepWhole>
          </p>
        </div>{" "}
        {/* Each calculator is listed once on this page, in its step's band below; this points there and to the index. */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <IntentLink href="#pages" className="inline-flex min-h-11 items-center font-semibold underline decoration-2 underline-offset-4">
            Each one in its step below
          </IntentLink>{" "}
          <Link href="/calculators" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Open the calculators
          </Link>
        </div>
      </section>
      </PhonePart>{" "}
    </div>{" "}
    {/* Every data page, group by group from the site map, each band beside a preview drawn from its page's own figures.
        A phone opens it from its handle; the link above lands on it and opens it. */}
    <div id="pages" className="mt-16 scroll-mt-24">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6">
        <h2 className={`border-t-2 border-border pt-10 ${SECTION_TITLE}`}>Every page, step by step</h2>
      </div>{" "}
      <PhoneFold phoneOnly anchored shutOn="both" className="max-sm:px-4 sm:[&>summary]:mx-auto sm:[&>summary]:max-w-[1200px] sm:[&>summary]:px-6" title={<span className="py-2 text-base font-semibold">All the pages</span>}>
        <div className="mt-8">
          <DataTour readings={readings} />
        </div>
      </PhoneFold>
    </div>{" "}
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 sm:px-6">
      <section aria-label="Alerts and tracking" className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0">
        <PhonePart className={CARD_FOLD} title="Get notified when DOL reaches your month" line="For your own case, by email.">
        <div className="flex-1 border-2 border-border bg-sage p-6 shadow-hard sm:p-8">
          <p className="text-sm font-bold">For your own case</p>{" "}
          <h2 className={`mt-2 ${CARD_TITLE}`}>Get notified when DOL reaches your month</h2>{" "}
          <p className="mt-3 text-base leading-relaxed text-foreground">
            Set it on the{" "}
            <Link href="/perm-queue#wait" className="link">
              processing times page
            </Link>
            , or on any case you check. Everything we send is listed on the{" "}
            <Link href="/email-preferences" className="link">
              email preferences page
            </Link>
            .
          </p>
          <NextTool href="/perm-case-alerts">Follow your case by email</NextTool>
        </div>
        </PhonePart>{" "}
        <PhonePart className={CARD_FOLD} title="Track every deadline in every case" line="For a caseload. Free.">
        <div className="dark flex-1 border-2 border-black bg-[#141414] p-6 text-foreground shadow-hard sm:p-8">
          <p className="text-sm text-muted-foreground">For a caseload</p>{" "}
          <h2 className={`mt-2 ${CARD_TITLE}`}>Track every deadline in every case</h2>{" "}
          <p className="mt-3 text-base leading-relaxed text-soft">
            The deadline calculator&apos;s date math, applied to every case you run, with alerts and calendar sync. Free.
          </p>{" "}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/signup" className={buttonVariants({ variant: "outline" })}>
              Start tracking
            </Link>{" "}
            <IntentLink href="/for-attorneys" className="link inline-flex min-h-11 items-center">
              What firms get
            </IntentLink>
          </div>
        </div>
        </PhonePart>
      </section>{" "}
      <p className="mt-6 text-base">
        <IntentLink href="/perm-by-the-numbers" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{"PERM by the numbers: the totals DOL's case records add up to"}</KeepWhole>
        </IntentLink>
      </p>{" "}
      <GuidesFor page="/today" />{" "}
      <DataProvenance
        datasets={["perm-case-status", "decisions-observed", "pwd-status", "processing-times", "visa-bulletin", "uscis-form-quarters"]}
      />
    </div>
    </>
  );
}
