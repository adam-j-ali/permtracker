/**
 * /uscis-silent-updates: how often USCIS accounts get a silent update or a code, and what came after it, from what people
 * posted publicly and shared here (scripts/lib_reported_summary.py update_view). The guide says what a silent update is and
 * the account reader reads your own; this page says how often they come and what comes next. Prerendered with everyone's
 * figures; a pick changes them in the browser (UpdatesPicker).
 */
import type { Metadata } from "next";
import Link from "next/link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { IndexHeader } from "@/components/data/IndexHeader";
import { PageSection } from "@/components/data/PageSection";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ADD_UPDATES_HREF } from "@/components/updates/UpdatesHere";
import { UpdatesPicker } from "@/components/updates/UpdatesPicker";
import { NextRows } from "@/components/updates/UpdatesView";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { SITE_URL } from "@/lib/constants/site";
import { getUpdateKeys, readUpdates } from "@/lib/db/reportedSummary";
import { formatInt } from "@/lib/format";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { openGraphBase } from "@/lib/openGraphBase";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { numberQuestions } from "@/lib/updateQuestions";
import { longDate } from "@convex/lib/months";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { UPDATES_PATH } from "@/lib/updateFigures";

const HEADING = "USCIS silent updates: how often they come and what comes next";
// Shorter for a search result, which cuts a title past about 60 characters.
const TITLE = "USCIS silent updates: how often, and what comes next";
const DESCRIPTION =
  "How many silent updates before an I-485 approval, how long to the first, the gap between two and what came after, by office and category.";

export const metadata: Metadata = withSocialCard(
  {
    title: { absolute: "USCIS silent updates: how often, and what comes next" },
    description: DESCRIPTION,
    alternates: { canonical: UPDATES_PATH },
    openGraph: { ...openGraphBase, title: TITLE, description: DESCRIPTION, url: UPDATES_PATH },
  },
  "uscis-silent-updates",
);

export const revalidate = 3600;

/** The questions that need no figure; the number questions are built from the figures (numberQuestions). */
const FAQS: { q: string; a: string }[] = [
  {
    q: "Does a silent update mean an approval is coming?",
    a: "No. Updates came more often in the weeks just before an approval, but most updates weren't followed by an approval within 30 days. USCIS decides a case in a notice.",
  },
  {
    q: "Where do these figures come from?",
    a: "From what people posted publicly and shared here. Nobody checked them, and a person who posts is more often one with news.",
  },
];

export default async function UscisSilentUpdatesPage() {
  const [everyone, keys, i485, silent, fta0] = await Promise.all([
    readUpdates("all"),
    getUpdateKeys().catch(softFail("uscis-silent-updates.keys", [])),
    readUpdates({ form: "I-485" }),
    readUpdates({ code: "silent" }),
    readUpdates({ code: "FTA0" }),
  ]);
  const numbers = numberQuestions({ i485, silent, fta0 });
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={getFAQPageSchema([...numbers, ...FAQS].map(({ q, a }) => ({ question: q, answer: a })))} />
      {everyone ? (
        <JsonLdScript
          schema={datasetSchemaFor(SITE_URL, ["reported-cases"], {
            name: "USCIS silent updates and account codes people report",
            description: DESCRIPTION,
            url: `${SITE_URL}${UPDATES_PATH}`,
            dateModified: everyone.asOf,
          })}
        />
      ) : null}
      <CrumbData path={UPDATES_PATH} name="USCIS silent updates" />
      <IndexHeader
        picture="plug"
        title={HEADING}
        lede="A silent update is a new date in your USCIS account with no new status or code. "
      />{" "}
      {everyone ? (
        <SearchParamsBoundary>
          <UpdatesPicker everyone={everyone} keys={keys} />
        </SearchParamsBoundary>
      ) : (
        <p className="mt-6 max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
          Those figures aren&apos;t counted yet. <Link href="/uscis-account-reader" className="link">Read your own account</Link> meanwhile.
        </p>
      )}{" "}
      {numbers.length > 0 ? (
        <div className="mt-12 max-w-3xl">
          {numbers.map((n) => (
            <section key={n.id} id={n.id} className="mt-6 scroll-mt-28">
              <h2 className={SECTION_TITLE}>
                <KeepWhole>{n.q}</KeepWhole>
              </h2>{" "}
              <p className="mt-2 text-base leading-relaxed">
                <KeepWhole>{n.a}</KeepWhole>
              </p>
            </section>
          ))}
        </div>
      ) : null}{" "}
      {fta0 && fta0.next.length > 0 ? (
        <PageSection id="after-fta0" title="After an FTA0" className="mt-12">
          <p className="max-w-2xl text-base leading-relaxed">
            <KeepWhole>{`What came next after ${formatInt(fta0.updates)} FTA0 updates from ${formatInt(fta0.people)} people, counted ${longDate(fta0.asOf)}.`}</KeepWhole>{" "}
            <Link href="/uscis-account-reader#codes" className="link">
              What FTA0 means
            </Link>
            .
          </p>{" "}
          <NextRows next={fta0.next} />
        </PageSection>
      ) : null}{" "}
      <PageSection id="codes" title="What each code means" className="mt-10">
        <p className="max-w-2xl text-base leading-relaxed">
          FTA0, FTA1, H008 and the rest are listed with what each means on the{" "}
          <Link href="/uscis-account-reader#codes" className="link">
            account reader
          </Link>
          .
        </p>
      </PageSection>{" "}
      <PageSection id="check-yours" title="Check your own" className="mt-12">
        <p className="max-w-2xl text-base leading-relaxed">
          Read your own account&apos;s updates, then{" "}
          <Link href="/uscis-case-status" className="link">
            follow your receipt
          </Link>{" "}
          to hear when its status changes.
        </p>{" "}
        <NextTool href="/uscis-account-reader">Check your account&apos;s updates</NextTool>
      </PageSection>{" "}
      <PageSection id="add" title="Add yours" className="mt-10">
        <p className="max-w-2xl text-base leading-relaxed">
          Put your updates on a green card timeline. They&apos;re counted in the figures and never listed as a row.{" "}
          <Link href={ADD_UPDATES_HREF} className="link">
            Add your updates
          </Link>
          .
        </p>
      </PageSection>{" "}
      <PageSection id="questions" title="Questions" className="mt-12">
        <FaqList items={FAQS} />
      </PageSection>{" "}
      <DataProvenance datasets={["reported-cases"]} />
    </div>
  );
}
