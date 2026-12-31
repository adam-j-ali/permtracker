/**
 * USCIS case tracker apps, side by side: every tracker that follows a receipt, with this site among them and what it
 * lacks said plainly. The same records as /compare (src/lib/compare/rivals.ts), the store record (phones.ts) and the
 * prices read from them (plans.ts). Four to look at first, then the picker, then what a month costs, then every detail.
 */
import { NextTool } from "@/components/tools/NextTool";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { AppPicks } from "@/components/compare/AppPicks";
import { AppsTable } from "@/components/compare/AppsTable";
import { TrackerFinder } from "@/components/compare/TrackerFinder";
import { BarRows } from "@/components/data/BarRows";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { PhoneFold } from "@/components/ui/phone-fold";
import { ListPages } from "@/components/ui/list-pages";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { APP_TRACKERS, APPS_NAME, APPS_PATH, appCards, appRows, appsFaq, monthlyPlans, PICKS } from "@/lib/compare/categories";
import { APP_PICKS } from "@/lib/compare/finder";
import { STORES_READ } from "@/lib/compare/phones";
import { money, PLANS } from "@/lib/compare/plans";
import { checkedPhrase, PERM_TRACKER, readingDays } from "@/lib/compare/trackers";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { SITE_URL } from "@/lib/constants/site";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate } from "@convex/lib/months";
import { andWords } from "@convex/lib/format";

const COUNT = APP_TRACKERS.length + 1;
// The count is typed so the title reads as one line in a search result; categories.test.ts holds it to the list.
const TITLE = "20 USCIS Case Tracker Apps Compared";
const DESCRIPTION = `${COUNT} USCIS case tracker apps and sites, each read on its own pages: which work on iPhone or Android, are free or in Spanish, and what a plan costs.`;
/** Where this site's own card goes: the page that does what the others on this list do. */
const OWN_HREF = "/uscis-case-status";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: APPS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: APPS_PATH },
  },
  "compare-apps"
);

export default function UscisAppsPage() {
  const rows = appRows();
  const faq = appsFaq(rows);
  const own = PERM_TRACKER.slug;
  const named = (keep: (slug: string) => boolean) => rows.filter((r) => keep(r.slug));
  const once = named((s) => PLANS[s]?.kind === "once");
  const unposted = named((s) => PLANS[s]?.kind === "unposted");
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <JsonLdScript schema={getFAQPageSchema(faq)} />
      <JsonLdScript
        schema={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "USCIS case tracker apps",
          numberOfItems: rows.length,
          itemListElement: rows.map((r, i) => ({ "@type": "ListItem", position: i + 1, name: r.name, url: `${SITE_URL}${r.slug === own ? OWN_HREF : `/compare/${r.slug}`}` })),
        }}
      />
      <header>
        <PagePicture name="phones" />{" "}
        <h1 className={PAGE_TITLE}>{keepWhole(APPS_NAME)}</h1>{" "}
        <p className="mt-4 max-w-3xl text-lg leading-relaxed" data-answer="">
          {keepWhole("PERM Tracker is free in any browser. For an app on your phone, look at Lawfully, MiCaso or CaseSignal first.")}
        </p>
      </header>{" "}
      <section aria-label="Four to look at first" className="mt-6 sm:mt-8">
        <AppPicks rows={rows} picks={PICKS} ownHref={OWN_HREF} />{" "}
        <NextTool href="/uscis-case-status">Look up your receipt</NextTool>
      </section>{" "}
      <section aria-labelledby="pick" className="mt-12 sm:mt-14">
        <h2 id="pick" className={SECTION_TITLE}>
          What do you need it to do?
        </h2>{" "}
        <div className="mt-1">
          <SearchParamsBoundary>
            <TrackerFinder rows={appCards(OWN_HREF)} picks={APP_PICKS} noun="apps" />
          </SearchParamsBoundary>
        </div>
      </section>{" "}
      <section aria-labelledby="cost" className="mt-12 sm:mt-14">
        <h2 id="cost" className={SECTION_TITLE}>
          What the cheapest monthly plan costs
        </h2>{" "}
        <div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <div>
          <BarRows
            id="monthly-plans"
            label="The cheapest monthly plan of each app that posts one"
            rows={monthlyPlans(rows).map((p) => ({
              key: p.slug,
              label: p.name,
              value: p.amount,
              text: p.amount === 0 ? "Free" : money(p.amount),
              tone: p.slug === own ? ("primary" as const) : ("blue" as const),
              tip: `${p.name}\n${p.amount === 0 ? "No paid plan" : `Plans from ${money(p.amount)} a month`}`,
              href: p.slug === own ? OWN_HREF : `/compare/${p.slug}`,
            }))}
          />{" "}
          <ListPages listId="monthly-plans" total={monthlyPlans(rows).length} perPage={monthlyPlans(rows).length} phonePerPage={6} paramKey="plans" noun="apps" />
          </div>{" "}
          <div className="space-y-5 text-base leading-relaxed">
            <div className="border-l-4 border-chart-blue pl-4">
              <h3 className="font-heading text-lg font-bold">Paid once instead</h3>{" "}
              <ul className="mt-1">
                {once.map((r) => {
                  const p = PLANS[r.slug]!;
                  return (
                    <li key={r.slug}>
                      {r.name}: <b className="tabular-nums">{p.kind === "once" ? money(p.amount) : ""}</b>{" "}
                    </li>
                  );
                })}
              </ul>
            </div>{" "}
            <div className="border-l-4 border-chart-yellow pl-4">
              <h3 className="font-heading text-lg font-bold">Paid parts, no monthly price posted</h3>{" "}
              <p className="mt-1">{andWords(unposted.map((r) => r.name))}</p>
            </div>
          </div>
        </div>
      </section>{" "}
      <section aria-labelledby="table" className="mt-12 sm:mt-14">
        <PhoneFold
          row
          title={
            <h2 id="table" className={CARD_TITLE}>
              Every detail in one table
            </h2>
          }
        >
          <div className="mt-4">
            <AppsTable rows={rows} ownSlug={own} />
          </div>
        </PhoneFold>
      </section>{" "}
      <section aria-labelledby="faq" className="mt-12 sm:mt-14">
        <h2 id="faq" className={SECTION_TITLE}>
          Questions
        </h2>{" "}
        <FaqList items={faq} openFirst={false} />
      </section>{" "}
      <p className="mt-10 max-w-3xl text-base">
        <IntentLink href="/compare" className="link inline-flex min-h-11 items-center">
          PERM trackers compared
        </IntentLink>
      </p>{" "}
      <p className="max-w-3xl text-sm text-soft">
        {`PERM Tracker made this page and is one of the sites on it. Every mark on another app is from its own pages, read on ${checkedPhrase(readingDays(APP_TRACKERS))}; store pages read ${longDate(STORES_READ)}. Each picture is the app's own site, as it opened. `}
        <Link href="/contact" className="link">
          Tell us
        </Link>{" "}
        if something is wrong or out of date.
      </p>
    </div>
  );
}
