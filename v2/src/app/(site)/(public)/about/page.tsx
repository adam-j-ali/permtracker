/**
 * The About page.
 *
 * WHY THIS PAGE EXISTS. Google's site-names doc lists an About page's
 * contents (a named publisher, a founding date, "web references to the
 * site") among what it corroborates a site's name against, and a brand query
 * goes to whichever page says the name most plainly; without one it drifts
 * to pages like /faq and /terms.
 *
 * Every fact here is read from `src/lib/constants/about.ts`, the same module
 * the homepage block and the Organization schema read, so the three surfaces
 * cannot drift apart. Nothing on this page is a claim the site owner has not
 * approved in writing; the dated milestones are the changelog's own entries.
 *
 * THE LAYOUT. Every section is the same frame (a heading, at most one line
 * under it, then the picture or figure that answers it), so the page reads
 * as one system: the person over a lime slab, the two halves as the app's
 * real pages, the sources as a flow into the pages they feed, the record as
 * the homepage's ledger, the dates as a line, and the contact as one band.
 */

import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  BankIcon,
  BellRingingIcon,
  BriefcaseIcon,
  CalendarCheckIcon,
  ChatCircleTextIcon,
  FileXIcon,
  HourglassIcon,
  MagnifyingGlassIcon,
  PathIcon,
  ScalesIcon,
  ShareNetworkIcon,
  SignpostIcon,
  StackIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";

import { SiteImage } from "@/components/ui/site-image";
import { AgencyMark } from "@/components/about/AgencyMark";
import { SourcePages } from "@/components/about/SourcePages";
import { RecordStrip } from "@/components/home/RecordStrip";
import { AppWindow, type WindowShots } from "@/components/marketing/AppWindow";
import { TOUR_SHOTS } from "@/components/marketing/tourShots";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { SCHEMA_IDS } from "@/lib/structuredData";
import { pageDate } from "@/lib/pageDates";
import { getRecordLedger } from "@/lib/db/recordCounts";
import {
  ABOUT_ONE_LINER,
  FOUNDED,
  LIVE_SINCE,
  SABRINA,
} from "@/lib/constants/about";
import {
  BLUESKY_URL,
  CRUNCHBASE_URL,
  DC_BAR_SABRINA_URL,
  FACEBOOK_URL,
  INSTAGRAM_URL,
  LINKEDIN_COMPANY_URL,
  LINKEDIN_SABRINA_URL,
  MEDIUM_PROFILE_URL,
  PRODUCT_HUNT_URL,
  THREADS_URL,
  TIKTOK_URL,
  X_PROFILE_URL,
  YOUTUBE_URL,
} from "@/lib/constants/externalLinks";
import { SITE_URL } from "@/lib/constants/site";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { PhoneFold } from "@/components/ui/phone-fold";
import { GROUPS, LEARN_PAGES, PAGE_NAMES, SECTIONS, type SitePage } from "@/lib/siteMap";
import { monthYear } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { SOURCE_AGENCIES } from "@/lib/sourceAgencies";
import { BAND_TITLE } from "@/lib/pageTitle";

const TITLE = "About PERM Tracker";
const DESCRIPTION =
  "Who runs PERM Tracker, an immigration attorney, since when, where every figure comes from, and what the site is not.";

export const metadata: Metadata = withSocialCard({
  // Absolute: the root template would make it "About PERM Tracker | PERM Tracker".
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/about" },
  openGraph: {
    ...openGraphBase,
    title: TITLE,
    description: DESCRIPTION,
    url: "/about",
  },
}, "about");

// The record's ledger is read from the sweep's docs, which also expire this
// page when they move (api/revalidate-sweep/paths.ts).
export const revalidate = 86400;

/** "2025-11" -> "November 2025", so the page and the schema share one value. */
function monthLabel(ym: string): string {
  return monthYear(ym) ?? ym;
}

const LINK = "link";

