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
import { ADD_UPDATES_HREF } from "@/components/updates/UpdatesHere";
import { UpdatesPicker } from "@/components/updates/UpdatesPicker";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { SITE_URL } from "@/lib/constants/site";
import { getUpdateKeys, readUpdates } from "@/lib/db/reportedSummary";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { openGraphBase } from "@/lib/openGraphBase";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { UPDATES_PATH } from "@/lib/updateFigures";

const HEADING = "USCIS silent updates: how often they come and what comes next";
// Shorter for a search result, which cuts a title past about 60 characters.
const TITLE = "USCIS silent updates: how often, and what comes next";
const DESCRIPTION =
  "How long to a first silent update or code in a USCIS account, the gap between two, and what came after, by office, category and country.";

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

const FAQS: { q: string; a: string }[] = [
  {
    q: "What is a USCIS silent update?",
    a: "Your USCIS account's own date for a case moves while no new status or code appears. People also call it an SU, a soft touch or an API update. Nobody outside USCIS knows what was done.",
  },
  {
    q: "Does a silent update mean an approval is coming?",
    a: "No. Updates came more often in the weeks just before an approval, but most updates weren't followed by an approval within 30 days. USCIS decides a case in a notice.",
  },
  {
    q: "How long after FTA0 does a case get approved?",
    a: "There's no set time. The figures above count how many updates an approval followed within 30 days, for every kind of update or for FTA0 alone. Pick FTA0 in the kind of update box.",
  },
  {
    q: "How do I see my own silent updates?",
    a: "Sign in to your USCIS account and open your case data. PERM Tracker's account reader opens it for you and reads what you paste, in your own browser.",
  },
  {
    q: "Where do these figures come from?",
    a: "From what people posted publicly and shared here. Nobody checked them, and a person who posts is more often one with news.",
  },
];

export default async function UscisSilentUpdatesPage() {
  const [everyone, keys] = await Promise.all([readUpdates("all"), getUpdateKeys().catch(softFail("uscis-silent-updates.keys", []))]);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={getFAQPageSchema(FAQS.map(({ q, a }) => ({ question: q, answer: a })))} />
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
        lede="A silent update is a new date in your USCIS account with no new status or code. Here's how often people noted one."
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
      <PageSection id="codes" title="What each code means" className="mt-12">
        <p className="max-w-2xl text-base leading-relaxed">
          FTA0, FTA1, H008 and the rest are listed with what each means on the{" "}
          <Link href="/uscis-account-reader#codes" className="link">
            account reader
          </Link>
          . What silent updates are, and aren&apos;t, is in{" "}
          <Link href="/guides/uscis-silent-updates" className="link">
            the guide
          </Link>
          .
        </p>
      </PageSection>{" "}
      <PageSection id="add" title="Add yours" className="mt-10">
        <p className="max-w-2xl text-base leading-relaxed">
          Put your updates on a green card timeline. They&apos;re counted in the figures and never listed as a row.
        </p>{" "}
        <NextTool href={ADD_UPDATES_HREF}>Add your updates</NextTool>
      </PageSection>{" "}
      <PageSection id="questions" title="Questions" className="mt-12">
        <FaqList items={FAQS} />
      </PageSection>{" "}
      <DataProvenance datasets={["reported-cases"]} />
    </div>
  );
}
