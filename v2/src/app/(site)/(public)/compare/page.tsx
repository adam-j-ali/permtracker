/**
 * PERM trackers compared: every other site that tracks PERM cases, and the
 * green card sites people weigh beside them, each checked on its own pages,
 * beside this one.
 *
 * The one page that names other trackers (owner's call, Oct 27 2026). Search
 * Console showed people looking for them by name ("perm update tracker",
 * "perm timeline tracker") and meeting this site near the bottom of the first
 * page; this answers what they came to compare. Pictures come first: a tile for
 * each thing a site can do, with how many do it, and a card a site with its own
 * homepage on it; then the grid of marks, how fresh each site's data was, and
 * every site in one table. What a site does well, and does that this one
 * doesn't, is on its own page. Every rival's mark rests on its own words, quoted
 * and linked in the list at the end.
 */

import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { TrackerFinder } from "@/components/compare/TrackerFinder";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SectionFold } from "@/components/ui/section-fold";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { RivalEvidence } from "@/components/compare/RivalEvidence";
import { FoldCaret } from "@/components/data/Fold";
import { MarkSprite } from "@/components/compare/MarkSprite";
import { TrackerMatrix } from "@/components/compare/TrackerMatrix";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { FinderDock, FinderDockPanel } from "@/components/tools/FinderDock";
import { APPS_NAME, APPS_PATH, dolFirst, siteCards } from "@/lib/compare/categories";
import { SITE_PICKS } from "@/lib/compare/finder";
import { packRival, ROW_LABELS, shareUrls } from "@/lib/compare/packEvidence";
import { RIVALS } from "@/lib/compare/rivals";
import { checkedPhrase, compareFaq, GROUPS, PERM_TRACKER, readingDays, type Tracker } from "@/lib/compare/trackers";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate as formatLongDate } from "@convex/lib/months";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { daysBetween, easternDay } from "@/lib/time";
import { SITE_URL } from "@/lib/constants/site";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

const TITLE = "PERM Trackers Compared: PERM Update, PERM Timeline and More";
const DESCRIPTION =
  "PERM case trackers and green card sites, each checked on its own pages: who each suits, the source and age of its data, and what it costs.";

export const metadata: Metadata = withSocialCard(
  {
    // The rivals people search by name, with no brand suffix (it would push past 60).
    title: { absolute: "PERM Trackers Compared: PERM Update, PERM Timeline and More" },
    description: DESCRIPTION,
    alternates: { canonical: "/compare" },
    openGraph: { ...openGraphBase, title: TITLE, description: DESCRIPTION, url: "/compare" },
  },
  "compare",
);

// A day, not static: our own freshness bar is measured from the sweep's record
// at render, where every other site's is the day its stamp was read.
export const revalidate = 86400;

/** Every day a rival's marks were read, a question added later included, in words ("October 27 and 28, 2026"). */
const checked = checkedPhrase(readingDays(RIVALS));

