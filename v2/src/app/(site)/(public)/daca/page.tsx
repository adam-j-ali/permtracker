import type { Metadata } from "next";
import { PAROLE_TRAVEL_ANSWER, PAROLE_TRAVEL_QUESTION } from "@/lib/paroleTravel";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { Fold, FoldList } from "@/components/data/Fold";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { DacaRenewalCalculator } from "@/components/tools/DacaRenewalCalculator";
import { DacaHolders, DacaRequestsByYear } from "@/components/uscis/DacaFigures";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { dacaPostedTimes } from "@/lib/caseStepFigures";
import { getDacaActive, getDacaRequests } from "@/lib/db/uscisFigures";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { openGraphBaseNoImage } from "@/lib/openGraphBase";
import { PAGE_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { getFAQPageSchema } from "@/lib/structuredData";
import { easternDay } from "@/lib/time";
import { monthsPhrase, pickFormRow } from "@/lib/uscisQuarterlyShape";
import { DACA_PAGE, INITIAL_REQUESTS_WORDS, RENEWAL_EARLIEST_DAYS, RENEWAL_LATEST_DAYS } from "@convex/lib/daca";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * "When do I file my DACA renewal, and how long will it take?" The window USCIS recommends, worked out from the
 * reader's own end date (convex/lib/daca.ts, the rule the DACA road reads), USCIS's posted time for a renewal and its
 * quarterly I-821D median, and where the courts leave DACA, in USCIS's own words with its page's date.
 */

const PATH = "/daca";
const TITLE = "DACA Renewal: When to File and How Long It Takes";
const DESCRIPTION =
  "When to file a DACA renewal, a date calculator, USCIS's renewal time, how many renewals it approves, how many people have DACA and the court status.";

// The page's own card (opengraph-image.tsx beside this file) fills og:image and twitter:image; segment-level, so the
// root layout's twitter image doesn't win.
export const metadata: Metadata = {
  title: metadataTitle(fitTitle(TITLE, [(n) => n])),
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBaseNoImage, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  twitter: { card: "summary_large_image" },
};

// USCIS's posted times load twice a day, and the loader expires this page when it loads a posting
// (/api/revalidate-uscis-times); a day bounds it otherwise.
export const revalidate = 86400;

const day = (iso: string) => longDate(iso) ?? iso;
const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;
const PAGE_UPDATED = day(DACA_PAGE.updated);

/** USCIS's own words on the court's order and what it does now, from its DACA page. */
const COURT_WORDS =
  "On Jan. 17, 2025, the U.S. Court of Appeals for the Fifth Circuit issued a decision regarding the DACA Final Rule. Pursuant to the court's order, USCIS will continue to accept and process DACA renewal requests and accompanying applications for employment authorization under the DACA regulations at 8 CFR 236.22 and 236.23.";
const STILL_VALID_WORDS = "Current grants of DACA and related Employment Authorization Documents remain valid until they expire, unless individually terminated.";

export default async function DacaPage() {
  const today = easternDay();
  // Every read throws on a failure, so the page keeps its last good render.
  const [posted, quarter, byCountry, byState, requests] = await Promise.all([
    getUscisPosted(),
    getUscisFormQuarter(),
    getDacaActive("country"),
    getDacaActive("state"),
    getDacaRequests(),
  ]);
  const renewal = dacaPostedTimes(posted, today)?.i821d.renewal ?? null;
  const i821d = quarter ? pickFormRow(quarter.forms, { form: "I-821D" }) : null;

  const windowLine = `USCIS recommends filing your DACA renewal ${RENEWAL_LATEST_DAYS} to ${RENEWAL_EARLIEST_DAYS} days before your DACA ends.`;
  const renewalLead = renewal ? `USCIS's posted time for a renewal: ${monthsPhrase(renewal.min)} (${day(renewal.postedOn)}).` : null;
  const renewalTime = renewal
    ? `USCIS's posted time for a renewal is ${monthsPhrase(renewal.min)} at ${renewal.where} (posted ${day(renewal.postedOn)}).`
    : null;
  const median = i821d?.medianMonths
    ? `USCIS's median for the I-821Ds it decided in the quarter to ${day(quarter!.quarterEnd)} was ${monthsPhrase(i821d.medianMonths)}.`
    : null;

  const faqs = [
    {
      q: "When should I file my DACA renewal?",
      a: `USCIS strongly encourages filing between ${RENEWAL_LATEST_DAYS} and ${RENEWAL_EARLIEST_DAYS} days (4 to 5 months) before the expiration date on your current Form I-797 DACA approval notice (its DACA page, last updated ${PAGE_UPDATED}).`,
    },
    {
      q: "Will filing earlier get a faster decision?",
      a: `No. USCIS says filing earlier than ${RENEWAL_EARLIEST_DAYS} days before your current DACA expiration date will not result in a faster decision.`,
    },
    {
      q: "How long does a DACA renewal take?",
      a: [renewalTime, median].filter(Boolean).join(" ") || "USCIS posts its renewal time on its processing times page.",
    },
    {
      q: "Is USCIS processing first-time DACA requests?",
      a: `No. Its DACA page says: "${INITIAL_REQUESTS_WORDS}" (last updated ${PAGE_UPDATED}).`,
    },
    {
      q: "How long does DACA last?",
      a: "Two years. The regulation gives a first grant or a renewal for a period of 2 years, at DHS's discretion, and the work permit runs for the same period (8 CFR 236.23(a)(4)).",
    },
    { q: "Is my current DACA still valid?", a: `USCIS says: "${STILL_VALID_WORDS}"` },
    { q: PAROLE_TRAVEL_QUESTION, a: PAROLE_TRAVEL_ANSWER },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <header>
        <PagePicture name="shield" />{" "}
        <h1 className={PAGE_TITLE}>DACA renewal: when to file and how long it takes</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{renewalLead ? `${windowLine} ${renewalLead}` : windowLine}</KeepWhole>
        </p>
      </header>{" "}
      <section className="mt-10" aria-label="Your renewal window">
        <DacaRenewalCalculator />
      </section>{" "}
      <section id="time" className="mt-12 scroll-mt-24" aria-labelledby="time-title">
        <h2 id="time-title" className="font-heading text-2xl font-bold">
          How long a renewal takes
        </h2>{" "}
        <div className="mt-2 max-w-3xl space-y-2 text-base leading-relaxed">
          {renewalTime ? (
            <p>
              <KeepWhole>{renewalTime}</KeepWhole>
            </p>
          ) : null}{" "}
          {median ? (
            <p>
              <KeepWhole>
                {`${median}${i821d!.pending !== null ? ` ${formatInt(i821d!.pending)} were waiting at the quarter's end, first requests included: USCIS accepts them but doesn't process them.` : ""}`}
              </KeepWhole>
            </p>
          ) : null}{" "}
          <p>
            <Link href="/uscis-processing-times/i-821d" className="link inline-flex min-h-11 items-center">
              <KeepWhole>Every quarter of I-821D processing time and backlog</KeepWhole>
            </Link>{" "}
            <span className="block">
              <Link href="/uscis-processing-times/i-821d#sample" className="link inline-flex min-h-11 items-center">
                <KeepWhole>How far USCIS has got with online I-821Ds, month by month</KeepWhole>
              </Link>
            </span>{" "}
            <span className="block">
              <Link href="/uscis-processing-times/i-821d#posted-follow" className="link inline-flex min-h-11 items-center">
                <KeepWhole>Email me when USCIS posts a new I-821D time</KeepWhole>
              </Link>
            </span>
          </p>
        </div>{" "}
        <div className="mt-6">
          <Link href="/uscis-case-status" className={buttonVariants({ variant: "default", size: "lg" })}>
            <KeepWhole>Check an I-821D receipt</KeepWhole>
            <ArrowRightIcon weight="bold" aria-hidden="true" />
          </Link>{" "}
          <p className="mt-2 text-sm text-muted-foreground">
            <KeepWhole>{"Read its status on USCIS's own Case Status page, and get an email when it changes."}</KeepWhole>
          </p>
        </div>
      </section>{" "}
      <DacaRequestsByYear requests={requests} />{" "}
      <DacaHolders byCountry={byCountry} byState={byState} />{" "}
      <section id="courts" className="mt-12 scroll-mt-24" aria-labelledby="courts-title">
        <h2 id="courts-title" className="font-heading text-2xl font-bold">
          Where the courts leave DACA
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed">
          <KeepWhole>{`“${COURT_WORDS} ${INITIAL_REQUESTS_WORDS}”`}</KeepWhole>{" "}
          <a href={DACA_PAGE.url} {...EXTERNAL} className="link">
            {`USCIS's DACA page, last updated ${PAGE_UPDATED}`}
          </a>
          .
        </p>
      </section>{" "}
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">Questions</h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}
      <FoldList className="mt-12 max-w-3xl sm:mt-12">
        <Fold title="Where this comes from" hint="USCIS, read December 14, 2026">
          <p className="text-base leading-relaxed">
            The window and the court&apos;s order are USCIS&apos;s own words, read on December 14, 2026, on{" "}
            <a href={DACA_PAGE.url} {...EXTERNAL} className="link">
              its DACA page
            </a>{" "}
            {`(last updated ${PAGE_UPDATED})`} and{" "}
            <a href="https://www.uscis.gov/i-821d" {...EXTERNAL} className="link">
              <KeepWhole>the I-821D page</KeepWhole>
            </a>
            . The times are USCIS&apos;s, from its processing times page and its quarterly report. The calculator counts
            calendar days back from the end date you enter, both ends of the window included. For advice on your own
            case, ask an immigration attorney.
          </p>
        </Fold>
      </FoldList>{" "}
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/uscis-processing-times/i-821d", label: "I-821D processing time", note: "USCIS's median and backlog, quarter by quarter" },
          { href: "/tps", label: "TPS countries and dates", note: "every TPS country, when its TPS ends, and re-registration" },
          { href: "/uscis-case-status", label: "USCIS case status", note: "read your receipt on USCIS's own Case Status page" },
        ]}
      />
    </div>
  );
}
