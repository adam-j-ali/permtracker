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

import { NextTool } from "@/components/tools/NextTool";
import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageSection } from "@/components/data/PageSection";
import { TrendChip } from "@/components/data/FigureRow";
import { PhonePart } from "@/components/ui/phone-part";
import { WaitExplorer, type WaitExplorerKind, type WaitPost } from "@/components/consular/WaitExplorer";
import { VisaWaitTable } from "@/components/consular/VisaWaitTable";
import { STATE_WAIT_PAGE, WaitTableNotes } from "@/components/consular/WaitTableNotes";
import { VisaWaitFollow, type WaitCountry } from "@/components/consular/VisaWaitFollow";
import { waitRow } from "@/components/consular/waitRow";
import { CountryWaitList, type CountryWaitRow } from "@/components/consular/CountryWaitList";
import { ConsulateWaitMonths } from "@/components/consular/ConsulateWaitMonths";
import { countryWaitHref, postMonths, shortestByKind, waitCountries } from "@/lib/visaWaitCountries";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { longDate, monthYear } from "@convex/lib/months";
import { postSlug } from "@convex/lib/consularReport";
import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";
import { searchOn } from "@/lib/search/switch";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { FEATURED, WAIT_COLUMNS, cellKey, countryWaits, longestWait, nextInterviewsAt, monthSlots, waitBarDays, waitPostCountry, waitWords, workWaits, type WaitCell } from "@/lib/visaWaits";
import { isQuickWork, quickMoved } from "@/lib/visaWaitTrends";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/** The countries the page answers in cards of their own, the ones asked about most here. */
const CARD_COUNTRIES = ["India", "Mexico", "Canada"] as const;

const TITLE = "Visa Interview and Appointment Wait Times";
const DESCRIPTION =
  "How long until the next visa interview at every U.S. embassy and consulate, for H-1B and other work visas, students and visitors, from State's own table.";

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

/** State's consulates under their countries, both by name, for the follow form's pickers. */
function byCountry(posts: readonly string[]): WaitCountry[] {
  const map = new Map<string, Array<{ slug: string; name: string }>>();
  for (const p of posts) {
    const country = waitPostCountry(p) ?? "Other";
    map.set(country, [...(map.get(country) ?? []), { slug: postSlug(p), name: p }]);
  }
  return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([country, list]) => ({ country, posts: list }));
}