/** The public case lookup's answer, in both themes: a real waiting case, captured on the day its caption names. */
const CASE_PAGE: WindowShots = {
  light: { src: "/images/about/case-page-light.webp", width: 1784, height: 1068 },
  dark: { src: "/images/about/case-page-dark.webp", width: 1784, height: 1068 },
  narrowLight: { src: "/images/about/case-page-light-phone.webp", width: 732, height: 1200 },
  narrowDark: { src: "/images/about/case-page-dark-phone.webp", width: 732, height: 1200 },
};

const HALVES = [
  {
    key: "waiting",
    Icon: HourglassIcon,
    title: "Waiting on a case",
    does: [
      { Icon: MagnifyingGlassIcon, text: "Look up any PERM, wage request, H-1B LCA, H-2A, H-2B or CW-1 case, or a USCIS receipt. No account needed." },
      { Icon: UsersThreeIcon, text: "See how many cases are ahead of yours and when it's likely to be decided." },
      { Icon: BellRingingIcon, text: "Get an email, a browser notification or a Telegram message when it moves." },
      { Icon: SignpostIcon, text: "See where every step stands: each USCIS form, the visa bulletin, the National Visa Center and each consulate." },
      { Icon: PathIcon, text: "With a free account, follow your own road from your own dates: where you are, what's usual, and what comes next." },
    ],
    url: "permtracker.app/perm-case-status",
    shots: CASE_PAGE,
    alt: "A PERM case looked up on permtracker.app: DOL's status in plain English, the cases still ahead of it, the estimated decision date and the box that emails you when it changes",
    caption: "A real case, looked up on December 24, 2026.",
    links: [
      { href: "/perm-case-status", label: "Look up a case" },
      { href: "/case-search", label: "Find one by employer" },
    ],
  },
  {
    key: "practice",
    Icon: BriefcaseIcon,
    title: "Running a practice",
    does: [
      { Icon: CalendarCheckIcon, text: "Every date under 20 CFR 656 worked out per case, and worked out again when one changes." },
      { Icon: StackIcon, text: "PERM, H-1B and H-2 cases together, with each client's USCIS receipts beside them." },
      { Icon: BellRingingIcon, text: "Reminders by email and push, calendar sync and a weekly summary." },
      { Icon: ShareNetworkIcon, text: "A page to share with a client that shows only their own case." },
      { Icon: ChatCircleTextIcon, text: "Spreadsheets in and out, and an assistant that answers from your caseload." },
    ],
    url: "permtracker.app/dashboard",
    shots: TOUR_SHOTS.hub,
    alt: "The Deadlines panel in the PERM Tracker app: each case's next date, sorted into overdue, this week, this month and later",
    caption: "Sample cases. The employers are invented.",
    links: [
      { href: "/for-attorneys", label: "See the app" },
      { href: "/signup", label: "Start free" },
    ],
  },
] as const;

/**
 * What the site covers, read from the site's own map so a new page is named here the day it's in a menu: each step's
 * pages, then the reading and reference, then the data other people can take.
 */
const COVERAGE: ReadonlyArray<{ title: string; pages: readonly SitePage[] }> = [
  ...GROUPS.map((group) => ({ title: group as string, pages: SECTIONS.filter((p) => p.group === group) })),
  { title: "Reading and reference", pages: LEARN_PAGES.filter((p) => p.href !== "/about") },
  {
    title: "For developers",
    pages: ["/developers", "/open-data", "/badges"].map((href) => ({ href, name: PAGE_NAMES.get(href)! })),
  },
];

const PAGES = [
  { href: "/perm-case-status", label: "PERM case status" },
  { href: "/perm-queue#wait", label: "PERM processing times" },
  { href: "/uscis-processing-times", label: "USCIS processing times" },
  { href: "/uscis-receipt-blocks", label: "USCIS receipt blocks" },
  { href: "/visa-bulletin", label: "The visa bulletin" },
  { href: "/consular-posts", label: "Every consulate" },
  { href: "/immigration-courts", label: "Immigration courts" },
  { href: "/perm-wages", label: "Wages by occupation" },
] as const;

