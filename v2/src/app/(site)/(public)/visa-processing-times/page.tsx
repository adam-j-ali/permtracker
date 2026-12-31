import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageSection } from "@/components/data/PageSection";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { officeTimes, postedRange } from "@/lib/postedOffices";
import { VISA_TIMES_PAGE } from "@/lib/siteMap";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { VISA_CLASS_PAGES } from "@/lib/visaClasses";

/**
 * /visa-processing-times: each visa's petition or application and USCIS's posted time for it, the longest first, each
 * leading to its own page (src/lib/visaClasses.ts). /uscis-processing-times answers the same figures form by form.
 */

const { href: PATH, name: NAME } = VISA_TIMES_PAGE;
const TITLE = "Visa Processing Times by Visa, USCIS";
const DESCRIPTION = "How long USCIS takes with an L-1, E-2, TN, P-1, R-1 or O-1 petition, a change to F-1, a B-2 extension or a re-entry permit, from its posted times.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-processing-times",
);

// As the class pages: expired by the posted-times loader, a day otherwise.
export const revalidate = 86400;

/** Every class page's first row, with what its offices post now. */
async function readRows() {
  return Promise.all(
    VISA_CLASS_PAGES.map(async (def) => {
      const [first] = def.rows;
      const got = await getPostedReadings(first.posted.form, first.posted.subtype);
      return { def, subject: first, times: officeTimes(got.readings, got.newest) };
    }),
  );
}

export default async function VisaProcessingTimesPage() {
  const read = await readRows();
  const shown = read
    .flatMap((r) => (r.times && r.times.now.length > 0 ? [{ ...r, now: r.times.now, published: r.times.published }] : []))
    .map((r) => ({ ...r, months: Math.max(...r.now.map((l) => l.last.months)), range: postedRange(r.now) }))
    .sort((a, b) => b.months - a.months);
  const longest = shown[0];
  const shortest = shown[shown.length - 1];
  const posted = longest ? formatAsOf(longest.published) : null;
  const lead =
    longest && shortest
      ? `USCIS posts from ${shortest.range} for ${shortest.subject.leadOne} to ${longest.range} for ${longest.subject.leadOne}, as of ${posted}.`
      : "How long USCIS takes with each visa's petition, from its own posted times.";
  const rows: BarRow[] = shown.map(({ def, subject, months, range }) => ({
    key: def.path,
    label: (
      <IntentLink href={def.path} className="link">
        {keepWhole(def.name)}
      </IntentLink>
    ),
    sub: subject.premium ? `With premium processing, ${subject.premium.businessDays} business days` : "No premium processing",
    value: months,
    text: range,
    tone: "blue",
  }));
  const faqs = shown.map(({ subject, range, published }) => ({
    q: subject.ask.howLong,
    a: `USCIS posts ${range} for ${subject.leadOne}, as of ${formatAsOf(published)}.`,
  }));

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={PATH} name={NAME} />
      {faqs.length > 0 ? <JsonLdScript schema={getFAQPageSchema(faqs)} /> : null}

      <header>
        <PagePicture name="wait" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{NAME}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(lead)}
        </p>{" "}
        <AnswerShare line={lead} path={PATH} />
      </header>

      {rows.length > 0 ? (
        <PageSection id="by-visa" title="Pick your visa" lede="USCIS's posted months, the longest first. Where two service centers post, the longer.">
          <BarRows inline rows={rows} label="USCIS's posted months by visa" />
        </PageSection>
      ) : null}{" "}

      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            { href: "/uscis-processing-times", label: "Every USCIS form's processing time" },
            { href: "/niw-processing-time", label: "The national interest waiver's own time" },
            { href: "/visa-wait-times", label: "The interview wait at each consulate" },
            { href: "/uscis-case-status", label: "Track your own receipt, with an email when it moves" },
          ].map((l) => (
            <Fragment key={l.href}>
              <li>
                <IntentLink href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                  {keepWhole(l.label)}
                </IntentLink>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}

      {faqs.length > 0 ? (
        <section className="mt-12" aria-labelledby="faq-h" id="questions">
          <h2 id="faq-h" className={SECTION_TITLE}>
            Questions
          </h2>{" "}
          <FaqList items={faqs} />
        </section>
      ) : null}{" "}

      <DataProvenance datasets={["uscis-posted-times"]} />
    </div>
  );
}