export default async function VisaWaitTimesPage() {
  const [data, followOpen] = await Promise.all([
    getVisaWaits(),
    // Whether a consulate's wait can be followed by email (VISA_WAIT_FOLLOW_OPEN): closed when it can't be read.
    queryStatic(api.postedAlerts.visaWaitOpen, {}, revalidate).catch(softFail("visa-wait-times.followOpen", false)),
  ]);
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>Visa interview wait times by consulate</h1>{" "}
        <p className="mt-4 max-w-2xl text-base text-soft">
          State&apos;s table isn&apos;t loaded yet. It&apos;s on{" "}
          <a href={STATE_WAIT_PAGE} target="_blank" rel="noopener noreferrer" className="link">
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
  const work = workWaits(data.newest);
  const longest = longestWait(work);
  const groups = FEATURED.map((g) => ({ country: g.country, cells: countryWaits(work, g.country) })).filter((g) => g.cells.length > 0);
  const india = groups.find((g) => g.country === "India")?.cells ?? [];
  const indiaShown = india.filter((c) => waitBarDays(c) !== null);
  const indiaLong = [...indiaShown].sort((a, b) => (waitBarDays(b) ?? 0) - (waitBarDays(a) ?? 0))[0] ?? null;
  const quick = work.filter(isQuickWork).length;
  const noFigure = work.filter((c) => waitBarDays(c) === null).length;
  const slots = monthSlots(data.readings);
  const indiaMonths = postMonths(india, data.history, data.readings, (cell) =>
    searchOn() && onlyName(cell.post, [...byPost.keys()]) ? searchRows("visa-waits", { reading: cell.reading, post: cell.post }) : undefined,
  );
  const posts = [...byPost.keys()].sort((a, b) => a.localeCompare(b));
  const readingDate = longDate(reading) ?? reading;
  const countries: CountryWaitRow[] = waitCountries(data.newest).map((entry) => {
    const kinds = shortestByKind(data.newest, entry.posts);
    const figure = (id: "visitor" | "work") => {
      const best = kinds.find((k) => k.id === id)?.shortest;
      return { words: best?.words ?? "No figure", days: best?.days ?? null };
    };
    return { country: entry.country, href: countryWaitHref(entry.country), posts: entry.posts.length, visitor: figure("visitor"), work: figure("work") };
  });

  const explorerPosts: WaitPost[] = waitCountries(data.newest).flatMap((entry) =>
    entry.posts.map((post) => {
      const at = nextInterviewsAt(data.newest, postSlug(post));
      const wait = (id: WaitExplorerKind) => {
        const cell = at.find((k) => k.id === id)?.cell;
        return cell ? { words: waitWords(cell), days: waitBarDays(cell), quick: isQuickWork(cell) } : { words: "No figure", days: null, quick: false };
      };
      return { post, country: entry.country, href: countryWaitHref(entry.country), waits: { work: wait("work"), student: wait("student"), visitor: wait("visitor") } };
    }),
  );
  const cards = CARD_COUNTRIES.flatMap((country) => {
    const cells = countryWaits(work, country).filter((c) => waitBarDays(c) !== null);
    const ordered = [...cells].sort((a, b) => (waitBarDays(a) ?? 0) - (waitBarDays(b) ?? 0));
    const short = ordered[0];
    const long = ordered.at(-1);
    return short && long ? [{ country, short, long }] : [];
  });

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
      </header>{" "}
      <section id="waits" aria-label="Months to the next interview" className="mt-8">
        <h2 className={SECTION_TITLE}>How long is the wait where you are?</h2>{" "}
        <div className="mt-5">
          <WaitExplorer posts={explorerPosts} />
        </div>{" "}
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-base text-soft">
          {`${quick} of ${work.length} have a work-visa interview within 15 days.`}{" "}
          {quickMoved(data.history, quick, reading) ? <TrendChip trend={quickMoved(data.history, quick, reading)!} /> : null}
        </p>
      </section>{" "}
      <NextTool href="/consular-posts">Green card interviews by consulate</NextTool>{" "}
      {cards.length > 0 ? (
        <ul className="mt-10 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-3">
          {cards.map((c) => (
            <Fragment key={c.country}>
              <li className="border-2 border-border bg-tint p-5 shadow-hard-sm">
                <p className="font-heading text-lg font-bold">{`How long in ${c.country}?`}</p>{" "}
                <p className="mt-2 text-base leading-relaxed">
                  {`Longest: ${waitWords(c.long)}, ${c.long.post}.`}{" "}
                </p>{" "}
                <p className="text-base leading-relaxed">{`Shortest: ${waitWords(c.short)}, ${c.short.post}.`}</p>{" "}
                <Link href={countryWaitHref(c.country)} className="link mt-2 inline-flex min-h-11 items-center">
                  {`Every wait in ${c.country}`}
                </Link>
              </li>
            </Fragment>
          ))}
        </ul>
      ) : null}{" "}
      <PageSection
        id="countries"
        title="US visa appointment wait times by country" foldOnPhone foldOnWide
        foldLine={`${countries.length} countries, each with its own page.`}
        lede="Each country's page sets its consulates side by side. The waits here are the shortest among them."
      >
        <CountryWaitList rows={countries} />
      </PageSection>{" "}
      <PageSection
        id="work"
        title="The next work-visa interview, country by country" foldOnPhone foldOnWide
        foldLine={`${groups.length} countries, every consulate side by side.`}
        lede="H-1B, L, O, P and Q visas share one column in State's table. A longer bar is a longer wait, and the longest are drawn in yellow."
      >
        <ul className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {groups.map((g) => (
            <Fragment key={g.country}>
              <li className="object min-w-0 p-4 sm:p-5">
                <p className="font-heading text-lg font-bold">{g.country}{" "}</p>{" "}
                <BarRows
                  label={`${g.country}: the next work-visa interview at each consulate`}
                  rows={g.cells.map((c) => waitRow(c, longest, reading, posts))}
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
        </p>{" "}
        <p className="mt-2 text-sm text-soft">
          Waiting on an <KeepWhole>H-1B</KeepWhole> stamp?{" "}
          <Link href="/guides/h1b-visa-stamping" className="link">
            The consular appointment backlog and what to bring
          </Link>
          .
        </p>
      </PageSection>{" "}
      {followOpen ? (
        <PhonePart row shutOn="both" title="Email me when a consulate's wait changes" line="One email when State prints a new figure.">
          <VisaWaitFollow countries={byCountry(posts)} source="visa-wait-times" className="mt-4 max-w-3xl" />
        </PhonePart>
      ) : null}{" "}
      {india.length > 0 && slots.length > 1 ? (
        <PageSection
          id="india"
          title="How India's consulates moved" foldOnPhone foldOnWide
          foldLine={indiaLong ? `${indiaLong.post} has India's longest wait: ${waitWords(indiaLong)}.` : "Each consulate's wait, month by month."}
          lede={`The next work-visa interview at each, month by month from ${monthYear(slots[0]!.month) ?? slots[0]!.month}.`}
        >
          <SearchParamsBoundary>
            <ConsulateWaitMonths posts={indiaMonths} />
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
      <PageSection
        id="every"
        foldOnPhone
        foldOnWide
        foldLine={`Every column State prints, ${noFigure} work-visa waits with no figure.`}
        title={`Global visa wait times: every consulate (${posts.length})`}
        lede={`State's table as it stood on ${readingDate}.`}
      >
        <VisaWaitTable
          followable={followOpen}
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
      <WaitTableNotes />{" "}
      <GuidesFor page="/visa-wait-times" />{" "}
      <DataProvenance datasets={["visa-wait-times"]} />
    </div>
  );
}
