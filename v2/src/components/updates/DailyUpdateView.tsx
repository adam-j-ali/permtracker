import type { FigureSpec } from "@/lib/shareSpecs";
import { LiveTag } from "@/components/data/LiveTag";
import { LinePicture } from "@/components/tools/LinePicture";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, EnvelopeSimpleIcon, HandPalmIcon, XCircleIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { SplitBar } from "@/components/data/FigureVisual";
import { PageSection } from "@/components/data/PageSection";
import { FiledOnDay } from "@/components/queue/FiledOnDay";
import { CaseLookupForm } from "@/components/tools/CaseLookupForm";
import ShareButtons from "@/components/content/ShareButtons";
import { ShareLine } from "@/components/updates/ShareLine";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import type { ActivityDay } from "@/lib/activityStats";
import {
  UPDATES_PATH,
  daySpan,
  monthsToDraw,
  shareLabel,
  shareLine,
  trendAgainst,
  wageLine,
  weekdayAndDay,
  type DailyUpdate,
  type WageDeterminations,
} from "@/lib/dailyUpdate";
import type { DayCase } from "@/lib/filingDay";
import { formatInt } from "@/lib/format";
import { dolClosedName, dolClosedWords } from "@/lib/perm";
import { splitShareLine } from "@/lib/shareWords";
import { daytimeChecksRunning, nextCheckAfter } from "@/lib/sweepSchedule";
import { checkedLabel, easternDay } from "@/lib/time";
import { soFarLabel, type TodaySoFar } from "@/lib/todaySoFar";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { longDate, shortDate, weekdayName } from "@convex/lib/months";
import { PendingLink } from "@/components/ui/pending-link";
import { PagePicture } from "@/components/ui/page-picture";

const UPDATE_LAG_MS = 30 * 60_000;

/**
 * One DOL day on one screen: how many PERM cases it certified, denied and saw withdrawn, which filing days the
 * certified ones came from, a line to paste into a chat, and the cases themselves.
 *
 * WHO IT'S FOR. Someone waiting on a PERM decision who asks, every evening, "what did DOL do today, and has it
 * reached my filing date?" The figures answer the first half and the filing-day picture the second, before any
 * list. People pass these counts around in group chats, so the day is also one sentence with the address typed
 * out.
 *
 * A DAY DOL IS STILL WORKING SAYS SO. Its counts can rise until 7 AM the next morning (src/lib/dolDay.ts), so the
 * page says "so far", says when it was updated and when the next update is due, and compares nothing with a usual day: a part of a
 * day against a whole one always reads as a drop.
 *
 * THE COUNTS ARE THE DAILY SERIES' COUNTS, by the same buckets (src/lib/dailyUpdate.ts), so this page and the
 * homepage can't give one day two numbers.
 */

export interface DailyUpdateViewProps {
  /** The DOL day shown, "YYYY-MM-DD". */
  day: string;
  perm: DailyUpdate;
  wage: DailyUpdate;
  /** The wage determinations issued that day and in its week so far; null when they couldn't be read. */
  wageCount?: WageDeterminations | null;
  /** The next morning's wage read has landed, so the day's wage count can't rise. */
  wageWhole?: boolean;
  /** Every PERM move that day, for the list. */
  cases: DayCase[];
  /** False while DOL's day is still open: the counts can rise. */
  final: boolean;
  /** When our last check of DOL's record finished, epoch ms, or null when that couldn't be read. */
  checkedAt: number | null;
  /** The render's clock, epoch ms. */
  now: number;
  /** What this weekday usually brings, or null with nothing to compare. */
  usual: { certified: number | null; denied: number | null; withdrawn: number | null; asked: number | null };
  /** Earlier days with a decision, newest first. */
  earlier: readonly ActivityDay[];
  /** The day after, when our record holds one. */
  nextDay: string | null;
  /** A day newer than this one that DOL was closed on, named above the figures (the index leads with a working day). */
  closedAfter?: { date: string; name: string }[];
  /** The day's list was cut at the feed's cap. */
  capped: boolean;
  /**
   * Today's reading (src/lib/db/todaySoFar.ts). On the day it reads, the figures are its counts and carry its time,
   * so this page, the PERM board, the homepage and the month pages print one number for the day.
   */
  soFar?: TodaySoFar | null;
  /**
   * "page" for a day's own page (/perm-updates/<day>), with its heading and search box; "section" for the PERM board's
   * today section (/perm-queue#today), under the board's own heading and box, its case list one tap away on the
   * day's page so the board stays light.
   */
  variant?: "page" | "section";
}

