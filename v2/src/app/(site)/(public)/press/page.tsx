/**
 * Press: what a reporter can take from this site, shown rather than listed.
 *
 * The opening is the record itself, today's PERM holds by employer, read from
 * the same document as /perm-employers/under-review, so a reporter sees the
 * kind of figure on offer before reading a word about it. The topics are the
 * pages' own social cards, which are screenshots of the pages. No figure is
 * typed: the live one carries its date, the rest live on their pages.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import {
  BuildingsIcon,
  EnvelopeSimpleIcon,
  FileCsvIcon,
  GavelIcon,
  GlobeHemisphereWestIcon,
  IdentificationCardIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";

import { SiteImage } from "@/components/ui/site-image";
import { CopyButton } from "@/components/ui/copy-button";
import { AgencyMark } from "@/components/about/AgencyMark";
import { FactRows } from "@/components/data/FactRows";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { PRESS_EMAIL } from "@/lib/constants/about";
import { SITE_URL } from "@/lib/constants/site";
import { HOLD_STATUS, heldRanking, longDate } from "@/lib/employerStages";
import { formatInt, formatShare } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { COVERAGE, publishedWords } from "@/lib/press/coverage";
import { PAGE_CARD_ALT, pageCardUrl, type PageCardSlug } from "@/lib/pageCards";
import { pressCreditHtml } from "@/lib/pressCredit";
import { pageName } from "@/lib/siteMap";
import { withSocialCard } from "@/lib/socialCard";
import { getEmployerStages } from "@/lib/db/employerStages";
import { buttonVariants } from "@/components/ui/button";
import { softFail } from "@/lib/softRead";
import { SOURCE_AGENCIES, type AgencyKey } from "@/lib/sourceAgencies";
import { getSampleMeta } from "@/lib/db/uscisSample";
import { keepWhole } from "@/components/ui/keep-whole";
import { CENTER_NUMBERS, IOE_NUMBERS, withIoeNumbers } from "@convex/lib/receiptWords";
import { BoldPicture } from "@/components/ui/bold-picture";
import { PagePicture } from "@/components/ui/page-picture";
import { PhoneFold } from "@/components/ui/phone-fold";
import { ListPages } from "@/components/ui/list-pages";

const TITLE = "Press and Data for Journalists";
const DESCRIPTION =
  "What PERM Tracker can tell a reporter from federal immigration records and people's own reports, how to credit it, and who to write to.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/press" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/press" },
  },
  "press",
);

// The same window as the holds page the opening figure comes from.
export const revalidate = 21600;

/** The pages a reporter is most likely to quote, each shown by its own card. */
const TOPICS: { slug?: PageCardSlug; href: string; name: string; line: string }[] = [
  { slug: "perm-employers-under-review", href: "/perm-employers/under-review", name: "Holds by employer", line: "Whose cases DOL put on hold, and the day it did" },
  { slug: "perm-decision-activity", href: "/perm-decision-activity", name: "Decisions per day", line: "DOL's pace, day by day, back to 2015" },
  { slug: "perm-queue", href: "/perm-queue", name: "The PERM queue", line: "Which month DOL is working, and how fast" },
  { slug: "perm-employers", href: "/perm-employers", name: "Any employer's record", line: "PERM, H-1B and wage requests in one place" },
  { slug: "h1b-employers", href: "/h1b-employers", name: "Top H-1B employers", line: "By fiscal year and by state" },
  { slug: "visa-bulletin", href: "/visa-bulletin", name: "Visa bulletin history", line: "Every cutoff back to 2005" },
  { slug: "immigration-courts", href: "/immigration-courts", name: "Immigration courts", line: "Cases waiting and how decisions end, court by court" },
  { slug: "uscis-decisions", href: "/uscis-decisions", name: "What USCIS did each day", line: "Approvals, denials and evidence requests on the receipts we check" },
  { slug: "nvc-processing-times", href: "/nvc-processing-times", name: "National Visa Center dates", line: "How far behind it is, week by week" },
  { href: "/tps", name: "Temporary Protected Status", line: "Each country's dates and what USCIS decided" },
  { href: "/daca", name: "DACA", line: "Who holds it, and requests approved and denied" },
];

const SHARES_COVER = `The shares cover ${withIoeNumbers("cases")} only.`;

const SOURCES = [
  ...SOURCE_AGENCIES.map((a) => ({ agency: a.key as AgencyKey | null, name: a.name, what: a.what })),
  { agency: null as AgencyKey | null, name: "People's own reports", what: "Green card timelines people share, kept apart from the agencies' figures and marked as self-reported" },
];

