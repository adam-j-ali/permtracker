/**
 * One tracker beside this one, for the person who saw its name and typed "is it on Android", "is it free" or "a free
 * alternative". The answer and the case box come first, then what each does that the other doesn't, then every mark
 * with its source.
 *
 * It lives under /compare, the one place this site names other trackers, and says nothing the grid there doesn't: the
 * marks, notes and quotes are the same records (src/lib/compare/rivals.ts), the store links are phones.ts's.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";

import { AndroidLogoIcon, AppleLogoIcon, BrowserIcon } from "@phosphor-icons/react/ssr";

import { QuestionIcon } from "@/components/compare/questionIcons";
import { SiteFace } from "@/components/compare/SiteFace";
import { MarkIcon, MARK_WORD } from "@/components/compare/marks";
import { MarkSprite } from "@/components/compare/MarkSprite";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { FaqList } from "@/components/tools/FaqList";
import { FinderDock, FinderDockPanel } from "@/components/tools/FinderDock";
import { keepWhole } from "@/components/ui/keep-whole";
import { alternativeAnswer, alternativeDescription, alternativeFaq, alternativeTitle, oursAlone, ownStrengths, pairRows } from "@/lib/compare/alternative";
import { APPS_NAME, APPS_PATH, COMPARE_NAME, coversDol, nearest } from "@/lib/compare/categories";
import { HOME_SHOTS, OWN_SHOT } from "@/lib/compare/homeShots";
import { STORES_READ, storesOf } from "@/lib/compare/phones";
import { RIVALS } from "@/lib/compare/rivals";
import { PERM_TRACKER, type RowKey } from "@/lib/compare/trackers";
import { cn } from "@/lib/utils";
import { breadcrumbSchema } from "@/lib/breadcrumbs";
import { SITE_URL } from "@/lib/constants/site";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";
import { PhoneFold } from "@/components/ui/phone-fold";

export const dynamicParams = false;

function trailSchema(slug: string, name: string, app: boolean) {
  const base = breadcrumbSchema("/compare");
  const extra = [...(app ? [{ name: APPS_NAME, path: APPS_PATH }] : []), { name, path: `/compare/${slug}` }];
  const start = base.itemListElement.length;
  return {
    ...base,
    itemListElement: [
      ...base.itemListElement,
      ...extra.map((e, i) => ({ "@type": "ListItem" as const, position: start + i + 1, name: e.name, item: `${SITE_URL}${e.path}` })),
    ],
  };
}

export function generateStaticParams() {
  return RIVALS.map((t) => ({ tracker: t.slug }));
}

const IPHONE = { word: "iPhone app", Glyph: AppleLogoIcon };
const ANDROID = { word: "Android app", Glyph: AndroidLogoIcon };
const BROWSER = [{ word: "Any browser", Glyph: BrowserIcon }];

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const find = (slug: string) => RIVALS.find((t) => t.slug === slug);

export async function generateMetadata({ params }: { params: Promise<{ tracker: string }> }): Promise<Metadata> {
  const t = find((await params).tracker);
  if (!t) notFound();
  const title = alternativeTitle(t);
  const description = alternativeDescription(t);
  const url = `/compare/${t.slug}`;
  return withSocialCard({ title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { ...openGraphBase, title, description, url } }, "compare");
}

/** A list of what one side has. Each note stays shut behind its line; `wide` sets the lines in columns, for a list with the row to itself. */
function Points({ title, items, mine, wide }: { title: string; items: { key: string; row?: RowKey; text: string; note?: string }[]; mine?: boolean; wide?: boolean }) {
  return (
    <div className={cn("object bg-card p-4 sm:p-6", mine && "object-mine")}>
      <h2 className={CARD_TITLE}>{title}</h2>{" "}
      <ul className={cn("mt-3 grid grid-cols-1 items-start gap-x-6 gap-y-1.5 text-base [&>*]:min-w-0", wide && "sm:grid-cols-2 lg:grid-cols-3")}>
        {items.map((i) =>
          // One of ours with more to say opens on a tap: a note under every line was a wall of words, and the table
          // below prints each one again.
          i.row && i.note ? (
            <li key={i.key}>
              <PhoneFold
                plain
                shutOn="both"
                title={
                  <span className="flex items-center gap-3 py-1 font-semibold">
                    <QuestionIcon row={i.row} />
                    <span className="min-w-0">{keepWhole(i.text)}{" "}</span>
                  </span>
                }
              >
                <p className="pb-2 pl-12 text-base leading-snug text-soft">{keepWhole(i.note)}</p>
              </PhoneFold>{" "}
            </li>
          ) : (
            <li key={i.key} className="flex min-h-11 items-center gap-3 sm:min-h-0">
              {i.row ? <QuestionIcon row={i.row} /> : <MarkIcon mark="yes" className="size-5 shrink-0 [&_svg]:size-3" />}{" "}
              <span className={cn("min-w-0", i.row && "font-semibold")}>{keepWhole(i.text)}{" "}</span>{" "}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

export default async function TrackerAlternativePage({ params }: { params: Promise<{ tracker: string }> }) {
  const t = find((await params).tracker);
  if (!t) notFound();
  const rows = pairRows(t);
  const alone = oursAlone(rows);
  const strengths = ownStrengths(t);
  const faq = alternativeFaq(t);
  const stores = storesOf(t.slug);
  const shot = HOME_SHOTS[t.slug];
  const readOn = longDate(t.checkedOn) ?? t.checkedOn;
  // The comparisons this one belongs to, and the three used most like it.
  const near = nearest(t);
  const homes = [
    ...(t.apps ? [{ href: APPS_PATH, name: APPS_NAME }] : []),
    ...(!t.apps || coversDol(t) ? [{ href: "/compare", name: COMPARE_NAME }] : []),
  ];
  const facts: { label: string; theirs: React.ReactNode; ours: string }[] = [
    { label: "Cost", theirs: keepWhole(t.price), ours: PERM_TRACKER.price },
    { label: "Data from", theirs: keepWhole(t.dataFrom), ours: PERM_TRACKER.dataFrom },
    ...(t.operator ? [{ label: "Run by", theirs: keepWhole(upperFirst(t.operator)), ours: upperFirst(PERM_TRACKER.operator ?? "") }] : []),
    { label: "Best for", theirs: keepWhole(t.bestFor), ours: PERM_TRACKER.bestFor },
  ];
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <JsonLdScript schema={getFAQPageSchema(faq.map((f) => ({ question: f.q, answer: f.a })))} />
      {/* The trail through its comparison: the bar's own list stops at /compare, so the page emits the whole one. */}
      <JsonLdScript schema={trailSchema(t.slug, t.name, t.apps !== undefined)} />
      <MarkSprite />
      <FinderDock>
        <header className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-end lg:gap-8 [&>*]:min-w-0">
          <div>
            <PagePicture name={t.apps ? "phones" : "scales"} />{" "}
            <h1 className={PAGE_TITLE}>{t.name} alternative</h1>{" "}
            <p className="mt-4 text-lg leading-relaxed">{keepWhole(alternativeAnswer(t))}</p>
            {t.here ? (
              <ul className="mt-2 flex flex-wrap gap-x-5 text-base">
                {t.here.map((p) => (
                  <li key={p.href}>
                    <IntentLink href={p.href} className="link inline-flex min-h-11 items-center font-semibold">
                      {keepWhole(p.label)}
                    </IntentLink>{" "}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>{" "}
          <div className="object p-5 sm:p-6">
            <p className="font-heading text-lg font-bold">Check your case here</p>{" "}
            <UniversalCaseBox className="mt-2" source="compare-tracker" boxed />
          </div>
        </header>{" "}
        <FinderDockPanel className="mt-6" />
      </FinderDock>{" "}
      <section aria-labelledby="short" className="mt-10">
        <h2 id="short" className={SECTION_TITLE}>
          The two at a glance
        </h2>{" "}
        {/* Side by side at every width: each with the first screen of its own site. */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-5 [&>*]:min-w-0">
          {[
            { name: t.name, mine: false, face: shot },
            { name: PERM_TRACKER.name, mine: true, face: OWN_SHOT },
          ].map(({ name, mine, face }) => (
            <div key={name} className={cn("object flex flex-col bg-card", mine && "object-mine")}>
              <div className="aspect-video border-b-2 border-foreground">
                <SiteFace src={face?.src} eager sizes="(min-width: 1152px) 540px, 50vw" />
              </div>{" "}
              <div className="flex grow flex-col p-3 sm:p-6">
                <h3 className="font-heading text-base font-bold leading-tight sm:text-xl">{name}</h3>{" "}
                <ul aria-label={`${name} works on`} className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold sm:text-base">
                  {(mine || !stores ? BROWSER : stores.android ? [IPHONE, ANDROID] : [IPHONE]).map(({ word, Glyph }) => (
                    <li key={word} className="inline-flex items-center gap-1.5">
                      <Glyph weight="fill" aria-hidden="true" className="size-5" /> {word}{" "}
                    </li>
                  ))}
                </ul>{" "}
                <dl className="mt-3 space-y-3 text-sm leading-snug sm:text-base">
                  {facts.map((f) => (
                    <div key={f.label}>
                      <dt className="font-semibold text-soft">{f.label}</dt>{" "}
                      <dd>{mine ? keepWhole(f.ours) : f.theirs}</dd>{" "}
                    </div>
                  ))}
                </dl>{" "}
                <p className="mt-auto flex flex-wrap gap-x-5 pt-3 text-base">
                  {mine ? (
                    <IntentLink href="/app" className="link inline-flex min-h-11 items-center">
                      Add it to your home screen
                    </IntentLink>
                  ) : (
                    <>
                      <a href={t.url} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex min-h-11 items-center">
                        Its {stores && t.url === stores.ios ? "App Store page" : "site"}
                      </a>{" "}
                      {stores?.ios && stores.ios !== t.url ? (
                        <a href={stores.ios} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex min-h-11 items-center">
                          App Store
                        </a>
                      ) : null}{" "}
                      {stores?.android ? (
                        <a href={stores.android} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex min-h-11 items-center">
                          Google Play
                        </a>
                      ) : null}
                    </>
                  )}
                </p>
              </div>
            </div>
          ))}
        </div>{" "}
        {shot ? (
          <p className="mt-3 text-sm text-soft">
            {t.name} as it opened on {longDate(shot.captured) ?? shot.captured}.
          </p>
        ) : null}
      </section>{" "}
      {strengths.length ? (
        <section aria-labelledby="well" className="mt-10">
          <h2 id="well" className={SECTION_TITLE}>
            What {t.name} does well
          </h2>{" "}
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 [&>*]:min-w-0">
            {strengths.map((s) => (
              <li key={s} className="flex items-start gap-3 border-2 border-border bg-card p-3 text-base sm:p-4">
                <MarkIcon mark="yes" className="mt-0.5 size-5 shrink-0 [&_svg]:size-3" />
                <span className="min-w-0">{keepWhole(s)}{" "}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}{" "}
      <section aria-label="What each does that the other doesn't" className={`mt-10 grid grid-cols-1 items-start gap-5 [&>*]:min-w-0 ${t.beatsUs.length && alone.length ? "md:grid-cols-2" : ""}`}>
        {t.beatsUs.length ? <Points title={`What ${t.name} has that we don't`} items={t.beatsUs.map((b) => ({ key: b, text: b }))} /> : null}{" "}
        {alone.length ? <Points mine wide={!t.beatsUs.length} title={`What we have that ${t.name} doesn't`} items={alone.map((r) => ({ key: r.key, row: r.key, text: r.label, note: r.ours.note }))} /> : null}
      </section>{" "}
      <section aria-labelledby="every" className="mt-14">
        <h2 id="every" className={SECTION_TITLE}>
          Every question, side by side
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base text-soft">
          Each mark on {t.name} comes from its own pages, read on {readOn} and linked. PERM Tracker made this page and isn&apos;t
          affiliated with {t.name}.
        </p>{" "}
        <div className="mt-5 border-2 border-border">
          <table className="w-full border-collapse text-left text-base sm:table-fixed">
            <thead className="bg-tint">
              <tr>
                <th scope="col" className="px-3 py-3 font-heading text-sm font-bold sm:px-4 sm:text-base md:w-[34%]">Question{" "}</th>
                <th scope="col" className="w-20 px-1 py-3 text-center font-heading text-sm font-bold leading-tight sm:w-auto sm:px-4 sm:text-left sm:text-base">{t.name}{" "}</th>
                <th scope="col" className="w-20 px-1 py-3 text-center font-heading text-sm font-bold leading-tight sm:w-auto sm:px-4 sm:text-left sm:text-base">PERM Tracker{" "}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-border/25">
                  <th scope="row" className="px-3 py-2.5 font-semibold sm:px-4 sm:py-3 sm:align-top">
                    <span className="flex items-center gap-3">
                      <QuestionIcon row={r.key} className="max-[359px]:hidden" />
                      <span className="min-w-0 text-sm leading-snug sm:text-base">{keepWhole(r.label)}{" "}</span>
                    </span>{" "}
                  </th>
                  {/* On a phone the mark alone, and on theirs the mark is the way to its source; from 640px up its word, its note and the link. */}
                  <td className="px-1 py-1 text-center sm:px-4 sm:py-3 sm:text-left sm:align-top">
                    {r.theirs.url ? (
                      <a href={r.theirs.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex size-11 items-center justify-center sm:hidden">
                        <MarkIcon mark={r.theirs.mark} className="size-7 [&_svg]:size-4" />
                        <span className="sr-only">
                          {MARK_WORD[r.theirs.mark]}, source for {r.label}
                        </span>
                      </a>
                    ) : (
                      <span className="inline-flex size-11 items-center justify-center sm:hidden">
                        <MarkIcon mark={r.theirs.mark} className="size-7 [&_svg]:size-4" />
                        <span className="sr-only">{MARK_WORD[r.theirs.mark]}{" "}</span>
                      </span>
                    )}{" "}
                    <span className="hidden sm:block">
                      <span className="flex items-center gap-2 font-semibold">
                        <MarkIcon mark={r.theirs.mark} className="size-5 shrink-0 [&_svg]:size-3" /> {MARK_WORD[r.theirs.mark]}{" "}
                      </span>{" "}
                      {r.theirs.note ? <span className="mt-1 block text-soft">{keepWhole(r.theirs.note)}</span> : null}{" "}
                      {r.theirs.url ? (
                        <a href={r.theirs.url} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex min-h-11 items-center">
                          Source<span className="sr-only"> for {r.label}</span>
                        </a>
                      ) : null}
                    </span>{" "}
                  </td>
                  <td className="px-1 py-1 text-center sm:px-4 sm:py-3 sm:text-left sm:align-top">
                    <span className="inline-flex size-11 items-center justify-center sm:hidden">
                      <MarkIcon mark={r.ours.mark} className="size-7 [&_svg]:size-4" />
                      <span className="sr-only">{MARK_WORD[r.ours.mark]}{" "}</span>
                    </span>{" "}
                    <span className="hidden sm:block">
                      <span className="flex items-center gap-2 font-semibold">
                        <MarkIcon mark={r.ours.mark} className="size-5 shrink-0 [&_svg]:size-3" /> {MARK_WORD[r.ours.mark]}{" "}
                      </span>{" "}
                      {r.ours.note ? <span className="mt-1 block text-soft">{keepWhole(r.ours.note)}</span> : null}
                    </span>{" "}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>{" "}
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm sm:hidden">
          {(["yes", "partial", "no", "unknown"] as const).map((m) => (
            <span key={m} className="inline-flex items-center gap-2">
              <MarkIcon mark={m} className="size-5 [&_svg]:size-3" /> {MARK_WORD[m]}{" "}
            </span>
          ))}
          <span className="w-full text-soft">Tap a mark under {t.name} for the page it rests on.</span>
        </p>
      </section>{" "}
      <section aria-labelledby="faq" className="mt-14">
        <h2 id="faq" className={SECTION_TITLE}>
          Questions about {t.name}
        </h2>{" "}
        <FaqList items={faq} openFirst />
      </section>{" "}
      <nav aria-labelledby="more" className="mt-14">
        <h2 id="more" className={SECTION_TITLE}>
          The nearest others
        </h2>{" "}
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
          {near.map((r) => (
            <li key={r.slug}>
              <IntentLink href={`/compare/${r.slug}`} prefetch={false} className="object grid h-full grid-cols-[7rem_minmax(0,1fr)] bg-card sm:block">
                <span className="block border-r-2 border-foreground sm:aspect-[2/1] sm:border-b-2 sm:border-r-0">
                  <SiteFace src={HOME_SHOTS[r.slug]?.src} sizes="(min-width: 640px) 360px, 112px" />
                </span>{" "}
                <span className="block p-3 sm:p-4">
                  <span className="block font-heading text-lg font-bold leading-tight">{r.name}</span>{" "}
                  <span className="mt-1 block text-base leading-snug text-soft">{keepWhole(r.bestFor)}</span>
                </span>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>{" "}
        <p className="mt-5 flex flex-wrap gap-x-6 text-base">
          {homes.map((h) => (
            <IntentLink key={h.href} href={h.href} className="link inline-flex min-h-11 items-center">
              {keepWhole(h.name)}
            </IntentLink>
          ))}
        </p>
      </nav>{" "}
      <p className="mt-10 max-w-3xl text-sm text-soft">
        Store pages read {longDate(STORES_READ)}. Something wrong or out of date?{" "}
        <Link href="/contact" className="link">
          Tell us
        </Link>{" "}
        and we&apos;ll check it and correct it.
      </p>
    </div>
  );
}