const dayHref = (iso: string) => `${UPDATES_PATH}/${iso}`;
/** "Dec 2025": short, so a month's name stays on one line beside its bar on a phone. */
const monthLabel = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" });

/** Certifications by the month they were filed in: one bar a month, the count beside it, the small months as one row. */
function FiledMonths({ months, total }: { months: DailyUpdate["certifiedByMonth"]; total: number }) {
  const { rows, rest } = monthsToDraw(months, total);
  const max = Math.max(1, ...rows.map((m) => m.n));
  const bar = (n: number) => (
    // The bar takes the room the count leaves, so the count always fits beside it (a 70% bar ran past a 320px screen).
    <span className="flex items-center gap-2">
      <span className="min-w-0 flex-1">
        <span aria-hidden="true" className="block h-5 border-2 border-foreground bg-chart-green" style={{ width: `${Math.max(2, (n / max) * 100)}%` }} />
      </span>{" "}
      <span className="shrink-0 whitespace-nowrap font-mono text-sm tabular-nums">
        {formatInt(n)}
        <span className="text-soft">{` (${shareLabel(n, total)})`}</span>
      </span>
    </span>
  );
  return (
    <table className="mt-5 w-full max-w-2xl border-collapse text-left text-base">
      <caption className="sr-only">Certified cases by the month they were filed, with each month&apos;s share of the day</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Filed in{" "}</th>
          <th scope="col">Certified{" "}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={m.month} className="align-middle">
            <th scope="row" className="w-24 whitespace-nowrap py-1.5 pr-3 text-sm font-normal text-soft">
              {`${monthLabel(m.month)} `}
            </th>
            <td className="py-1.5">{bar(m.n)}</td>
          </tr>
        ))}
        {rest ? (
          <tr className="align-middle">
            <th scope="row" className="w-24 py-1.5 pr-3 text-sm font-normal text-soft">
              {`${rest.months} other months `}
            </th>
            <td className="py-1.5">{bar(rest.n)}</td>
          </tr>
        ) : null}
      </tbody>
    </table>
  );
}

/** The day's line as a picture: the certified count large, the rest under it. */
function daySpec(u: DailyUpdate, final: boolean): FigureSpec {
  const also = [u.denied ? `${formatInt(u.denied)} denied` : null, u.withdrawn ? `${formatInt(u.withdrawn)} withdrawn` : null].filter((x) => x !== null);
  const none = u.certified + u.denied + u.withdrawn === 0;
  return {
    kind: "figure",
    kicker: "PERM decisions at DOL",
    title: weekdayAndDay(u.date),
    value: formatInt(u.certified),
    unit: none && final ? "PERM decisions" : final ? "certified" : "certified so far",
    under: also,
  };
}