/** Every site in words, one row a site: the whole list for a reader or a machine that wants all of it. */
function FitTable({ trackers }: { trackers: readonly Tracker[] }) {
  return (
    <ScrollBox label="Who each site suits, its data and its cost" className="mt-3 border-2 border-border">
      <table className="w-full sm:min-w-[56rem] border-collapse text-left text-base">
        <thead className="bg-tint">
          <tr>
            <th scope="col" className="left-0 w-36 bg-tint sm:sticky px-3 py-3 font-heading font-bold sm:w-52">Site{" "}</th>
            <th scope="col" className="px-3 py-3 font-heading font-bold max-sm:hidden">Best for{" "}</th>
            <th scope="col" className="px-3 py-3 font-heading font-bold max-sm:hidden">Data from{" "}</th>
            <th scope="col" className="px-3 py-3 font-heading font-bold max-sm:hidden">Cost{" "}</th>
          </tr>
        </thead>
        <tbody>
          {trackers.map((t) => (
            <tr key={t.slug} className="border-t border-border/25">
              <th scope="row" className="left-0 border-border bg-card px-3 py-2 align-top font-bold sm:sticky sm:border-r-2">
                {t.slug === PERM_TRACKER.slug ? (
                  <span className="inline-flex min-h-11 items-center">{t.name}</span>
                ) : (
                  <IntentLink href={`/compare/${t.slug}`} prefetch={false} className="link inline-flex min-h-11 items-center">
                    {t.name}
                  </IntentLink>
                )}{" "}
                <FoldedFigures
                  className="pb-2"
                  items={[
                    { key: "fit", label: "Best for", value: t.bestFor },
                    { key: "data", label: "Data from", value: t.dataFrom },
                    { key: "cost", label: "Cost", value: t.price },
                  ]}
                />
              </th>
              <td className="px-3 py-4 align-top max-sm:hidden">{keepWhole(t.bestFor)}{" "}</td>
              <td className="px-3 py-4 align-top max-sm:hidden">{keepWhole(t.dataFrom)}{" "}</td>
              <td className="px-3 py-4 align-top max-sm:hidden">{keepWhole(t.price)}{" "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}

function freshnessRows(trackers: readonly Tracker[]): BarRow[] {
  return trackers
    .filter((t) => t.newestData.day || t.slug === PERM_TRACKER.slug)
    .map((t) => {
      // Measured against the day the site was read, not today: a site read a day later
      // isn't a day staler.
      const age = t.newestData.day ? Math.max(0, daysBetween(t.newestData.day, t.checkedOn)) : 0;
      return {
        key: t.slug,
        label: t.name,
        sub: t.newestData.note ?? (t.newestData.day ? `Newest data shown: ${formatLongDate(t.newestData.day)}` : undefined),
        value: age,
        // Ours has no day only when the sweep's record couldn't be read: say so, never "Same day".
        text: !t.newestData.day ? "Not read" : age === 0 ? "Same day" : age === 1 ? "1 day" : `${age} days`,
        tone: t.slug === PERM_TRACKER.slug ? ("primary" as const) : ("blue" as const),
      };
    })
    .sort((a, b) => (a.value ?? 0) - (b.value ?? 0));
}

/** Our column as of this render: the day our sweep last finished against today, when its record can be read. */
async function ourselfNow(): Promise<Tracker> {
  const sweep = await getSweepCoverage();
  if (!sweep) return PERM_TRACKER;
  return {
    ...PERM_TRACKER,
    checkedOn: easternDay(new Date()),
    newestData: { ...PERM_TRACKER.newestData, day: easternDay(sweep.checkedAt) },
  };
}

export default async function ComparePage() {
  const trackers: Tracker[] = [await ourselfNow(), ...RIVALS];
  // One packed copy for the grid and the evidence list: the same objects, so the page's data carries them once.
  const { rivals: packed, urls } = shareUrls(trackers.map(packRival));
  const fresh = freshnessRows(trackers);
  const cards = siteCards("/perm-case-status");
  const faq = compareFaq(trackers);
  const faqSchema = getFAQPageSchema(faq);
  return (
    // Wider than most pages: the grid is the page's picture, and every site needs its column.
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <JsonLdScript schema={faqSchema} />
      <JsonLdScript
        schema={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "PERM trackers and green card sites",
          numberOfItems: cards.length,
          itemListElement: cards.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, url: `${SITE_URL}${c.href}` })),
        }}
      />
      {/* Each mark's icon, once: every mark on the page points to it. */}
      <MarkSprite />
      {/* The side box's finder opens in the dock's panel, under both columns, at the page's width. */}
      <FinderDock>
      <header className="grid grid-cols-1 gap-6 lg:gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-end [&>*]:min-w-0">
        <div>
          <PagePicture name="scales" />{" "}
          <h1 className={PAGE_TITLE}>PERM trackers compared</h1>{" "}
          {/* The answer first (Google: say which suits which use; Ahrefs: never crown yourself). */}
          <p className="mt-4 text-lg leading-relaxed">
            The {trackers.length} here differ most in where their data comes from and which programs they cover. The ones
            for PERM come first.
          </p>{" "}
          <p className="mt-2">
            <IntentLink href={APPS_PATH} className="link inline-flex min-h-11 items-center font-semibold">
              {keepWhole(APPS_NAME)}
            </IntentLink>
          </p>{" "}
        </div>{" "}
        <div className="object p-5 sm:p-6">
          <p className="font-heading text-lg font-bold">Check your case here</p>{" "}
          <UniversalCaseBox className="mt-2" source="compare-top" boxed />
        </div>
      </header>{" "}
      <FinderDockPanel className="mt-6" />
      </FinderDock>{" "}
      <section aria-labelledby="fit" className="mt-10 sm:mt-12">
        <h2 id="fit" className={SECTION_TITLE}>
          Who each one suits
        </h2>{" "}
        <div className="mt-1">
          <SearchParamsBoundary>
            <TrackerFinder rows={cards} picks={SITE_PICKS} noun="sites" />
          </SearchParamsBoundary>
        </div>
      </section>{" "}
      <section aria-labelledby="grid" className="mt-14">
        <h2 id="grid" className={SECTION_TITLE}>
          Side by side
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          PERM Tracker made this page, picked its questions and is one of the sites on it. Every mark on another site rests
          on that site&apos;s own page, quoted at the end, as read on {checked}.
        </p>{" "}
        <div className="mt-5">
          <TrackerMatrix rows={ROW_LABELS} trackers={packed} groups={GROUPS} />
        </div>
      </section>{" "}
      {fresh.length > 1 ? (
        <section aria-labelledby="fresh" className="mt-14">
          <PhoneFold
            row
            title={
              <h2 id="fresh" className={CARD_TITLE}>
                How old each site&apos;s newest data was
              </h2>
            }
          >
            <p className="mt-2 text-base text-soft">
              On the day each was read, by each site&apos;s own date stamp. Shorter is fresher.
            </p>{" "}
            <BarRows rows={fresh} label="How old each site's newest data was" className="mt-6" inline />
          </PhoneFold>
        </section>
      ) : null}{" "}
      <section aria-labelledby="each" className="mt-14">
        {/* The same sites as above, row by row, so it waits behind its title. */}
        <SectionFold foldOnWide headingClass={CARD_TITLE} headingId="each" title="Every site in one table" line={`${trackers.length} sites, each with who it's for, its data and its cost.`}>
          {GROUPS.map((g) => (
            <Fragment key={g.key}>
              <h3 className="mt-6 font-heading text-lg font-bold">{keepWhole(g.label)}</h3>{" "}
              <FitTable trackers={dolFirst(trackers).filter((t) => t.group === g.key)} />
            </Fragment>
          ))}
          <p className="mt-4 text-sm text-soft">
            Each picture is the site&apos;s own homepage as it opened. Its page here gives the day.
          </p>
        </SectionFold>
      </section>{" "}
      <section aria-labelledby="faq" className="mt-14">
        <h2 id="faq" className={SECTION_TITLE}>
          Choosing a tracker
        </h2>{" "}
        <FaqList items={faq} openFirst={false} />
      </section>{" "}
      <section
        aria-labelledby="check"
        className="object mt-14 grid grid-cols-1 gap-4 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center lg:gap-10 [&>*]:min-w-0"
      >
        <div>
          <h2 id="check" className={CARD_TITLE}>
            Check your case here
          </h2>{" "}
          <p className="mt-2 text-base text-soft">
            Straight from DOL&apos;s case-status service, with an email when it changes. Free, and no account needed.
          </p>
        </div>{" "}
        <UniversalCaseBox source="compare" flatFinder />
      </section>{" "}
      <details className="group/fold mt-14 border-t-2 border-border pt-6">
        <summary className="cursor-pointer py-2 flex items-center gap-1.5">
          <h2 className={`inline ${CARD_TITLE}`}>What each mark rests on</h2>
          {" "}
          <FoldCaret />
        </summary>{" "}
        <RivalEvidence rows={ROW_LABELS} rivals={packed.filter((t) => t.slug !== PERM_TRACKER.slug)} urls={urls} />
      </details>{" "}
      <p className="mt-10 max-w-3xl text-sm text-soft">
        Something here out of date?{" "}
        <Link href="/contact" className="link">
          Tell us
        </Link>{" "}
        and we&apos;ll check it and correct it. Corrections are listed on the{" "}
        <Link href="/changelog/corrections" className="link">
          corrections page
        </Link>
        .
      </p>
    </div>
  );
}