/** The domain's own two dates, then the changelog's entries, each linked. */
const MILESTONES: readonly { when: string; what: string; href?: string }[] = [
  { when: FOUNDED, what: "The domain is registered" },
  { when: LIVE_SINCE, what: "The site goes live" },
  { when: "2026-08", what: "Every case number checked against DOL directly", href: "/changelog/case-status-and-first-party-data" },
  { when: "2026-09", what: "USCIS's own numbers, and following an employer", href: "/changelog/uscis-data-and-following-employers" },
  { when: "2026-10", what: "Open data, a free API, and H-2A, H-2B and CW-1", href: "/changelog/open-data-api-and-seasonal-visas" },
  { when: "2026-11", what: "USCIS receipts, receipt blocks to follow, and family-based timelines", href: "/changelog/follow-a-receipt-block" },
  { when: "2026-12", what: "Your own green card road, and one search for every case", href: "/changelog/your-own-road-and-one-case-search" },
  { when: "2026-12", what: "The National Visa Center week by week, and what USCIS did each day", href: "/changelog/national-visa-center-week-by-week" },
];

const NOT_THIS = [
  {
    Icon: ScalesIcon,
    title: "Not a law firm",
    line: "Nothing here is legal advice, and using it doesn't make you anyone's client.",
  },
  {
    Icon: BankIcon,
    title: "Not the government",
    line: "It reads what the government publishes, and can't see inside an agency beyond that.",
  },
  {
    Icon: FileXIcon,
    title: "Not your file",
    line: "It doesn't file anything. Your attorney has the file. This site shows where the queue is.",
  },
] as const;

const ELSEWHERE = [
  { href: X_PROFILE_URL, label: "X" },
  { href: BLUESKY_URL, label: "Bluesky" },
  { href: LINKEDIN_COMPANY_URL, label: "LinkedIn" },
  { href: YOUTUBE_URL, label: "YouTube" },
  { href: FACEBOOK_URL, label: "Facebook" },
  { href: INSTAGRAM_URL, label: "Instagram" },
  { href: THREADS_URL, label: "Threads" },
  { href: TIKTOK_URL, label: "TikTok" },
  { href: CRUNCHBASE_URL, label: "Crunchbase" },
  { href: MEDIUM_PROFILE_URL, label: "Medium" },
  { href: PRODUCT_HUNT_URL, label: "Product Hunt" },
] as const;