export function DailyUpdateView({
  day,
  perm,
  wage,
  wageCount = null,
  wageWhole = false,
  cases,
  final,
  checkedAt,
  now,
  usual,
  earlier,
  nextDay,
  closedAfter = [],
  capped,
  soFar = null,
  variant = "page",
}: DailyUpdateViewProps) {
  const section = variant === "section";
  // The day in progress prints the one reading's counts and time; a whole day prints its own list's.
  const reading = !final && soFar?.today && soFar.today.day === day ? soFar.today.counts : null;
  const counts = reading ?? { certified: perm.certified, denied: perm.denied, withdrawn: perm.withdrawn };
  const decided = counts.certified + counts.denied + counts.withdrawn;
  const weekday = weekdayName(day) ?? "";
  const dayLabel = longDate(day) ?? day;
  const closed = dolClosedName(day);
  // A usual weekday says nothing about a day DOL was closed.
  const compare = final && !closed;
  // The list follows each run by about half an hour, so an update still on its way counts as the next one.
  const run = final ? null : nextCheckAfter(now - UPDATE_LAG_MS);
  const nextUpdate = run === null ? null : checkedLabel(run + UPDATE_LAG_MS);
  // Today, in the daytime reads' hours: the counts rise every quarter hour, so the next full read isn't the news.
  const daytime = !final && day === easternDay(now) && daytimeChecksRunning(now);
  const f = perm.certifiedFiled;
  const core = perm.certifiedCore;
  const busiest = perm.busiestFilingDay;
  const previous = earlier[0]?.date ?? null;
  const today = easternDay(now);

  const Wrap = section ? "section" : "div";
  return (
    <Wrap
      {...(section
        ? { id: "today", "aria-labelledby": "today-h", className: "mt-6 scroll-mt-24 sm:mt-8" }
        : { className: "mx-auto max-w-[1200px] px-4 pt-6 pb-12 sm:px-6 sm:pb-16" })}
    >
      {section ? (
        <header>
          <h2 id="today-h" className={SECTION_TITLE}>
            Today&apos;s decisions
          </h2>{" "}
          <p className="mt-2 text-base text-soft">
            {`${weekday}, ${dayLabel}`}
            {closed ? `. ${closed}: DOL ${final ? "was" : "is"} closed` : final ? ", DOL's last working day" : ". DOL is still working this day"}
          </p>
        </header>
      ) : (
        <>
          <header>
            <p className="mb-2 text-base text-soft">
              {weekday}
              {closed ? `. ${closed}: DOL ${final ? "was" : "is"} closed` : final ? "" : ". DOL is still working this day"}
            </p>{" "}
            <PagePicture name="news" />{" "}
            {/* The month stays on its day's line. */}
            <h1 className={PAGE_TITLE}>PERM decisions, {dayLabel.replace(" ", "\u00a0")}</h1>
          </header>{" "}
          {/* The search comes first: most people land here asking about one case. */}
          <CaseLookupForm className="mt-5 max-w-2xl" compact label="Case number or employer" names help={null} source="perm-updates" flatFinder />
        </>
      )}{" "}
      {closedAfter.length > 0 ? (
        // data-card-hide: left off the social card, which is framed just under it and must say nothing dated.
        <p data-card-hide className="mt-5 max-w-2xl text-base leading-relaxed text-soft">
          {closedAfter.map((c) => {
            const now_ = c.date === today;
            return (
              <span key={c.date}>
                {now_ ? "Today" : `${weekdayName(c.date)}, ${shortDate(c.date)}`} {now_ ? "is" : "was"} {c.name}: DOL {now_ ? "is" : "was"} closed.{" "}
                <PendingLink href={dayHref(c.date)} className="link">
                  What we still saw {now_ ? "today" : "that day"}
                </PendingLink>
                .{" "}
              </span>
            );
          })}
        </p>
      ) : null}{" "}
      {/* The day in one figure and one bar, before the four it's made of. */}
      {decided > 0 ? (
        <div className="mt-6 max-w-3xl">
          <p className="text-base font-semibold">
            <span className="font-heading text-4xl font-bold tabular-nums sm:text-5xl">{formatInt(decided)}</span>{" "}
            {`PERM ${decided === 1 ? "case" : "cases"} decided${final ? "" : " so far"}`}
          </p>{" "}
          <SplitBar
            className="mt-3 h-6 max-w-none"
            label={`${formatInt(counts.certified)} certified, ${formatInt(counts.denied)} denied, ${formatInt(counts.withdrawn)} withdrawn`}
            parts={[
              { value: counts.certified, tone: "good" },
              { value: counts.denied, tone: "bad" },
              { value: counts.withdrawn, tone: "withdrawn" },
            ]}
          />{" "}
          <p className="mt-1 text-sm text-soft">Certified, denied, then withdrawn, left to right.</p>
        </div>
      ) : null}{" "}
      {/* #counts is where the page's social card is framed from (scripts/page-cards.json): the figures, masked. */}
      <FigureRow id="counts" className="mt-6 scroll-mt-24">
        <Figure kind="measured"
          label="Certified"
          tone="ink"
          icon={<CheckCircleIcon weight="bold" />}
          value={formatInt(counts.certified)}
          trend={compare ? (trendAgainst(perm.certified, usual.certified, weekday, "good") ?? undefined) : undefined}
          note={final ? undefined : reading && soFar ? soFarLabel(soFar, now) : "so far"}
        />{" "}
        <Figure kind="measured"
          label="Denied"
          icon={<XCircleIcon weight="bold" />}
          value={formatInt(counts.denied)}
          trend={compare ? (trendAgainst(perm.denied, usual.denied, weekday, "bad") ?? undefined) : undefined}
          note={final ? undefined : "so far"}
        />{" "}
        <Figure kind="measured"
          label="Withdrawn"
          icon={<HandPalmIcon weight="bold" />}
          value={formatInt(counts.withdrawn)}
          trend={compare ? (trendAgainst(perm.withdrawn, usual.withdrawn, weekday, "info") ?? undefined) : undefined}
          note={final ? "by the employer" : "so far, by the employer"}
        />{" "}
        <Figure kind="measured"
          label="Letters sent"
          icon={<EnvelopeSimpleIcon weight="bold" />}
          value={formatInt(perm.asked)}
          trend={compare ? (trendAgainst(perm.asked, usual.asked, weekday, "bad") ?? undefined) : undefined}
          note="an RFI, an audit or a notice to the employer"
        />
      </FigureRow>{" "}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-soft">
        {final ? (
          <>This day is complete: it ran from 7 AM Eastern to 7 AM the next morning, when DOL&apos;s evening work lands.</>
        ) : (
          <>
            <LiveTag at={checkedAt} className="mr-2" />
            {daytime ? (
              <>
                These counts can still rise until DOL&apos;s working day ends.
                {checkedAt ? ` Updated ${checkedLabel(checkedAt)}.` : ""}
              </>
            ) : (
              <>
                These counts can still rise.{checkedAt ? ` Updated ${checkedLabel(checkedAt)}.` : ""}
                {nextUpdate ? ` Next update about ${nextUpdate}.` : ""}
              </>
            )}
          </>
        )}
      </p>{" "}
      {/* The wage requests DOL decided the same day and week: the step before PERM, read by its own sweep. */}
      {wageCount ? <p className="mt-2 max-w-3xl text-base leading-relaxed">{wageLine(wageCount, wageWhole)}</p> : null}{" "}
      {perm.certified > 0 ? (
        <PageSection
          id="filed"
          title="Which filing dates DOL certified"
          lede={
            core ? (
              <>
                8 in 10 of the day&apos;s certifications were filed between <b className="font-semibold text-foreground">{daySpan(core.from, core.to)}</b>
                {busiest ? (
                  <>
                    . The busiest filing day was {longDate(busiest.day)}, with {formatInt(busiest.n)}
                  </>
                ) : null}
                .
              </>
            ) : f && f.oldest !== f.newest ? (
              <>
                They were filed between <b className="font-semibold text-foreground">{daySpan(f.oldest, f.newest)}</b>.
              </>
            ) : f ? (
              <>
                {perm.certified === 1 ? "It was" : "They were"} filed <b className="font-semibold text-foreground">{longDate(f.oldest)}</b>.
              </>
            ) : (
              <>DOL&apos;s record names no filing day for them.</>
            )
          }
        >
          {perm.certifiedByMonth.length > 0 && f ? <FiledMonths months={perm.certifiedByMonth} total={f.n} /> : null}{" "}
          {f && core && (f.oldest !== core.from || f.newest !== core.to) ? (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-soft">
              The whole span runs from {longDate(f.oldest)} to {longDate(f.newest)}: a few older cases come back from an RFI or an appeal, and a few newer ones are decided out of order.
            </p>
          ) : null}
        </PageSection>
      ) : null}{" "}
      <PageSection id="share" title="The day in one line" lede="For a group chat, with the page's address typed out.">
        <ShareLine
          className="mt-4"
          line={shareLine(perm, { final })}
          day={day}
          apps={false}
          picture={<LinePicture spec={daySpec(perm, final)} line={shareLine(perm, { final })} file={`perm-day-${day}`} event="daily_line_shared" day={day} />}
        />{" "}
        <div className="mt-3">
          <ShareButtons title={splitShareLine(shareLine(perm, { final })).words} url={`/perm-updates/${day}`} />
        </div>
      </PageSection>{" "}
      <PageSection
        id="cases"
        title="The cases"
        lede={
          perm.total > 0 && !section ? "Every PERM case DOL moved that day. Pick a status to narrow the list." : undefined
        }
      >
        {section && perm.total > 0 ? (
          // The board links the day's own page for the list: every case, its filters and its pages.
          <p className="mt-4 text-base">
            <PendingLink href={dayHref(day)} className="link inline-flex min-h-11 items-center font-semibold">
              {`Every PERM case DOL moved on ${shortDate(day) ?? day} (${formatInt(perm.total)})`}
            </PendingLink>
          </p>
        ) : perm.total === 0 ? (
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
            We saw DOL move no PERM case on {dayLabel}.{closed ? ` It ${final ? "was" : "is"} ${dolClosedWords(day)}.` : ""} That&apos;s a real
            answer: nothing is missing.
          </p>
        ) : (
          <div className="mt-5">
            {/* The list reads its filters from the address, so it needs a boundary whose fallback is the list itself. */}
            <SearchParamsBoundary>
              <FiledOnDay perm={cases} pwd={[]} dayLabel={dayLabel} moved tabs={false} />
            </SearchParamsBoundary>
            {capped ? (
              <p className="mt-4 text-sm text-soft">This day holds more moves than the list shows. The counts above are of the whole day.</p>
            ) : null}
          </div>
        )}
      </PageSection>{" "}
      {wage.total > 0 ? (
        <PageSection id="wage" title="Prevailing wage requests">
          <p className="mt-3 max-w-2xl text-base leading-relaxed">
            DOL issued <b className="font-semibold">{formatInt(wage.certified)}</b> {wage.certified === 1 ? "wage determination" : "wage determinations"}
            {wage.certifiedCore ? <>, 8 in 10 of them on requests filed between {daySpan(wage.certifiedCore.from, wage.certifiedCore.to)}</> : null}
            {wage.asked > 0 ? <>, and asked for more on {formatInt(wage.asked)}</> : null}.{" "}
            <IntentLink href={`/perm-decision-activity?day=${day}&program=pwd#day`} className="link">
              Every wage request DOL moved that day
            </IntentLink>
          </p>
        </PageSection>
      ) : null}{" "}
      <nav aria-label="Other days" className="mt-12 border-t-2 border-border pt-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {previous ? (
            <PendingLink href={dayHref(previous)} className="link inline-flex min-h-11 items-center gap-1.5">
              <ArrowLeftIcon aria-hidden="true" className="size-4" weight="bold" /> {longDate(previous)}
            </PendingLink>
          ) : null}{" "}
          {nextDay ? (
            <PendingLink href={dayHref(nextDay)} className="link inline-flex min-h-11 items-center gap-1.5">
              {longDate(nextDay)} <ArrowRightIcon aria-hidden="true" className="size-4" weight="bold" />
            </PendingLink>
          ) : null}{" "}
          <IntentLink href="/perm-queue#decisions" className="link inline-flex min-h-11 items-center sm:ml-auto">
            Every day, and DOL&apos;s pace over time
          </IntentLink>{" "}
          {/* The other daily page: the wage request, PERM, the petition and the bulletin, side by side. */}
          <IntentLink href="/today" className="link inline-flex min-h-11 items-center">
            Where every step stands today
          </IntentLink>
        </div>{" "}
        {earlier.length > 0 ? (
          <ul className="mt-4 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3 lg:grid-cols-5 [&>*]:min-w-0">
            {earlier.map((d) => (
              <li key={d.date}>
                <IntentLink href={dayHref(d.date)} className="day-tile">
                  <span className="block text-sm text-soft">
                    {weekdayName(d.date)?.slice(0, 3)}, {shortDate(d.date)}
                  </span>{" "}
                  <span className="block font-heading text-lg font-bold tabular-nums">
                    {formatInt(d.certified)} <span className="text-sm font-normal text-soft">certified</span>
                  </span>
                </IntentLink>{" "}
              </li>
            ))}
          </ul>
        ) : null}
      </nav>
    </Wrap>
  );
}
