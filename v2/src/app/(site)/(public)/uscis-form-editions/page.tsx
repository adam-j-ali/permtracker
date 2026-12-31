import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { PageSection } from "@/components/data/PageSection";
import { PolicySignup } from "@/components/policy/PolicySignup";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { EditionCheck, EditionTable } from "@/components/uscis/FormEditions";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { PagePicture } from "@/components/ui/page-picture";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getFormEditions } from "@/lib/db/formEditions";
import { formatAsOf } from "@/lib/dolFormat";
import { formEditionRows } from "@/lib/formEditionRows";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";

/**
 * "USCIS form edition dates": whether USCIS still takes the edition somebody holds, and every form's newest edition.
 * The rows are the form pages' own facts and USCIS's updates list, read daily (src/lib/formEditionRows.ts).
 */

const PATH = "/uscis-form-editions";
const SITE = "https://permtracker.app";
const NAME = "USCIS form edition dates";
const TITLE = "USCIS Form Edition Dates: Is Yours Accepted?";
const DESCRIPTION = "The edition date USCIS prints for each form, whether it still takes the one you have, and from which day it takes only the newest.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-form-editions",
);

/** The day a form takes only its newest edition passes between deploys. */
export const revalidate = 21600;

/** The forms people search an edition date for, each answered in words. */
const ASKED = ["I-130", "I-485", "I-485 Supplement J", "I-765", "I-140", "N-400"];

const USCIS_I130 = "https://www.uscis.gov/i-130";
const CFR_CORNELL = "https://www.law.cornell.edu/cfr/text/8/103.2";
const CFR_ECFR = "https://www.ecfr.gov/current/title-8/section-103.2";

export default async function UscisFormEditionsPage() {
  const doc = await getFormEditions();
  const rows = formEditionRows(doc);
  const faqs = [
    {
      q: "Is my form edition still accepted?",
      a: "Pick your form on this page and type the date printed at the foot of its page. The answer is yes or no only where USCIS's own words say it, and otherwise it sends you to USCIS's page.",
    },
    ...ASKED.flatMap((form) => {
      const row = rows.find((r) => r.form === form);
      if (!row?.printed) return [];
      const only = row.only ? ` From ${formatAsOf(row.only.from)} USCIS takes only that edition.` : "";
      return [{ q: `What is the ${form} edition date?`, a: `The newest ${form} edition we've read is ${row.printed}.${only} Read ${formatAsOf(row.read)}.` }];
    }),
  ];
  const dataset = datasetSchemaFor(SITE, ["policy-notices-uscis-forms"], {
    name: "USCIS form edition dates",
    description: DESCRIPTION,
    url: `${SITE}${PATH}`,
    ...(doc ? { dateModified: doc.read_on } : {}),
    variableMeasured: ["form", "edition date", "first day only that edition is accepted"],
  });
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={PATH} name={NAME} />
      <JsonLdScript schema={dataset} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <header>
        <PagePicture name="date" />{" "}
        <h1 className={PAGE_TITLE}>{NAME}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed" data-answer="">
          Check your USCIS form edition date: pick the form, type the date at the foot of its page, and see if USCIS still takes it.
        </p>
      </header>{" "}
      <EditionCheck rows={rows} />{" "}
      <PageSection id="every-form" title="Every form's current edition">
        <EditionTable rows={rows} />
      </PageSection>{" "}
      <PageSection id="find-the-date" title="Where the edition date is">
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          <p>
            {keepWhole("USCIS prints it at the bottom of each page of a form and its instructions, as mm/dd/yy. ")}
            <NewTabLink inline href={USCIS_I130}>
              <KeepWhole>{"USCIS's I-130 page"}</KeepWhole>
            </NewTabLink>
            {keepWhole(" says to make sure the date and page numbers show on every page: “If any of the form’s pages are missing or are from a different form edition, we may reject your form.”")}
          </p>{" "}
          <p>So print every page from the one download, and don&apos;t mix pages from two editions.</p>
        </div>
      </PageSection>{" "}
      <PageSection id="rejected" title="If USCIS rejects a filing">
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          <p>
            A filing that doesn&apos;t follow the form&apos;s instructions may be rejected. The rule says: “A benefit request which is
            rejected will not retain a filing date.” It also says: “A rejection of a filing with USCIS may not be appealed.”
          </p>{" "}
          <p>
            <NewTabLink inline href={CFR_CORNELL}>8 CFR 103.2(a)(1) and (a)(7), at Cornell Law</NewTabLink>
            {keepWhole(", or ")}
            <NewTabLink inline href={CFR_ECFR}>the official eCFR</NewTabLink>.
          </p>
        </div>
      </PageSection>{" "}
      <PageSection id="asked" title="Edition dates people ask about">
        <dl className="max-w-3xl space-y-4">
          {faqs.map((f) => (
            <div key={f.q}>
              <dt className="font-heading text-lg font-bold">{keepWhole(f.q)}{" "}</dt>{" "}
              <dd className="text-base leading-relaxed">{keepWhole(f.a)}{" "}</dd>
            </div>
          ))}
        </dl>
      </PageSection>{" "}
      <PolicySignup title="Email me about new form editions" groups={["agencies"]} source="form-editions" cta="policy-follow" className="mt-10 max-w-2xl">
        <p className="mt-3 text-base">
          {keepWhole("New editions of the forms with a page here come in our agency announcements email, with other agency news. At most one a day.")}
        </p>
      </PolicySignup>{" "}
      <p className="mt-4">
        <IntentLink href="/policy-changes" className="link inline-flex min-h-11 items-center">
          Every policy change, as it&apos;s recorded
        </IntentLink>
      </p>{" "}
      <DataProvenance datasets={["policy-notices-uscis-forms"]} />
    </div>
  );
}
