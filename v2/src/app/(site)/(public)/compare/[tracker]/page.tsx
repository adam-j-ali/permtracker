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
import { notFound } from "next/navigation";

import { MarkIcon, MARK_WORD } from "@/components/compare/marks";
import { MarkSprite } from "@/components/compare/MarkSprite";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { FaqList } from "@/components/tools/FaqList";
import { FinderDock, FinderDockPanel } from "@/components/tools/FinderDock";
import { keepWhole } from "@/components/ui/keep-whole";
import { SiteImage } from "@/components/ui/site-image";
import { alternativeAnswer, alternativeDescription, alternativeFaq, alternativeTitle, oursAlone, pairRows } from "@/lib/compare/alternative";
import { APPS_NAME, APPS_PATH, COMPARE_NAME, coversDol, nearest } from "@/lib/compare/categories";
import { HOME_SHOTS } from "@/lib/compare/homeShots";
import { STORES_READ, storesOf } from "@/lib/compare/phones";
import { RIVALS } from "@/lib/compare/rivals";
import { PERM_TRACKER } from "@/lib/compare/trackers";
import { breadcrumbSchema } from "@/lib/breadcrumbs";
import { SITE_URL } from "@/lib/constants/site";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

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

const find = (slug: string) => RIVALS.find((t) => t.slug === slug);

export async function generateMetadata({ params }: { params: Promise<{ tracker: string }> }): Promise<Metadata> {
  const t = find((await params).tracker);
  if (!t) notFound();
  const title = alternativeTitle(t);
  const description = alternativeDescription(t);
  const url = `/compare/${t.slug}`;
  return withSocialCard({ title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { ...openGraphBase, title, description, url } }, "compare");
}

