/**
 * PERM filings by law firm.
 *
 * DOL prints the filing firm on every case and nobody surfaces it for the
 * people it describes. For an attorney this is the only public benchmark of
 * their own practice against the field; for a beneficiary it is a way to see
 * whether the firm handling their case has done this before.
 */

import { NextTool } from "@/components/tools/NextTool";
import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { datasetSchemaFor } from "@/lib/datasetSchema";
import { TopEntityBars, TOP_ENTITIES } from "@/components/entities/TopEntityBars";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { openGraphBase } from "@/lib/openGraphBase";
import { EntityExplorer } from "@/components/tools/EntityExplorer";
import { BrowseTeaser } from "@/components/entities/BrowseBody";
import { fetchEntitySeed } from "@/lib/entitySeed";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { IndexHeader, IndexSearch } from "@/components/data/IndexHeader";
import { filesThrough } from "@/lib/db/filesThrough";
import { longDate } from "@convex/lib/months";
import { SITE_URL } from "@/lib/constants/site";
import { entityHref } from "@/lib/entityPayload";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";
import { GuideNext } from "@/components/content/GuideNext";
import { BAND_TITLE, SECTION_TITLE } from "@/lib/pageTitle";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["perm-cases", "entities"] as const;
const TITLE = "Find a PERM Law Firm: Cases and Approvals";
const DESCRIPTION =
  "Compare every immigration law firm filing PERM cases by cases filed, approval rate and processing time, from DOL's own disclosure data.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-attorneys" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/perm-attorneys",
  },
}, "perm-attorneys");

// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
// QUARTERLY DATA, WEEKLY WINDOW, AND A TRIGGER. This reads DOL's quarterly
// disclosure files, which change four times a year; a one-day window meant
// ~364 expiries a year to express four real changes, and every expiry a
// visitor walks into is a paid ISR render of an identical page.
// `POST /api/revalidate-disclosure` expires this the moment a file lands, so
// the long window costs no freshness. It stays a WEEK rather than a month so a
// trigger that never fires bounds the staleness instead of stranding the page.
export const revalidate = 604800;

export default async function PermAttorneysPage() {
  const [{ rows: attorneys, total: firmCount, listTotal: firmListTotal }, through] = await Promise.all([
    fetchEntitySeed("attorney"),
    filesThrough("perm"),
  ]);
  const decidedTo = through ? ` in the 12 months to ${longDate(through)}` : " in DOL's newest 12 months";

  const examples = attorneys
    .slice(TOP_ENTITIES, TOP_ENTITIES + 2)
    .flatMap((a) => (a.slug ? [{ label: a.name, href: entityHref("attorney", a.slug) }] : []));

  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "PERM labor certification filings by law firm",
    description: DESCRIPTION,
    url: `${SITE_URL}/perm-attorneys`,
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={datasetSchema} />

      <IndexHeader
        picture="practice"
        title="Find a PERM law firm"
        lede="See how many PERM cases each law firm files and how many get approved, from DOL's published files."
        aside={
          <IndexSearch
            title="Filter law firms"
            action="/perm-attorneys#all"
            placeholder="Fragomen, Berry Appleman"
            examples={examples}
            note="The start of the name is enough, and a firm DOL spells several ways counts once."
            footer={
              <>
                Looking for a sponsor instead?{" "}
                <PendingLink href="/perm-employers" className="link inline-flex min-h-11 items-center">
                  Every employer
                </PendingLink>
              </>
            }
          />
        }
      />

      {attorneys.length > 0 ? (
        <>
          <section id="busiest" className="mt-8 scroll-mt-24">
            <h2 className={SECTION_TITLE}>The ten busiest firms</h2>{" "}
            <p className="mt-2 max-w-2xl text-base text-soft">The ten busiest all have approval rates close to 99%, so the ranking here is by volume alone.</p>{" "}
            <div className="mt-4 border-2 border-border bg-card p-5 sm:p-6">
              <TopEntityBars kind="attorney" rows={attorneys} recentLabel={`decided${decidedTo}`} label="The ten busiest firms, by filings" />
            </div>
            {/* The ranking by year, PERM and H-1B together, lives on its own page; the list links it. */}
            <p className="mt-3 text-base">
              <IntentLink href="/law-firm-rankings" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"The 100 busiest firms each year, by PERM decisions and H-1B LCAs"}</KeepWhole>
              </IntentLink>
            </p>
          </section>

          <section id="all" className="mt-16 border-t-4 border-foreground pt-4">
            <h2 className={BAND_TITLE}>
              All {firmCount.toLocaleString("en-US")} firms
            </h2>{" "}
            {/* The consequence stays visible because it changes how a row is
                read. The pooling rule itself is method, so it collapses. */}
            <p className="mt-2 max-w-2xl text-base text-muted-foreground">
              A practice DOL prints several ways counts once here.
            </p>{" "}
            <p className="mt-2 max-w-2xl text-base text-muted-foreground">
              {`The 12-month count is cases DOL decided${decidedTo}: DOL names a law firm only once it publishes the decided case.`}
            </p>{" "}
            <FinePrint summary="How one firm's spellings are joined" className="mt-2">
              <p>
                Spellings that differ by punctuation, a legal suffix or a single
                mistyped letter are joined. Spellings that differ by more than
                that stay separate, and each firm&apos;s page lists the ones
                near it.
              </p>
            </FinePrint>
            <div className="mt-6">
              <EntityExplorer kind="attorney" rows={attorneys} total={firmCount} listTotal={firmListTotal} />
            </div>
          </section>

          {/* The table above is a client component: its rows are fetched and
              filtered in the browser, so a crawler sees the server-rendered
              seed links and none of the other firm pages. The A-Z strip is
              the crawlable path to all of them. */}
          <BrowseTeaser kind="attorney" shut />
        </>
      ) : (
        <section className="mt-10 bg-tint p-8 text-center border-2 shadow-hard border-border">
          <p className="text-lg text-muted-foreground">
            The firm aggregates land with the quarterly disclosure ingest.
            Until then, the{" "}
            <Link href="/perm-queue#wait" className="link">
              processing times page
            </Link>{" "}
            carries the live queue.
          </p>
        </section>
      )}

      <section className="mt-12 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div >
          <h2 className="font-heading text-lg font-bold">Running a PERM practice?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-soft">
            Compare your volume and waits with the field, then track every
            deadline.{" "}
            <Link href="/signup" className="link">
              Free account
            </Link>
            .
          </p>
        </div>
        <div >
          <h2 className="font-heading text-lg font-bold">Checking on your firm?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            A firm&apos;s typical wait sits near the national one because DOL works a
            single queue. Your own date comes from your filing month:{" "}
            <Link href="/tools/perm-timeline-calculator" className="link">
              decision estimator
            </Link>
            .
          </p>
          <NextTool href="/perm-case-status">Check your case</NextTool>
        </div>
      </section>
      <PageBasics page="perm-attorneys" />{" "}
      <p className="mt-8 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Filings newer than DOL&apos;s last published file aren&apos;t here: DOL names the firm only when it publishes the decided case. Those cases are on the <Link href="/perm-cases#live" className="link">live list</Link>, by employer.
      </p>{" "}
      <GuideNext slug="look-up-a-law-firm">{"How to look up a PERM law firm"}</GuideNext>{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