function SectionHead({ id, title, line }: { id: string; title: string; line?: string }) {
  return (
    <>
      <h2 id={id} className={BAND_TITLE}>
        {title}
      </h2>{" "}
      {line ? <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">{line}</p> : null}
    </>
  );
}

export default async function AboutPage() {
  const baseUrl = SITE_URL;
  const record = await getRecordLedger();
  // AboutPage whose subject is the Organization node every page already
  // carries, by @id, so Google attaches these facts to the same entity rather
  // than to a second, inline copy of it. It's this page's one page node: the
  // breadcrumb bar leaves its WebPage to this one here (OWN_PAGE_NODE), so it
  // carries the day the bar prints and the links the bar's node gives.
  const aboutSchema = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    "@id": `${baseUrl}/about#webpage`,
    url: `${baseUrl}/about`,
    name: TITLE,
    description: DESCRIPTION,
    dateModified: pageDate("/about", {}),
    inLanguage: "en-US",
    isPartOf: { "@id": SCHEMA_IDS.website(baseUrl) },
    publisher: { "@id": SCHEMA_IDS.organization(baseUrl) },
    mainEntity: { "@id": SCHEMA_IDS.organization(baseUrl) },
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-10 sm:px-6 sm:pb-28 sm:pt-14">
      <JsonLdScript schema={aboutSchema} />

      {/* The definition and the record it stands on, beside the person who runs
          it (owner, Oct 27 2026: the scattered forms read as clutter, the plain
          version as boring; the record's own figures, set large, carry the left). */}
      <section
        data-about-hero=""
        className="grid grid-cols-1 items-center gap-12 [&>*]:min-w-0 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)] lg:gap-20"
      >
        <div className="@container">
          <h1 className="font-heading text-5xl font-bold leading-[1.05] sm:text-6xl">About PERM Tracker</h1>{" "}
          <p className="mt-6 max-w-xl text-xl leading-relaxed">{ABOUT_ONE_LINER}</p>{" "}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/perm-case-status" className={buttonVariants({ size: "lg" })}>
              Check a case <ArrowRightIcon aria-hidden="true" className="size-4" weight="bold" />
            </Link>{" "}
            <Link href="/for-attorneys" className={buttonVariants({ variant: "outline", size: "lg" })}>
              For professionals
            </Link>
          </div>{" "}
          <p className="mt-5 flex flex-wrap items-center gap-x-5 text-sm text-muted-foreground">
            <span>Run by {SABRINA.name}</span>{" "}
            <a href={DC_BAR_SABRINA_URL} className="link inline-flex min-h-11 items-center" rel="noopener" target="_blank">
              D.C. Bar, 2025
            </a>{" "}
            <a href={LINKEDIN_SABRINA_URL} className="link inline-flex min-h-11 items-center" rel="me noopener" target="_blank">
              LinkedIn
            </a>{" "}
            <span>Live since {monthLabel(LIVE_SINCE)}</span>
          </p>{" "}
          {record.length ? (
            <dl data-answer className="mt-12 grid grid-cols-2 border-l-2 border-t-2 border-foreground @lg:grid-cols-3 [&>*]:min-w-0">
              {record.slice(0, 3).map((f) => (
                <div key={`${f.href} ${f.label}`} className="border-b-2 border-r-2 border-foreground bg-card p-3 [&:last-child:nth-child(odd)]:col-span-2 @lg:[&:last-child:nth-child(odd)]:col-span-1">
                  <dt className="font-heading text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">{f.value.toLocaleString("en-US")}</dt>{" "}
                  <dd className="mt-1 text-base leading-snug">
                    <IntentLink href={f.href} className="link inline-flex min-h-11 items-center sm:min-h-0">
                      {keepWhole(f.label)}
                    </IntentLink>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>{" "}
        {/* The portrait as a composition in the site's own language: a thick lime
            offset behind it, and her name on an ink tag over its corner, like a
            credit (owner, Oct 27 2026: the boxed card read as an ID badge). */}
        <figure className="mx-auto w-full max-w-sm pb-10 pl-4 pr-3 sm:pr-4 md:max-w-none">
          <div className="relative">
            <SiteImage
              src={SABRINA.image}
              alt={`${SABRINA.name}, ${SABRINA.jobTitle.toLowerCase()}`}
              width={SABRINA.imageSize[0]}
              height={SABRINA.imageSize[1]}
              sizes="(min-width: 1024px) 23rem, (min-width: 768px) 20rem, 90vw"
              className="block aspect-[4/5] w-full border-2 border-foreground object-cover object-top shadow-[10px_10px_0_0_var(--primary)] sm:shadow-[14px_14px_0_0_var(--primary)]"
              priority
            />{" "}
            <figcaption className="absolute -bottom-8 -left-4 max-w-[85%] border-2 border-foreground bg-foreground px-4 py-3 text-background">
              <span className="block font-heading text-2xl font-bold leading-tight">{SABRINA.name}</span>{" "}
              <span className="mt-0.5 block text-sm">{SABRINA.jobTitle}</span>
            </figcaption>
          </div>
        </figure>{" "}
      </section>

      {/* Why it exists, said once and large: the reason is the story, so it's set
          in the heading face beside a lime rule instead of a grey paragraph. */}
      <section aria-labelledby="who" className="mt-16 md:mt-24">
        <h2 id="who" className="text-base font-semibold text-muted-foreground">
          Who runs PERM Tracker
        </h2>{" "}
        <p className="mt-4 max-w-4xl border-l-8 border-primary pl-6 font-heading text-2xl font-bold leading-snug sm:pl-8 sm:text-3xl">
          {SABRINA.name} is an immigration attorney with experience filing PERM labor certifications. She started PERM Tracker because her clients had no way to see where
          their cases were standing.
        </p>
      </section>

      {/* The two halves, as the pages each one actually gets. */}
      <section aria-labelledby="halves" className="mt-24">
        <SectionHead id="halves" title="Two halves, both free" line="The same federal record, read for two different people." />{" "}
        <div className="mt-10 grid grid-cols-1 gap-16 [&>*]:min-w-0 lg:grid-cols-2 lg:gap-12">
          {HALVES.map((h) => (
            <article key={h.key} className="flex flex-col">
              <div className="flex items-center gap-3">
                <h.Icon aria-hidden="true" className="size-7 shrink-0 text-primary-text" />{" "}
                <h3 className="font-heading text-2xl font-bold">{keepWhole(h.title)}</h3>
              </div>{" "}
              <ul className="mt-4 grid max-w-xl grid-cols-1 gap-3 [&>*]:min-w-0">
                {h.does.map((d) => (
                  <Fragment key={d.text}>
                    <li className="flex gap-3 text-base leading-snug">
                      <d.Icon aria-hidden="true" className="mt-px size-6 shrink-0 text-primary-text" /> <span>{keepWhole(d.text)}</span>
                    </li>{" "}
                  </Fragment>
                ))}
              </ul>{" "}
              <ul className="mt-5 flex flex-wrap gap-3">
                {h.links.map((l) => (
                  <Fragment key={l.href}>
                    <li>
                      <IntentLink href={l.href} className={buttonVariants({ variant: "outline" })}>
                        {keepWhole(l.label)} <ArrowRightIcon aria-hidden="true" className="size-4" weight="bold" />
                      </IntentLink>
                    </li>{" "}
                  </Fragment>
                ))}
              </ul>{" "}
              <AppWindow url={h.url} shots={h.shots} alt={h.alt} caption={h.caption} className="mt-8" />
            </article>
          ))}
        </div>
      </section>

      {/* What it covers, named: folded by step on a phone, all open on a wider screen. */}
      <section aria-labelledby="covers" className="mt-24">
        <SectionHead
          id="covers"
          title="What PERM Tracker covers"
          line="Each step of a green card, the employers and firms behind it, wages, visas and courts, plus a free API and an MCP server for AI assistants."
        />{" "}
        <div className="mt-8 grid grid-cols-1 sm:mt-10 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-10 lg:grid-cols-4">
          {COVERAGE.map((group) => (
            <div key={group.title} className="border-b border-border sm:border-b-0">
              <PhoneFold title={<h3 className="font-heading text-lg font-bold">{keepWhole(group.title)}</h3>}>
                <ul className="pb-2 sm:mt-2 sm:pb-0">
                  {group.pages.map((p) => (
                    <li key={p.href}>
                      <IntentLink href={p.href} className={`${LINK} flex min-h-11 items-center py-1.5 leading-snug`}>
                        {keepWhole(p.name)}
                      </IntentLink>{" "}
                    </li>
                  ))}
                </ul>
              </PhoneFold>
            </div>
          ))}
        </div>
      </section>

      {/* Where the figures come from: sources, the reading, the pages. */}
      <section aria-labelledby="sources" className="mt-24">
        <SectionHead
          id="sources"
          title="Where every figure comes from"
          line="Government records, each read as often as they’re published. The green card timelines add what people report about their own cases, marked self-reported. Each figure carries its source and its date."
        />{" "}
        <div className="mt-10">
          <SourcePages />
        </div>{" "}
        <div className="mt-12 grid grid-cols-1 items-stretch gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.9fr)_auto_minmax(0,0.75fr)_auto_minmax(0,0.95fr)]">
          <PhoneFold
            phoneOnly
            title={
              <span className="min-w-0">
                <span className="block font-heading text-lg font-bold">{`${SOURCE_AGENCIES.length} kinds of government records`}</span>{" "}
                <span className="block text-base text-muted-foreground">
                  {keepWhole(`From ${SOURCE_AGENCIES.slice(0, 3).map((a) => a.inline).join(", ")} and more.`)}
                </span>
              </span>
            }
          >
            <ul className="grid grid-cols-1 gap-3 max-sm:mt-2 sm:grid-cols-2 lg:max-xl:grid-cols-4 [&>*]:min-w-0">
              {SOURCE_AGENCIES.map((a) => (
                <Fragment key={a.key}>
                  <li className="flex gap-3 border-2 border-border bg-tint p-3">
                    <AgencyMark agency={a.key} />{" "}
                    <span className="min-w-0">
                      <span className="block font-heading text-base font-bold leading-snug">{keepWhole(a.name)}</span>{" "}
                      <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{keepWhole(a.what)}</span>
                    </span>
                  </li>{" "}
                </Fragment>
              ))}
            </ul>
          </PhoneFold>{" "}
          <span aria-hidden="true" className="grid place-items-center py-1">
            <ArrowRightIcon className="hidden size-8 xl:block" weight="bold" />
            <ArrowDownIcon className="size-8 xl:hidden" weight="bold" />
          </span>{" "}
          <div className="dark grid content-center border-2 p-5 shadow-hard border-black bg-[#141414] text-foreground">
            <span className="block font-heading text-xl font-bold text-primary-text">PERM Tracker</span>{" "}
            <span className="mt-2 block text-sm leading-relaxed text-muted-foreground">
              Follows DOL&apos;s case statuses, loads each new file the day it lands, and asks DOL on the spot about
              a case it doesn’t have yet.
            </span>
          </div>{" "}
          <span aria-hidden="true" className="grid place-items-center py-1">
            <ArrowRightIcon className="hidden size-8 xl:block" weight="bold" />
            <ArrowDownIcon className="size-8 xl:hidden" weight="bold" />
          </span>{" "}
          <ul className="grid grid-cols-1 content-center gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-1 [&>*]:min-w-0">
            {PAGES.map((pg) => (
              <Fragment key={pg.href}>
                <li>
                  <IntentLink
                    href={pg.href}
                    className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-11 w-full justify-between whitespace-normal py-2 text-left")}
                  >
                    {keepWhole(pg.label)} <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0" weight="bold" />
                  </IntentLink>
                </li>{" "}
              </Fragment>
            ))}
          </ul>
        </div>{" "}
        {/* The record fills the column, as it does on the homepage; only the
            sentence under it keeps a reading width (owner, Oct 27 2026). */}
        <div className="mt-12">
          <RecordStrip record={record} tiles />{" "}
          <p className="mt-4 max-w-2xl text-base text-muted-foreground">
            Estimated dates are labelled as estimates and graded in public on the{" "}
            <Link href="/estimate-scorecard" className={LINK}>estimate scorecard</Link>.{" "}
            <Link href="/methodology" className={LINK}>The methodology page</Link> traces every number.
          </p>
        </div>
      </section>

      {/* Since when: the domain's own dates, then the changelog's. */}
      <section aria-labelledby="since" className="mt-24">
        <SectionHead id="since" title="Since when" />{" "}
        <ol className="relative mt-10 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-4 lg:gap-x-4 lg:gap-y-10">
          {MILESTONES.map((m, i) => (
            <Fragment key={`${m.when} ${m.what}`}>
              <li className="relative pl-10 lg:pl-0 lg:pt-10">
                {/* The line runs from each marker to the next. */}
                {i < MILESTONES.length - 1 ? (
                  <span
                    aria-hidden="true"
                    // Four to a row on a computer, so the line stops at each row's last marker.
                    className={`${i % 4 === 3 ? "lg:hidden " : ""}absolute left-[9px] top-5 -bottom-6 w-0.5 bg-border lg:left-5 lg:-right-4 lg:top-[9px] lg:bottom-auto lg:h-0.5 lg:w-auto`}
                  />
                ) : null}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-0.5 size-5 border border-input lg:top-0 ${i === MILESTONES.length - 1 ? "bg-primary" : "bg-card"}`}
                />{" "}
                <span className="block font-mono text-sm text-muted-foreground">{monthLabel(m.when)}</span>{" "}
                <span className="mt-1 block text-base leading-snug">
                  {m.href ? (
                    // A milestone's link stands alone on its lines, so on a phone it gets the tap floor.
                    <IntentLink href={m.href} className={`${LINK} max-sm:inline-flex max-sm:min-h-11 max-sm:items-center`}>
                      {keepWhole(m.what)}
                    </IntentLink>
                  ) : (
                    keepWhole(m.what)
                  )}
                </span>
              </li>{" "}
            </Fragment>
          ))}
        </ol>{" "}
        <p className="mt-8 text-base text-muted-foreground">
          Every change since is on the <Link href="/changelog" className={LINK}>changelog</Link>, corrections included.
        </p>
      </section>

      {/* What it isn't, in three plain refusals. */}
      <section aria-labelledby="isnt" className="mt-24">
        <SectionHead id="isnt" title="What PERM Tracker isn't" />{" "}
        <ul className="mt-10 grid grid-cols-1 gap-5 [&>*]:min-w-0 md:grid-cols-3">
          {NOT_THIS.map((n) => (
            <Fragment key={n.title}>
              <li className="border-2 border-border bg-card p-5 shadow-hard-sm">
                <n.Icon aria-hidden="true" className="size-7 text-muted-foreground" />{" "}
                <span className="mt-4 block font-heading text-xl font-bold">{keepWhole(n.title)}</span>{" "}
                <span className="mt-2 block text-base leading-relaxed text-soft">{n.line}</span>
              </li>{" "}
            </Fragment>
          ))}
        </ul>
      </section>

      {/* One band for every way to reach it. */}
      <section aria-labelledby="contact" className="dark mt-24 p-6 sm:p-12 border-2 shadow-hard border-black bg-[#141414] text-foreground">
        <h2 id="contact" className={BAND_TITLE}>
          Write to us
        </h2>{" "}
        <a
          href="mailto:support@permtracker.app"
          className="link mt-5 inline-flex min-h-11 items-center font-heading text-xl font-bold [overflow-wrap:anywhere] sm:text-3xl"
        >
          support@permtracker.app
        </a>{" "}
        <ul className="mt-8 flex flex-wrap gap-3">
          {ELSEWHERE.map((e) => (
            <Fragment key={e.label}>
              <li>
                <a
                  href={e.href}
                  rel="me noopener"
                  target="_blank"
                  className={buttonVariants({ variant: "outline", size: "lg" })}
                >
                  {keepWhole(e.label)} <ArrowUpRightIcon aria-hidden="true" className="size-4" weight="bold" />
                </a>
              </li>{" "}
            </Fragment>
          ))}
        </ul>{" "}
        <p className="mt-8 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Writing a story? Figures and pictures you can use are on{" "}
          <Link href="/press" className="link relative after:absolute after:inset-x-0 after:-inset-y-2.5">
            the press page
          </Link>
          . Spotted something to fix?{" "}
          <Link href="/contact" className="link relative after:absolute after:inset-x-0 after:-inset-y-2.5">
            Tell us
          </Link>{" "}
          and we&apos;ll look into it. Past fixes are on the{" "}
          <Link href="/changelog/corrections" className="link relative after:absolute after:inset-x-0 after:-inset-y-2.5">
            corrections page
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