/**
 * The USCIS figures and people's reports a reporter can quote (Batch 8), each with how to credit it: the agency's own
 * figures name the agency, our sample of USCIS's case pages names us and its limits, and people's reports say they're
 * self-reported. /open-data lists each dataset with its date.
 */
const MORE_DATA: { href: string; name: string; line: string; cite: string; Icon: typeof GlobeHemisphereWestIcon }[] = [
  {
    href: "/uscis-processing-times",
    Icon: BuildingsIcon,
    name: "USCIS's own figures",
    line: "Its posted processing times and its quarterly counts by form and office, as USCIS publishes them. They include the approved petitions still waiting for a visa number.",
    cite: "Name USCIS as the source, and PERM Tracker with a link as where you found it.",
  },
  {
    href: "/uscis-receipt-blocks",
    Icon: IdentificationCardIcon,
    name: "USCIS case statuses we check",
    line: `The share of cases approved, from the USCIS receipts we check. ${IOE_NUMBERS} go by receipt month and by block, and ${CENTER_NUMBERS} by blocks of their own.`,
    cite: `Call it PERM Tracker's sample, say whether a share covers ${IOE_NUMBERS} or ${CENTER_NUMBERS}, and give the margin and the date with each share.`,
  },
  {
    href: "/green-card-timelines",
    Icon: UsersThreeIcon,
    name: "Timelines people report",
    line: "How long each green card step took for the cases people shared, as typical times and counts, each person once.",
    cite: "Say the figures are self-reported to PERM Tracker and unchecked, and give the number of cases behind them.",
  },
  {
    href: "/immigration-courts",
    Icon: GavelIcon,
    name: "Immigration court figures",
    line: "Cases waiting, received and decided at every immigration court, how the decisions ended, and each judge's record, counted from the case file the Justice Department publishes each month.",
    cite: "Name EOIR, the Justice Department's immigration courts, as the source of the file and PERM Tracker as who counted it, and give the date of the file.",
  },
];

const link = "font-bold underline decoration-primary decoration-2 underline-offset-2 hover:text-primary";

