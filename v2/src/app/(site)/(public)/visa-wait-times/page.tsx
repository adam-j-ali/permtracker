/**
 * Visa interview wait times by consulate: the State Department's own Global
 * Visa Wait Times table, read monthly from State's second host.
 *
 * The question it answers is the one H-1B and L workers ask before they travel,
 * "how long until I can get my visa stamped in Hyderabad", so the work-visa
 * column leads, drawn as bars by country, with how India's consulates moved
 * month by month and every consulate's every column below. Every figure is
 * State's, as printed; "NA" stays "No figure", never a zero.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { CalendarCheckIcon, HourglassMediumIcon, ProhibitIcon, TimerIcon } from "@phosphor-icons/react/ssr";

import { NextTool } from "@/components/tools/NextTool";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { SplitBar } from "@/components/data/FigureVisual";
import { PageSection } from "@/components/data/PageSection";
import { VisaWaitTable } from "@/components/consular/VisaWaitTable";
import { IndiaWaitMonths, type IndiaPost } from "@/components/consular/IndiaWaitMonths";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { longDate, monthYear } from "@convex/lib/months";
import { searchOn } from "@/lib/search/switch";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { FEATURED, WAIT_COLUMNS, cellKey, monthSlots, waitBarDays, waitWords, type WaitCell } from "@/lib/visaWaits";
import { isQuickWork, postWaitMoved, quickMoved } from "@/lib/visaWaitTrends";
import { keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

const TITLE = "Visa Interview and Appointment Wait Times";
const DESCRIPTION =
  "How long until the next visa interview at every U.S. embassy and consulate, for H-1B and other work visas, students and visitors, from State's own table.";
const STATE_PAGE = "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/global-visa-wait-times.html";
const IV_TOOL = "https://travel.state.gov/content/travel/en/us-visas/immigrate/nvc-timeframes.html";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/visa-wait-times" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/visa-wait-times" },
  },
  "visa-wait-times",
);

// State updates the table about once a month; the daily read picks a new one up the same day.
export const revalidate = 86400;

const WORK = "H,L,O,P,Q|next";

function workRow(c: WaitCell, longest: number, reading: string, names: readonly string[]): BarRow {
  const words = waitWords(c);
  const days = waitBarDays(c);
  // The search's choice for this visa and wait: its key in lowercase, hyphenated (recordSets.ts).
  const column = cellKey(c).replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();
  return {
    key: c.post,
    href: searchOn() && onlyName(c.post, names) ? searchRows("visa-waits", { reading, post: c.post, column }) : undefined,
    label: c.post,
    value: days,
    text: words,
    nullText: words,
    tone: days !== null && days >= longest * 0.6 ? "yellow" : "blue",
    tip: `${c.post}\nNext work-visa interview: ${words}\nState printed "${c.waitText}"`,
  };
}

export default async function VisaWaitTimesPage() {
  const data = await getVisaWaits();
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>Visa interview wait times by consulate</h1>{" "}
        <p className="mt-4 max-w-2xl text-base text-soft">
          State&apos;s table isn&apos;t loaded yet. It&apos;s on{" "}
          <a href={STATE_PAGE} target="_blank" rel="noopener noreferrer" className="link">
            State&apos;s own page
          </a>
          .
        </p>
      </div>
    );
  }
  const reading = data.readings[data.readings.length - 1]!;
  const byPost = new Map<string, Map<string, WaitCell>>();
  for (const c of data.newest) {
    const m = byPost.get(c.post) ?? new Map<string, WaitCell>();
    m.set(cellKey(c), c);
    byPost.set(c.post, m);
  }
  const work = data.newest.filter((c) => cellKey(c) === WORK);
  const longest = Math.max(1, ...work.map((c) => waitBarDays(c) ?? 0));
  const groups = FEATURED.map((g) => ({
    country: g.country,
    cells: g.posts.flatMap((p) => {
      const c = byPost.get(p)?.get(WORK);
      return c ? [c] : [];
    }),
  })).filter((g) => g.cells.length > 0);
  const india = groups.find((g) => g.country === "India")?.cells ?? [];
  const indiaShown = india.filter((c) => waitBarDays(c) !== null);
  const indiaLong = [...indiaShown].sort((a, b) => (waitBarDays(b) ?? 0) - (waitBarDays(a) ?? 0))[0] ?? null;
  const indiaShort = [...indiaShown].sort((a, b) => (waitBarDays(a) ?? 0) - (waitBarDays(b) ?? 0))[0] ?? null;
  const quick = work.filter(isQuickWork).length;
  const noFigure = work.filter((c) => waitBarDays(c) === null).length;
  const slots = monthSlots(data.readings);
  const indiaMonths: IndiaPost[] = india.map((c) => ({
    post: c.post,
    now: waitWords(c),
    months: slots.map((s) => {
      const cell = s.reading ? data.history.find((h) => h.reading === s.reading && h.post === c.post) : undefined;
      const days = cell ? waitBarDays(cell) : null;
      if (!cell || days === null) {
        return { month: s.month, days: null, words: s.reading ? "State printed no figure" : "No copy of State's table from this month is held" };
      }
      const href = searchOn() && onlyName(c.post, [...byPost.keys()]) ? searchRows("visa-waits", { reading: cell.reading, post: c.post }) : undefined;
      return { month: s.month, days, words: waitWords(cell), href };
    }),
  }));
  const posts = [...byPost.keys()].sort((a, b) => a.localeCompare(b));
  const readingDate = longDate(reading) ?? reading;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <header className="max-w-3xl">
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>Visa interview wait times by consulate</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed">
          How long until the next visa interview at every U.S. embassy and consulate, from the State Department&apos;s
          own table, as it updated it on {readingDate}.
        </p>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          These waits are for visitor, student and work visas. State&apos;s table has no immigrant visa column. For a
          green card through a consulate,{" "}
          <Link href="/consular-posts" className="link">
            see where each consulate stands
          </Link>
          .
        </p>{" "}
        <NextTool href="/consular-posts">Find my consulate</NextTool>
      </header>{" "}
      <p className="mt-8 text-sm font-semibold text-soft">Work visas (H, L, O, P and Q): the next interview</p>{" "}
      <FigureRow className="mt-2">
        {indiaLong ? (
          <Figure kind="official"
            tone="ink"
            label="Longest wait in India"
            icon={<HourglassMediumIcon weight="bold" />}
            trend={postWaitMoved(data.history, indiaLong.post, indiaLong, reading)}
            value={waitWords(indiaLong)}
            note={indiaLong.post}
          />
        ) : null}{" "}
        {indiaShort ? (
          <Figure kind="official"
            label="Shortest in India"
            icon={<TimerIcon weight="bold" className="text-primary-text" />}
            trend={postWaitMoved(data.history, indiaShort.post, indiaShort, reading)}
            value={waitWords(indiaShort)}
            note={indiaShort.post}
          />
        ) : null}{" "}
        <Figure kind="official"
          label="An interview within 15 days"
          icon={<CalendarCheckIcon weight="bold" className="text-primary-text" />}
          trend={quickMoved(data.history, quick, reading)}
          value={`${quick} of ${work.length}`}
          visual={
            work.length ? (
              <SplitBar
                parts={[
                  { value: quick, tone: "good" },
                  { value: work.length - quick, tone: "none" },
                ]}
                label={`${quick} of ${work.length} consulates have an interview within 15 days`}
              />
            ) : undefined
          }
          note={`consulates, as of ${readingDate}`}
        />{" "}
        <Figure kind="official"
          label="No figure printed"
          icon={<ProhibitIcon weight="bold" className="text-primary-text" />}
          value={String(noFigure)}
          note="State printed NA"
        />
      </FigureRow>{" "}
      <PageSection
        id="work"
        title="The next work-visa interview, country by country" foldOnPhone
        lede="H-1B, L, O, P and Q visas share one column in State's table. A longer bar is a longer wait, and the longest are drawn in yellow."
      >
        <ul className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {groups.map((g) => (
            <Fragment key={g.country}>
              <li className="object min-w-0 p-4 sm:p-5">
                <p className="font-heading text-lg font-bold">{g.country}{" "}</p>{" "}
                <BarRows
                  label={`${g.country}: the next work-visa interview at each consulate`}
                  rows={g.cells.map((c) => workRow(c, longest, reading, posts))}
                  max={longest}
                  className="mt-3"
                />{" "}
              </li>
            </Fragment>
          ))}
        </ul>{" "}
        <p className="mt-3 text-sm text-soft">
          State counts a month as 30 days and half a month as 15, weekends and holidays included. &ldquo;Under 15 days&rdquo; is
          State&apos;s &ldquo;&lt; 0.5 Month&rdquo;.
        </p>
      </PageSection>{" "}
      {india.length > 0 && slots.length > 1 ? (
        <PageSection
          id="india"
          title="How India's consulates moved" foldOnPhone foldOnWide
          foldLine={indiaLong ? `${indiaLong.post} has India's longest wait: ${waitWords(indiaLong)}.` : "Each consulate's wait, month by month."}
          lede={`The next work-visa interview at each, month by month from ${monthYear(slots[0]!.month) ?? slots[0]!.month}.`}
        >
          <SearchParamsBoundary>
            <IndiaWaitMonths posts={indiaMonths} />
          </SearchParamsBoundary>{" "}
          {slots.some((s) => !s.reading) ? (
            <p className="mt-3 text-sm text-soft">
              A dashed frame is a month with no figure: State printed NA for that consulate, or no copy of its table
              survives (State shows only the current one, and the Internet Archive holds none from{" "}
              {slots.filter((s) => !s.reading).map((s) => monthYear(s.month) ?? s.month).join(", ")}).
            </p>
          ) : null}
        </PageSection>
      ) : null}{" "}
      <PageSection id="every" foldOnPhone title={`Every consulate, every visa (${posts.length})`} lede={`State's table as it stood on ${readingDate}.`}>
        <VisaWaitTable
          posts={posts.map((p) => ({ post: p, cells: Object.fromEntries(byPost.get(p) ?? []) }))}
        />{" "}
        <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 text-sm text-soft sm:grid-cols-2">
          {WAIT_COLUMNS.map((col) => (
            <Fragment key={col.key}>
              <div>
                <dt className="inline font-semibold text-foreground">{keepWhole(col.short)}:</dt> <dd className="inline">{keepWhole(col.label)}</dd>
              </div>{" "}
            </Fragment>
          ))}
        </dl>
      </PageSection>{" "}
      <FinePrint summary="What State's table is, and isn't" className="mt-10">
        <ul className="max-w-2xl list-disc space-y-2 pl-5 text-base leading-relaxed">
          <li>
            It&apos;s the wait for a <strong>nonimmigrant</strong> visa interview. The immigrant visa (green card) interview
            is scheduled by the National Visa Center:{" "}
            <a href={IV_TOOL} target="_blank" rel="noopener noreferrer" className="link">
              its own timeframes
            </a>
            .
          </li>{" "}
          <li>Visitors&apos; average wait runs from paying the fee to the interview, over the month before, and State prints it only where the next appointment is more than three months out.</li>{" "}
          <li>Applicants who qualify for an interview waiver aren&apos;t in it.</li>{" "}
          <li>State doesn&apos;t say what &ldquo;NA&rdquo; means. It&apos;s shown here as &ldquo;No figure&rdquo;.</li>{" "}
          <li>
            State updates it about once a month.{" "}
            <a href={STATE_PAGE} target="_blank" rel="noopener noreferrer" className="link">
              State&apos;s own page
            </a>{" "}
            is the authority on any one consulate.
          </li>
        </ul>
      </FinePrint>{" "}
      <GuidesFor page="/visa-wait-times" />{" "}
      <DataProvenance datasets={["visa-wait-times"]} />
    </div>
  );
}
