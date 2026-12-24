/**
 * USCIS case tracker apps, side by side: every tracker that follows a receipt, with this site among them and what it
 * lacks said plainly. The same records as /compare (src/lib/compare/rivals.ts) and the store record (phones.ts).
 */
import type { Metadata } from "next";
import Link from "next/link";

import { AppsTable } from "@/components/compare/AppsTable";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { keepWhole } from "@/components/ui/keep-whole";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { APP_TRACKERS, APPS_NAME, APPS_PATH, appRows, appsFaq, needs } from "@/lib/compare/categories";
import { STORES_READ } from "@/lib/compare/phones";
import { checkedPhrase, PERM_TRACKER, readingDays } from "@/lib/compare/trackers";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

const TITLE = "USCIS Case Tracker Apps Compared";
const DESCRIPTION = "USCIS case status apps and sites side by side: where each works, what it costs, whether it reads your account, alerts, Spanish, accounts and ads.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: APPS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: APPS_PATH },
  },
  "compare",
);

export default function UscisAppsPage() {
  const rows = appRows();
  const faq = appsFaq(rows);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <JsonLdScript schema={getFAQPageSchema(faq)} />
      <header>
        <PagePicture name="scales" />{" "}
        <h1 className={PAGE_TITLE}>{keepWhole(APPS_NAME)}</h1>{" "}
        <p className="mt-4 max-w-3xl text-lg leading-relaxed" data-answer="">
          {keepWhole("Use PERM Tracker for free alerts in a browser with no account, or Lawfully, MiCaso or CaseSignal for an app on your phone.")}
        </p>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed">
          {keepWhole(
            "PERM Tracker also follows DOL's steps, but it has no store app and is in English only. Lawfully follows USCIS, NVC and court cases. MiCaso adds your court hearing, in Spanish too. CaseSignal reads your own USCIS account on an iPhone.",
          )}
        </p>
      </header>{" "}
      <section aria-label="Compare the trackers" className="mt-8">
        <SearchParamsBoundary>
          <AppsTable rows={rows} ownSlug={PERM_TRACKER.slug} />
        </SearchParamsBoundary>
      </section>{" "}
      <section aria-labelledby="need" className="mt-14">
        <h2 id="need" className="font-heading text-2xl font-bold">
          Pick by what you need
        </h2>{" "}
        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 [&>*]:min-w-0">
          {needs().map((n) => (
            <div key={n.title} className="object p-5">
              <h3 className="font-heading text-lg font-bold">{keepWhole(n.title)}</h3>{" "}
              <ul className="mt-2 flex flex-wrap gap-x-5">
                {n.trackers.map((t) => (
                  <li key={t.slug}>
                    <Link href={`/compare/${t.slug}`} prefetch={false} className="link inline-flex min-h-11 items-center">
                      {t.name}
                    </Link>{" "}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>{" "}
      <section aria-labelledby="faq" className="mt-14">
        <h2 id="faq" className="font-heading text-2xl font-bold">
          Questions
        </h2>{" "}
        <FaqList items={faq} openFirst={false} />
      </section>{" "}
      <p className="mt-10 max-w-3xl text-base">
        <Link href="/compare" className="link inline-flex min-h-11 items-center">
          PERM trackers compared
        </Link>
      </p>{" "}
      <p className="max-w-3xl text-sm text-soft">
        {`PERM Tracker made this page and is one of the sites on it. Every mark on another tracker is from its own pages, read on ${checkedPhrase(readingDays(APP_TRACKERS))}; store pages read ${longDate(STORES_READ)}. `}
        <Link href="/contact" className="link">
          Tell us
        </Link>{" "}
        if something is wrong or out of date.
      </p>
    </div>
  );
}
