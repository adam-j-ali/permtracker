/**
 * One country's visa interview waits, from State's Global Visa Wait Times table (the whole table is at
 * /visa-wait-times): the wait for a visitor, a student and a work visa, the country's consulates side by side, how
 * each wait moved over State's readings, and where to go next. The figures and the sentence that states them are
 * src/lib/visaWaitCountries.ts; a country with no figure at all is kept out of search.
 *
 * Expired with /visa-wait-times' own daily window.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { CalendarBlankIcon, StudentIcon, SuitcaseIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";

import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { CountryWaitMonths } from "@/components/consular/CountryWaitMonths";
import { VisaWaitFollow } from "@/components/consular/VisaWaitFollow";
import { waitRow } from "@/components/consular/waitRow";
import { WaitTableNotes } from "@/components/consular/WaitTableNotes";
import { APPLIES } from "@/components/content/TravelBanList";
import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { RecordsHere } from "@/components/search/RecordsHere";
import { CrumbData } from "@/components/seo/CrumbData";
import { NextTool } from "@/components/tools/NextTool";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { isPostPage } from "@/lib/consular/postNamed";
import { queryStatic } from "@/lib/convexStatic";
import { getPostWaitHistory, getVisaWaits } from "@/lib/db/visaWaits";
import { openGraphBase } from "@/lib/openGraphBase";
import { onlyName } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { PAGE_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { TRAVEL_BAN, travelBanCountryNamed } from "@/lib/travelBan";
import { upperFirst } from "@/lib/format";
import { waitColumnChoice } from "@/lib/visaWaitColumns";
import { FEATURED, cellKey, longestWait, waitBarDays } from "@/lib/visaWaits";
import {
  countryAnswer,
  countrySlug,
  countryWaitHref,
  hasFigure,
  postMonths,
  postsWords,
  shortestByKind,
  theCountry,
  waitCountries,
} from "@/lib/visaWaitCountries";
import { api } from "@convex/_generated/api";
import { postSlug } from "@convex/lib/consularReport";
import { longDate, monthYear } from "@convex/lib/months";

export const revalidate = 86400;

/** The countries with the most readers are built ahead; the rest render on their first visit. */
export function generateStaticParams() {
  return FEATURED.map((g) => ({ country: countrySlug(g.country) }));
}

const TITLE_FRAMES = [(c: string) => `${c} Visa Interview Wait Times`, (c: string) => `${c} Visa Wait Times`];

const ICONS = { work: SuitcaseIcon, student: StudentIcon, visitor: CalendarBlankIcon } as const;

/** The bars' least full length, so a country where every wait is days doesn't draw them long and yellow. */
const SCALE_FLOOR_DAYS = 90;

const VISA_LABEL = { visitor: "Visitor (B1/B2)", student: "Student (F, M, J)", work: "Work (H, L, O, P, Q)" } as const;

/** The country an address names, with State's readings; a 404 for any other. */
async function countryOf(params: Promise<{ country: string }>) {
  const { country: slug } = await params;
  const waits = await getVisaWaits();
  const entry = waits ? waitCountries(waits.newest).find((c) => c.slug === slug) : undefined;
  if (!waits || !entry) notFound();
  return { waits, entry, reading: waits.readings.at(-1)! };
}

