/**
 * PERM trackers compared: every other site that tracks PERM cases, and the
 * green card sites people weigh beside them, each checked on its own pages,
 * beside this one.
 *
 * The one page that names other trackers (owner's call, Oct 27 2026). Search
 * Console showed people looking for them by name ("perm update tracker",
 * "perm timeline tracker") and meeting this site near the bottom of the first
 * page; this answers what they came to compare. The picture comes first: the
 * marks, then how fresh each site's data was, then each site in a few words,
 * then the case box. Every rival's mark rests on its own words, quoted and
 * linked in the list at the end.
 */

import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";

import { SiteImage } from "@/components/ui/site-image";
import { RivalEvidence } from "@/components/compare/RivalEvidence";
import { FoldCaret } from "@/components/data/Fold";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { MarkIcon } from "@/components/compare/marks";
import { MarkSprite } from "@/components/compare/MarkSprite";
import { TrackerMatrix } from "@/components/compare/TrackerMatrix";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { FinderDock, FinderDockPanel } from "@/components/tools/FinderDock";
import { HOME_SHOTS } from "@/lib/compare/homeShots";
import { APPS_NAME, APPS_PATH, dolFirst } from "@/lib/compare/categories";
import { packRival, ROW_LABELS, shareUrls } from "@/lib/compare/packEvidence";
import { RIVALS } from "@/lib/compare/rivals";
import { checkedPhrase, compareFaq, GROUPS, PERM_TRACKER, readingDays, type Tracker } from "@/lib/compare/trackers";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate as formatLongDate } from "@convex/lib/months";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { daysBetween, easternDay } from "@/lib/time";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";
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

/** The lists after the first one, folded so the first answers come first. The id is where a link opens one. */
const LATER_GROUPS = GROUPS.slice(1).map((g) => ({ ...g, id: g.key === "greenCard" ? "green-card-sites" : `${g.key}-sites` }));