function Points({ title, items, mine }: { title: string; items: { key: string; text: string; note?: string }[]; mine?: boolean }) {
  return (
    <div className={mine ? "object bg-sage p-5 sm:p-6" : "object p-5 sm:p-6"}>
      <h2 className="font-heading text-xl font-bold">{title}</h2>{" "}
      <ul className="mt-4 space-y-3 text-base">
        {items.map((i) => (
          <li key={i.key} className="flex items-start gap-2.5">
            <MarkIcon mark="yes" className="mt-0.5 size-5 shrink-0 [&_svg]:size-3" />{" "}
            <span className="min-w-0">
              {keepWhole(i.text)}{" "}
              {i.note ? <span className="block text-soft">{keepWhole(i.note)}</span> : null}{" "}
            </span>{" "}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function TrackerAlternativePage({ params }: { params: Promise<{ tracker: string }> }) {
  const t = find((await params).tracker);
  if (!t) notFound();
  const rows = pairRows(t);
  const alone = oursAlone(rows);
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
    {
      label: "Works on",
      theirs: stores ? (stores.android ? "iPhone and Android" : stores.androidNamed ? "iPhone, and an Android app we didn't find" : "iPhone only") : "Any browser",
      ours: "Any browser, on Android, iPhone and computers",
    },
    { label: "Cost", theirs: keepWhole(t.price), ours: PERM_TRACKER.price },
    { label: "Data from", theirs: keepWhole(t.dataFrom), ours: PERM_TRACKER.dataFrom },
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
            <p className="text-base text-soft">
              Compared in{" "}
              <Link href={homes[0]!.href} className="link inline-flex min-h-11 items-center">
                {keepWhole(homes[0]!.name)}
              </Link>
            </p>{" "}
            <PagePicture name="scales" />{" "}
            <h1 className={PAGE_TITLE}>{t.name} alternative</h1>{" "}
            <p className="mt-4 text-lg leading-relaxed">{keepWhole(alternativeAnswer(t))}</p>
          </div>{" "}
          <div className="object p-5 sm:p-6">
            <p className="font-heading text-lg font-bold">Check your case here</p>{" "}
            <UniversalCaseBox className="mt-2" source="compare-tracker" boxed />
          </div>
        </header>{" "}
        <FinderDockPanel className="mt-6" />
      </FinderDock>{" "}
      <section aria-labelledby="short" className="mt-10">
        <h2 id="short" className="font-heading text-2xl font-bold">
          The two at a glance
        </h2>{" "}
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2 [&>*]:min-w-0">
          {[
            { name: t.name, mine: false },
            { name: PERM_TRACKER.name, mine: true },
          ].map(({ name, mine }) => (
            <div key={name} className={mine ? "object bg-sage p-5 sm:p-6" : "object p-5 sm:p-6"}>
              <h3 className="font-heading text-xl font-bold">{name}</h3>{" "}
              <dl className="mt-3 space-y-3 text-base">
                {facts.map((f) => (
                  <div key={f.label}>
                    <dt className="text-sm font-semibold text-soft">{f.label}</dt>{" "}
                    <dd className="font-semibold">{mine ? keepWhole(f.ours) : f.theirs}</dd>{" "}
                  </div>
                ))}
              </dl>{" "}
              {!mine ? (
                <p className="mt-4 flex flex-wrap gap-x-5 text-base">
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
                </p>
              ) : (
                <p className="mt-4 text-base">
                  <Link href="/app" className="link inline-flex min-h-11 items-center">
                    Add it to your home screen
                  </Link>
                </p>
              )}
            </div>
          ))}
        </div>
      </section>{" "}
      <section aria-label="What each does that the other doesn't" className={`mt-10 grid grid-cols-1 gap-5 [&>*]:min-w-0 ${t.beatsUs.length && alone.length ? "md:grid-cols-2" : ""}`}>
        {t.beatsUs.length ? <Points title={`What ${t.name} has that we don't`} items={t.beatsUs.map((b) => ({ key: b, text: b }))} /> : null}{" "}
        {alone.length ? <Points mine title={`What we have that ${t.name} doesn't`} items={alone.map((r) => ({ key: r.key, text: r.label, note: r.ours.note }))} /> : null}
      </section>{" "}
      {shot ? (
        <figure className="mt-10 max-w-3xl">
          <SiteImage src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} sizes="(min-width: 768px) 768px, 100vw" className="h-auto w-full border-2 border-foreground" />{" "}
          <figcaption className="mt-2 text-sm text-soft">
            {t.name} as it opened on {longDate(shot.captured) ?? shot.captured}.
          </figcaption>
        </figure>
      ) : null}{" "}
      <section aria-labelledby="every" className="mt-14">
        <h2 id="every" className="font-heading text-2xl font-bold">
          Every question, side by side
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base text-soft">
          Each mark on {t.name} comes from its own pages, read on {readOn} and linked. PERM Tracker made this page and isn&apos;t
          affiliated with {t.name}.
        </p>{" "}
        <div className="mt-5 border-2 border-border">
          <table className="w-full table-fixed border-collapse text-left text-base">
            <thead className="bg-tint">
              <tr>
                <th scope="col" className="w-[34%] px-3 py-3 font-heading text-sm font-bold sm:px-4 sm:text-base md:w-[30%]">Question{" "}</th>
                <th scope="col" className="px-2 py-3 font-heading text-sm font-bold sm:px-4 sm:text-base">{t.name}{" "}</th>
                <th scope="col" className="px-2 py-3 font-heading text-sm font-bold sm:px-4 sm:text-base">PERM Tracker{" "}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-border/25">
                  <th scope="row" className="px-3 py-3 align-top font-semibold sm:px-4">{keepWhole(r.label)}{" "}</th>
                  <td className="px-2 py-3 align-top sm:px-4">
                    <span className="flex items-center gap-2 font-semibold">
                      <MarkIcon mark={r.theirs.mark} className="size-5 shrink-0 [&_svg]:size-3" /> {MARK_WORD[r.theirs.mark]}{" "}
                    </span>{" "}
                    {r.theirs.note ? <span className="mt-1 hidden text-soft sm:block">{keepWhole(r.theirs.note)}</span> : null}{" "}
                    {r.theirs.url ? (
                      <a href={r.theirs.url} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex min-h-11 items-center">
                        Source<span className="sr-only"> for {r.label}</span>
                      </a>
                    ) : null}{" "}
                  </td>
                  <td className="px-2 py-3 align-top sm:px-4">
                    <span className="flex items-center gap-2 font-semibold">
                      <MarkIcon mark={r.ours.mark} className="size-5 shrink-0 [&_svg]:size-3" /> {MARK_WORD[r.ours.mark]}{" "}
                    </span>{" "}
                    {r.ours.note ? <span className="mt-1 hidden text-soft sm:block">{keepWhole(r.ours.note)}</span> : null}{" "}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>{" "}
      <section aria-labelledby="faq" className="mt-14">
        <h2 id="faq" className="font-heading text-2xl font-bold">
          Questions about {t.name}
        </h2>{" "}
        <FaqList items={faq} openFirst />
      </section>{" "}
      <nav aria-labelledby="more" className="mt-14">
        <h2 id="more" className="font-heading text-2xl font-bold">
          The nearest others
        </h2>{" "}
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {near.map((r) => (
            <li key={r.slug}>
              <Link href={`/compare/${r.slug}`} prefetch={false} className="object block min-h-11 p-4">
                <span className="block font-heading text-lg font-bold">{r.name}</span>{" "}
                <span className="block text-base text-soft">{keepWhole(r.bestFor)}</span>
              </Link>{" "}
            </li>
          ))}
        </ul>{" "}
        <p className="mt-5 flex flex-wrap gap-x-6 text-base">
          {homes.map((h) => (
            <Link key={h.href} href={h.href} className="link inline-flex min-h-11 items-center">
              {keepWhole(h.name)}
            </Link>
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