export async function generateMetadata({ params }: { params: Promise<{ country: string }> }): Promise<Metadata> {
  const { waits, entry, reading } = await countryOf(params);
  const path = countryWaitHref(entry.country);
  const fitted = fitTitle(entry.country, TITLE_FRAMES);
  const description = `Visa interview wait times in ${theCountry(entry.country)} for visitor, student and work visas at each U.S. consulate, as of ${longDate(reading)}.`;
  return withSocialCard(
    {
      title: metadataTitle(fitted),
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${fitted.title} | PERM Tracker`, description, url: path },
      ...(hasFigure(waits.newest, entry.posts) ? {} : { robots: { index: false, follow: true } }),
    },
    "visa-wait-times",
  );
}

export default async function CountryWaitPage({ params }: { params: Promise<{ country: string }> }) {
  const { waits, entry, reading } = await countryOf(params);
  const { country, posts } = entry;
  const kinds = shortestByKind(waits.newest, posts);
  const [history, followOpen] = await Promise.all([
    getPostWaitHistory(posts),
    // Whether a consulate's wait can be followed by email (VISA_WAIT_FOLLOW_OPEN): closed when it can't be read.
    queryStatic(api.postedAlerts.visaWaitOpen, {}, revalidate).catch(softFail("visa-wait-country.followOpen", false)),
  ]);
  const day = longDate(reading) ?? reading;
  const longest = Math.max(SCALE_FLOOR_DAYS, longestWait(kinds.flatMap((k) => k.cells)));
  const single = posts.length === 1;
  const names = waits.newest.map((c) => c.post);
  const pages = posts.filter((p) => isPostPage(postSlug(p))).map((post) => ({ post, href: `/consular-posts/${postSlug(post)}` }));
  const pageOf = new Map(pages.map((p) => [p.post, p.href]));
  const banned = travelBanCountryNamed(country);
  const bannedScope = banned ? APPLIES.find((a) => a.scope === banned.scope) : undefined;
  const months = kinds
    .map(({ id, label, cells }) => ({
      id,
      label: upperFirst(label),
      posts: postMonths(cells, history, waits.readings).filter((p) => p.months.some((m) => m.days !== null)),
    }))
    .filter((k) => k.posts.length > 0);
  const readings = `${waits.readings.length} readings since ${monthYear(waits.readings[0]!.slice(0, 7))}`;
  const path = countryWaitHref(country);
  const next = pages[0];

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <CrumbData path={path} name={country} />
      <header className="max-w-3xl">
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>{`${country} visa interview wait times`}</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed" data-answer="">
          {keepWhole(countryAnswer(country, posts, waits.newest, reading))}
        </p>{" "}
        {next ? <NextTool href={next.href}>{keepWhole(`See the ${next.post} consulate`)}</NextTool> : null}
      </header>{" "}
      <FigureRow className="mt-8">
        {kinds.map(({ id, shortest }) => {
          const Icon = ICONS[id];
          return (
            <Fragment key={id}>
              <Figure
                kind="official"
                icon={<Icon aria-hidden="true" weight="bold" className="size-4" />}
                label={`${VISA_LABEL[id]}${single ? "" : ", shortest"}`}
                value={shortest?.words ?? "No figure"}
                note={shortest ? (single ? posts[0] : postsWords(shortest.posts)) : "State printed no figure"}
              />{" "}
            </Fragment>
          );
        })}
      </FigureRow>{" "}
      {banned && bannedScope ? (
        <p role="note" className="mt-6 flex max-w-3xl items-start gap-2 border-l-4 border-data-warn-ink bg-soft-warn px-4 py-3 text-base leading-relaxed [--primary-text:var(--foreground)]">
          <WarningCircleIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-data-warn-ink" />{" "}
          <span>
            {`${TRAVEL_BAN.name} lists ${theCountry(country)}: ${banned.code === "TM" ? "Immigrant visas are suspended." : bannedScope.what} It reaches ${banned.nationals}, wherever they apply, with exceptions. `}
            <Link href="/guides/immigrant-visa-interview-pause#countries-the-travel-proclamation-lists" className="link">
              The countries and the exceptions
            </Link>
          </span>
        </p>
      ) : null}{" "}
      <PageSection
        id="consulates"
        title={single ? `The one consulate in ${theCountry(country)}: ${posts[0]}` : `Consulates in ${theCountry(country)}, side by side`}
        lede={single ? `Its next interview for each kind of visa, on ${day}.` : `The next interview at each, on ${day}. A longer bar is a longer wait.`}
      >
        {single ? (
          <BarRows
            label={`${posts[0]}: the next interview for each kind of visa`}
            max={longest}
            rows={kinds.flatMap(({ id, cells }) =>
              cells.map((c) => ({ ...waitRow(c, longest, reading, names, { href: pageOf.get(c.post) }), key: id, label: VISA_LABEL[id] })),
            )}
          />
        ) : (
          <ul className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {kinds.map(({ id, cells, shortest }) => {
              // A shortest wait that over half the consulates share marks none of them.
              const marked = shortest && shortest.posts.length * 2 <= cells.filter((c) => waitBarDays(c) !== null).length ? shortest.days : null;
              return (
              <Fragment key={id}>
                <li className="object min-w-0 p-4 sm:p-5">
                  <h3 className="font-heading text-lg font-bold">{keepWhole(VISA_LABEL[id])}</h3>{" "}
                  <BarRows
                    label={`${country}: the next ${id} visa interview at each consulate`}
                    className="mt-3"
                    max={longest}
                    rows={cells.map((c) =>
                      waitRow(c, longest, reading, names, { href: pageOf.get(c.post), shortest: marked !== null && waitBarDays(c) === marked }),
                    )}
                  />{" "}
                </li>
              </Fragment>
              );
            })}
          </ul>
        )}{" "}
        <p className="mt-3 text-sm text-soft">State counts a month as 30 days and half a month as 15, weekends and holidays included.</p>
      </PageSection>{" "}
      {followOpen ? (
        <VisaWaitFollow
          countries={[{ country, posts: posts.map((name) => ({ slug: postSlug(name), name })) }]}
          source="visa-wait-country"
          className="mt-8 max-w-3xl border-2 border-border bg-card p-5"
        />
      ) : null}{" "}
      {months.length > 0 && waits.readings.length > 1 ? (
        <PageSection id="moved" title="How the waits moved" foldOnPhone lede={`State's ${readings}. A dashed frame is a month with no figure.`}>
          <CountryWaitMonths kinds={months} />
        </PageSection>
      ) : null}{" "}
      {searchOn() && posts.every((p) => onlyName(p, names)) ? (
        <RecordsHere
          set="visa-waits"
          filters={{ post: posts }}
          label={`Search every wait State posted for ${theCountry(country)}`}
          note="Every visa, at every reading. Narrow it by visa or month, sort it, or see it as bars."
          placeholder={posts[0]!}
          starts={kinds.flatMap(({ id, cells }) => (cells[0] ? [{ label: VISA_LABEL[id], filters: { column: waitColumnChoice(cellKey(cells[0])) } }] : []))}
          className="mt-10"
        />
      ) : null}{" "}
      <PageSection id="green-card" title="For a green card interview">
        <p className="max-w-2xl text-base leading-relaxed">
          State&apos;s table is for temporary visas. A green card interview is scheduled by the National Visa Center, and{" "}
          <Link href="/consular-posts" className="link">
            each consulate&apos;s own page shows the month it&apos;s scheduling
          </Link>
          .
        </p>{" "}
        <ConsularPauseNote className="mt-4 max-w-3xl" />
      </PageSection>{" "}
      {pages.length > 0 ? (
        <PageSection id="posts" title="Each consulate's page">
          <ul className="flex flex-wrap gap-x-6">
            {pages.map((p) => (
              <li key={p.href}>
                <IntentLink href={p.href} prefetch={false} className="link inline-flex min-h-11 items-center font-semibold">
                  {keepWhole(p.post)}
                </IntentLink>{" "}
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}{" "}
      <ToolPageFooter
        currentHref={path}
        reading={[
          { href: "/visa-wait-times", label: "Every consulate's wait", note: "State's whole table, to search and sort" },
          { href: "/guides/h1b-visa-stamping", label: "H-1B visa stamping", note: "when you need a new stamp and where to apply" },
          { href: "/221g-administrative-processing", label: "221(g) administrative processing", note: "what happens when a visa is held" },
        ]}
      />{" "}
      <WaitTableNotes />{" "}
      <DataProvenance datasets={["visa-wait-times"]} />
    </div>
  );
}