/** Who each site suits, one row a site. */
function FitTable({ trackers }: { trackers: readonly Tracker[] }) {
  return (
    <div className="mt-5 overflow-hidden border-2 border-border">
      <table className="w-full border-collapse text-left text-base">
        <thead className="bg-tint">
          <tr>
            <th scope="col" className="px-4 py-3 font-heading font-bold">Site{" "}</th>
            <th scope="col" className="px-4 py-3 font-heading font-bold">Best for{" "}</th>
            <th scope="col" className="hidden px-4 py-3 font-heading font-bold md:table-cell">Data from{" "}</th>
            <th scope="col" className="hidden px-4 py-3 font-heading font-bold lg:table-cell">Cost{" "}</th>
          </tr>
        </thead>
        <tbody>
          {trackers.map((t) => (
            <tr key={t.slug} className={t.slug === PERM_TRACKER.slug ? "border-t-2 border-border bg-sage" : "border-t border-border/25"}>
              <th scope="row" className="px-4 py-3 align-top font-semibold">
                {t.slug === PERM_TRACKER.slug ? (
                  <>{t.name}{" "}<span className="block text-sm font-normal text-soft">this site</span></>
                ) : (
                  <Link href={`/compare/${t.slug}`} prefetch={false} className="link -my-3 inline-flex min-h-11 items-center">
                    {t.name}
                  </Link>
                )}{" "}
              </th>
              <td className="px-4 py-3 align-top">{keepWhole(t.bestFor)}{" "}</td>
              <td className="hidden px-4 py-3 align-top text-soft md:table-cell">{keepWhole(t.dataFrom)}{" "}</td>
              <td className="hidden px-4 py-3 align-top text-soft lg:table-cell">{keepWhole(t.price)}{" "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A site's strengths, less any its "does that we don't" list already says (it opens with the same words). */
function ownStrengths(t: Tracker): string[] {
  return t.strengths.filter((s) => !t.beatsUs.some((b) => b.startsWith(s.slice(0, 25))));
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

/**
 * Which sites were read on which day, in words, for the pictures' caption:
 * "October 27, 2026 for PERM Update, ...; October 28, 2026 for H1BGrader, ...".
 * One day reads simply as that day.
 */
/** The days the homepage pictures were taken, each with its sites: a picture's own day, not its marks'. */
function shotDays(rivals: readonly Tracker[]): string {
  const shown = rivals.filter((t) => HOME_SHOTS[t.slug]);
  const dayOf = (t: Tracker) => HOME_SHOTS[t.slug]!.captured;
  const days = [...new Set(shown.map(dayOf))].sort();
  if (days.length === 1) return formatLongDate(days[0]!) ?? days[0]!;
  return days
    .map((d) => {
      const names = shown.filter((t) => dayOf(t) === d).map((t) => t.name);
      const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
      return `${formatLongDate(d) ?? d} for ${list}`;
    })
    .join("; ");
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
  const faq = compareFaq(trackers);
  const faqSchema = getFAQPageSchema(faq);
  return (
    // Wider than most pages: the grid is the page's picture, and every site needs its column.
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <JsonLdScript schema={faqSchema} />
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
            <Link href={APPS_PATH} className="link inline-flex min-h-11 items-center font-semibold">
              {keepWhole(APPS_NAME)}
            </Link>
          </p>{" "}
        </div>{" "}
        <div className="object p-5 sm:p-6">
          <p className="font-heading text-lg font-bold">Check your case here</p>{" "}
          <UniversalCaseBox className="mt-2" source="compare-top" boxed />
        </div>
      </header>{" "}
      <FinderDockPanel className="mt-6" />
      </FinderDock>{" "}
      {/* Who made the page and how each mark is backed: right under the answer and the box, never above them. */}
      <p className="mt-6 max-w-3xl text-base leading-relaxed text-soft">
        Each tracks PERM cases or the green card steps around them, and the table says who each one suits. PERM
        Tracker made this page, picked its questions and is one of the sites on it.
      </p>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        Every mark on another
        site rests on that site&apos;s own page, quoted at the end, as read on {checked}. Where another site does
        something we don&apos;t, its entry says so.
      </p>{" "}
      <section aria-labelledby="fit" className="mt-12">
        <h2 id="fit" className="font-heading text-2xl font-bold">
          Who each one suits
        </h2>{" "}
        <FitTable trackers={dolFirst(trackers).filter((t) => t.group === GROUPS[0].key)} />
        {LATER_GROUPS.map((g) => {
          const later = dolFirst(trackers).filter((t) => t.group === g.key);
          if (!later.length) return null;
          return (
            <details key={g.key} id={`${g.id}-answers`} className="group/fold mt-4 scroll-mt-24">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-2 [&::-webkit-details-marker]:hidden">
                <h3 className="font-heading text-lg font-bold">
                  {keepWhole(g.label)}: who each one suits ({later.length})
                </h3>{" "}
                <FoldCaret />
              </summary>{" "}
              <FitTable trackers={later} />
            </details>
          );
        })}
      </section>{" "}
      <section aria-labelledby="grid" className="mt-14">
        <h2 id="grid" className="font-heading text-2xl font-bold">
          Side by side
        </h2>{" "}
        <div className="mt-5">
          <TrackerMatrix rows={ROW_LABELS} trackers={packed} groups={GROUPS} />
        </div>
      </section>{" "}
      {fresh.length > 1 ? (
        <section aria-labelledby="fresh" className="mt-14">
          <h2 id="fresh" className="font-heading text-2xl font-bold">
            How old each site&apos;s newest data was
          </h2>{" "}
          <p className="mt-2 text-base text-soft">
            On the day each was read, by each site&apos;s own date stamp. Shorter is fresher.
          </p>{" "}
          <BarRows rows={fresh} label="How old each site's newest data was" className="mt-6" inline />
        </section>
      ) : null}{" "}
      <section aria-labelledby="each" className="mt-14">
        <OpenOnHash />
        <h2 id="each" className="font-heading text-2xl font-bold">
          Each site
        </h2>{" "}
        {/* One site a row, its picture beside its words once opened: every entry the same shape, so no
            card sits alone on a row (owner, Oct 29 2026: the three-across cards left one
            card by itself and ran to uneven heights). */}
        {GROUPS.map((g) => {
          const rivals = RIVALS.filter((t) => t.group === g.key);
          if (!rivals.length) return null;
          const later = LATER_GROUPS.find((l) => l.key === g.key);
          const list = (
              <ul aria-label={g.label} className="mt-4 space-y-6">
                {rivals.map((t) => {
                  const shot = HOME_SHOTS[t.slug];
                  return (
                    <li key={t.slug} className="min-w-0">
                      {/* Shut until asked: what tells the sites apart stays on the face, the rest opens. The id sits
                          on the fold, so a link from the table above opens it (OpenOnHash). */}
                      <details id={`site-${t.slug}`} className="object group/fold scroll-mt-24">
                        <summary className="flex cursor-pointer list-none items-start justify-between gap-4 p-5 sm:p-6 [&::-webkit-details-marker]:hidden">
                          <span className="min-w-0">
                            <span className="block font-heading text-xl font-bold">{t.name}</span>{" "}
                            <span className="mt-1 block text-base">
                              <span className="font-semibold">Best for:</span> {keepWhole(t.bestFor)}{" "}
                            </span>{" "}
                            <span className="mt-2 inline-block bg-tint px-2.5 py-1 text-sm font-semibold">{keepWhole(t.price)}</span>
                          </span>{" "}
                          <FoldCaret className="mt-1" />
                        </summary>{" "}
                        <div className="grid grid-cols-1 border-t-2 border-foreground md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] [&>*]:min-w-0">
                          {shot ? (
                            <a
                              href={t.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${t.name}'s homepage (opens in a new tab)`}
                              className="block border-b-2 border-foreground md:border-b-0 md:border-r-2"
                            >
                              <SiteImage
                                src={shot.src}
                                width={shot.width}
                                height={shot.height}
                                alt={shot.alt}
                                sizes="(min-width: 768px) 320px, 100vw"
                                className="block aspect-[16/10] h-auto w-full object-cover object-left-top md:aspect-auto md:h-full"
                              />
                            </a>
                          ) : null}{" "}
                          <div className="flex flex-col gap-4 p-5 sm:p-6">
                            <p className="text-sm text-soft">
                              {t.url.replace(/^https?:\/\//, "")}
                              {t.operator ? <>, run by {t.operator}</> : null}. We read it on {formatLongDate(t.checkedOn) ?? t.checkedOn}.{" "}
                            </p>{" "}
                            <div className={t.beatsUs.length ? "grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0" : undefined}>
                              {t.strengths.length ? (
                                <div>
                                  <p className="text-sm font-semibold text-soft">What it does well</p>{" "}
                                  <ul className="mt-2 space-y-2 text-base">
                                    {ownStrengths(t).map((s) => (
                                      <li key={s} className="flex items-start gap-2.5">
                                        <MarkIcon mark="yes" className="mt-0.5 size-5 shrink-0 [&_svg]:size-3" />
                                        <span>{keepWhole(s)}{" "}</span>{" "}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}{" "}
                              {t.beatsUs.length ? (
                                <div className="border-l-4 border-chart-blue pl-4">
                                  <p className="text-sm font-semibold text-soft">What it does that we don&apos;t</p>{" "}
                                  <ul className="mt-2 space-y-2 text-base">
                                    {t.beatsUs.map((s) => (
                                      <li key={s}>{keepWhole(s)}{" "}</li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
          );
          return later ? (
            <details key={g.key} id={later.id} className="group/group mt-8 scroll-mt-24">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-2 [&::-webkit-details-marker]:hidden">
                <h3 className="font-heading text-lg font-bold">
                  {keepWhole(g.label)} ({rivals.length})
                </h3>{" "}
                <CaretDownIcon weight="bold" aria-hidden="true" className="size-5 shrink-0 text-muted-foreground group-open/group:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
              </summary>{" "}
              {list}
            </details>
          ) : (
            <Fragment key={g.key}>
              <h3 className="mt-8 font-heading text-lg font-bold">
                {keepWhole(g.label)}{" "}
              </h3>{" "}
              {list}
            </Fragment>
          );
        })}
        <p className="mt-4 text-sm text-soft">
          Each site&apos;s homepage as it opened on the day the picture was taken: {shotDays(RIVALS)}.
        </p>
      </section>{" "}
      <section aria-labelledby="faq" className="mt-14">
        <h2 id="faq" className="font-heading text-2xl font-bold">
          Choosing a tracker
        </h2>{" "}
        <FaqList items={faq} openFirst={false} />
      </section>{" "}
      <section
        aria-labelledby="check"
        className="object mt-14 grid grid-cols-1 gap-4 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center lg:gap-10 [&>*]:min-w-0"
      >
        <div>
          <h2 id="check" className="font-heading text-xl font-bold">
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
          <h2 className="inline font-heading text-xl font-bold">What each mark rests on</h2>
          {" "}
          <FoldCaret />
        </summary>{" "}
        <RivalEvidence rows={ROW_LABELS} rivals={packed.filter((t) => t.slug !== PERM_TRACKER.slug)} urls={urls} />
      </details>{" "}
      <p className="mt-10 max-w-3xl text-sm text-soft">
        Something here wrong or out of date?{" "}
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