export default async function PressPage() {
  const [doc, sample] = await Promise.all([
    getEmployerStages().catch(softFail("press/page.getEmployerStages", null)),
    getSampleMeta().catch(softFail("press/page.getSampleMeta", null)),
  ]);
  const held = doc ? heldRanking(doc.employers, 5, 5) : [];
  const onHold = doc ? doc.nationwide[HOLD_STATUS] ?? 0 : 0;
  const rows: BarRow[] = held.map((r) => ({
    key: r.slug ?? r.name,
    label: r.name,
    value: r.byStatus[HOLD_STATUS] ?? 0,
    text: formatInt(r.byStatus[HOLD_STATUS] ?? 0),
    tone: "ink",
  }));
  const credit = pressCreditHtml(SITE_URL);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <div>
          {/* Wide, today's record fills the other half. */}
          <PagePicture name="news" className="lg:hidden" />{" "}
          <h1 className="font-heading text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            Press: data for journalists
          </h1>{" "}
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-soft sm:text-xl">
            Federal immigration records. Quote any figure with credit and a link.
          </p>{" "}
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={`mailto:${PRESS_EMAIL}`}
              className={buttonVariants({ variant: "default", size: "lg" })}
            >
              <EnvelopeSimpleIcon size={20} weight="bold" aria-hidden="true" />
              {PRESS_EMAIL}
            </a>{" "}
            <Link
              href="/open-data"
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <FileCsvIcon size={20} weight="bold" aria-hidden="true" />
              Download the data
            </Link>
          </div>
        </div>{" "}

        {doc && rows.length > 0 ? (
          <figure className="bg-tint p-5 sm:p-6 border-3 shadow-hard border-border">
            <p className="text-sm font-bold text-muted-foreground">
              Today&apos;s record, {longDate(doc.asOf)}
            </p>{" "}
            <p className="mt-2 font-heading text-3xl font-bold tabular-nums sm:text-4xl">
              {formatInt(onHold)} PERM cases on hold
            </p>{" "}
            <p className="mt-1 text-base text-soft">
              {formatShare(doc.pendingTotal ? onHold / doc.pendingTotal : 0)} of the {formatInt(doc.pendingTotal)} DOL has pending. The biggest:
            </p>{" "}
            <BarRows rows={rows} label="PERM cases on hold, by employer" className="mt-5" />
            <figcaption className="mt-5 text-base">
              <IntentLink href="/perm-employers/under-review" className={link}>
                Every employer, and the day DOL moved it
              </IntentLink>
            </figcaption>
          </figure>
        ) : null}
      </div>{" "}

      <section aria-labelledby="press-topics" className="mt-20">
        <h2 id="press-topics" className="font-heading text-2xl font-bold sm:text-3xl">
          What you can report on
        </h2>{" "}
        <ul id="press-topic-list" className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {TOPICS.map((t, i) => (
            <li key={t.href}>
              <IntentLink
                href={t.href}
                className="group block h-full border-input bg-card transition-colors hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring border"
              >
                {t.slug ? (
                  <SiteImage
                    src={pageCardUrl(t.slug)}
                    alt={PAGE_CARD_ALT[t.slug]}
                    width={1200}
                    height={630}
                    sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
                    className="block h-auto w-full border-b-2 border-border"
                    priority={i === 0}
                  />
                ) : (
                  <BoldPicture name="shield" className="aspect-[1200/630] border-b-2 border-border [&_img]:h-full [&_img]:object-contain" />
                )}{" "}
                <span className="block p-4">
                  <span className="block font-heading text-lg font-bold group-hover:underline group-hover:decoration-primary group-hover:decoration-2 group-hover:underline-offset-4">
                    {t.name}
                  </span>{" "}
                  <span className="mt-1 block text-base text-soft">{t.line}</span>
                </span>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>{" "}
        <ListPages listId="press-topic-list" total={TOPICS.length} phonePerPage={4} paramKey="topics" noun="topics" />
      </section>{" "}

      <section aria-labelledby="press-more" className="mt-20">
        <h2 id="press-more" className="font-heading text-2xl font-bold sm:text-3xl">
          USCIS, the courts and people&apos;s reports
        </h2>{" "}
        <p className="mt-3 max-w-2xl text-lg leading-relaxed text-soft">
          The site also carries USCIS&apos;s own figures, our check of USCIS&apos;s case pages and the immigration
          courts&apos; case file. It carries what people report about their own cases too. Each page labels its kind and dates every figure.
        </p>{" "}
        <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
          {MORE_DATA.map((d) => (
            <li key={d.href} className="flex flex-col border-2 border-border bg-card p-5 shadow-hard-sm">
              <div className="flex items-center gap-3 sm:block">
                <d.Icon aria-hidden="true" weight="duotone" className="size-10 shrink-0 text-primary-ink sm:mb-3 sm:size-14" />{" "}
                <h3 className="font-heading text-lg font-bold">{keepWhole(d.name)}</h3>
              </div>{" "}
              <IntentLink href={d.href} className={`${link} inline-flex min-h-11 items-center`}>
                {keepWhole(pageName(d.href) ?? d.name)}
              </IntentLink>{" "}
              <PhoneFold
                phoneOnly
                plain
                title={<span className="py-1 text-base font-semibold underline underline-offset-4">What it has and how to credit it</span>}
              >
                <p className="mt-2 text-base leading-relaxed text-soft">{keepWhole(d.line)}</p>{" "}
                <p className="mt-3 text-base leading-relaxed">
                  <span className="font-bold">To credit it: </span>
                  {keepWhole(d.cite)}
                </p>{" "}
                <div className="mt-3">
                  <CopyButton text={d.cite} />
                </div>
              </PhoneFold>{" "}
            </li>
          ))}
        </ul>{" "}
        <p className="mt-5 text-base">
          <IntentLink href="/open-data#figures" className={`${link} inline-flex min-h-11 items-center`}>
            Every dataset with the date it runs to
          </IntentLink>
        </p>
      </section>{" "}

      <section aria-labelledby="press-sample" className="mt-20">
        <h2 id="press-sample" className="font-heading text-2xl font-bold sm:text-3xl">
          The USCIS receipt sample, for a story
        </h2>{" "}
        <FactRows
          className="mt-4 max-w-3xl"
          rows={[
            { label: "What it adds", body: "USCIS publishes how many cases it decides. Our checks show how far it has got through the cases filed in a given month." },
            ...(sample && sample.cases > 0
              ? [
                  {
                    label: "Size",
                    body: (
                      <>
                        <b className="font-semibold">{formatInt(sample.cases)}</b> cases as of {longDate(sample.as_of)}. {SHARES_COVER}
                      </>
                    ),
                  },
                ]
              : [{ label: "Covers", body: SHARES_COVER }]),
            { label: "Margin", body: "Every share comes with a 95% margin worked out from the cases behind it, so a small group shows a wide one." },
            { label: "How to cite PERM Tracker", body: "Call it PERM Tracker's sample, and give the margin and the date with each share." },
          ]}
        />{" "}
        <p className="mt-3 text-base">
          <IntentLink href="/methodology#uscis-sample" className={`${link} inline-flex min-h-11 items-center`}>
            How the checks work
          </IntentLink>
        </p>
      </section>

      <section aria-labelledby="press-stories" className="mt-20">
        <h2 id="press-stories" className="font-heading text-2xl font-bold sm:text-3xl">
          Stories that used our figures
        </h2>{" "}
        <ul className="mt-4 max-w-3xl divide-y-2 divide-border border-y-2 border-border">
          {[...COVERAGE].sort((x, y) => y.published.localeCompare(x.published)).map((c) => (
            <li key={c.href} className="py-3">
              <p className="text-base text-muted-foreground">
                {c.outlet}, {publishedWords(c)}
                {c.byUs ? ", written by our founders" : null}
              </p>{" "}
              <a href={c.href} target="_blank" rel="noopener noreferrer" className={`${link} inline-flex min-h-11 items-center text-lg`}>
                <span>{keepWhole(c.story)}</span>
              </a>{" "}
            </li>
          ))}
        </ul>
      </section>{" "}

      <section aria-labelledby="press-credit" className="mt-20 grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] [&>*]:min-w-0">
        <div>
          <h2 id="press-credit" className="font-heading text-2xl font-bold sm:text-3xl">
            Credit it like this
          </h2>{" "}
          <p className="mt-3 max-w-md text-lg leading-relaxed text-soft">
            Name PERM Tracker and link the page the figure came from. Every data page has a &ldquo;Cite this page&rdquo;
            line under its sources.
          </p>{" "}
          <div className="mt-5 flex flex-wrap items-start gap-3">
            <code className="block min-w-0 flex-1 whitespace-pre-wrap break-words bg-tint px-3 py-2 font-mono text-sm border-2 border-border">
              {credit}
            </code>{" "}
            <CopyButton text={credit} />
          </div>
        </div>{" "}
        {/* A specimen of the credit in running text: what it looks like in a story. */}
        <div aria-hidden="true" className="bg-tint p-6 sm:p-8 border-3 shadow-hard border-border">
          <div className="h-3 w-24 bg-foreground/80" />
          <div className="mt-4 h-5 w-11/12 bg-foreground" />
          <div className="mt-2 h-5 w-3/4 bg-foreground" />
          <div className="mt-6 space-y-2.5">
            <div className="h-2.5 w-full bg-foreground/15" />
            <div className="h-2.5 w-full bg-foreground/15" />
            <div className="h-2.5 w-5/6 bg-foreground/15" />
          </div>
          <p className="mt-5 font-serif text-lg leading-relaxed text-soft">
            {/* Today's figure, so the specimen shows a real cited line. */}
            {doc && onHold > 0 ? (
              <>
                &hellip; the Labor Department had {formatInt(onHold)} PERM cases on hold on {longDate(doc.asOf)}, according to{" "}
              </>
            ) : (
              <>&hellip; were on hold this week, according to{" "}</>
            )}
            <span className="underline decoration-primary decoration-[3px] underline-offset-4">PERM Tracker</span>, which
            reads the Labor Department&apos;s case records daily.
          </p>
          <div className="mt-5 space-y-2.5">
            <div className="h-2.5 w-full bg-foreground/15" />
            <div className="h-2.5 w-2/3 bg-foreground/15" />
          </div>
        </div>
      </section>{" "}

      <section aria-labelledby="press-sources" className="mt-20">
        <h2 id="press-sources" className="font-heading text-2xl font-bold sm:text-3xl">
          Where the figures come from
        </h2>{" "}
        <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
          {SOURCES.map((s) => (
            <li key={s.name} className="flex items-start gap-4 border-border p-5 border-2 shadow-hard-sm bg-card">
              {s.agency ? (
                <AgencyMark agency={s.agency} />
              ) : (
                <UsersThreeIcon size={40} className="shrink-0 text-primary-text" aria-hidden="true" />
              )}{" "}
              <span>
                <span className="block font-heading text-lg font-bold">{s.name}</span>{" "}
                <span className="mt-1 block text-base text-soft">{keepWhole(s.what)}</span>
              </span>{" "}
            </li>
          ))}
        </ul>{" "}
        <p className="mt-5 text-base">
          <IntentLink href="/methodology" className={`${link} inline-flex min-h-11 items-center sm:min-h-0`}>
            How each figure is built
          </IntentLink>
          <span aria-hidden="true" className="mx-3 text-muted-foreground">
            {" / "}
          </span>
          <IntentLink href="/about" className={`${link} inline-flex min-h-11 items-center sm:min-h-0`}>
            Who runs the site
          </IntentLink>
        </p>
      </section>
    </div>
  );
}
