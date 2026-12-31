import type { Metadata } from "next";
import { PAROLE_TRAVEL_ANSWER, PAROLE_TRAVEL_QUESTION } from "@/lib/paroleTravel";
import { ShareFormDates } from "@/components/community/ShareFormDates";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { Fold, FoldList } from "@/components/data/Fold";
import { GuidesFor } from "@/components/content/GuidesFor";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { DacaRenewalCalculator } from "@/components/tools/DacaRenewalCalculator";
import { DacaHolders, DacaRequestsByYear } from "@/components/uscis/DacaFigures";
import { DacaApprovedMonths, DacaFiledWeek } from "@/components/uscis/DacaRecord";
import { WeeklyWaits } from "@/components/uscis/WeeklyWaits";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { dacaPostedTimes } from "@/lib/caseStepFigures";
import { getDacaActive, getDacaRequests } from "@/lib/db/uscisFigures";
import { getWeeklyWaits } from "@/lib/db/uscisDecisions";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { FIRST_REQUESTS, NO_FORECAST, NO_FORECAST_TEST, approvedWithin, besideUscis } from "@/lib/dacaRecord";
import { FinePrint } from "@/components/data/FinePrint";
import { SideBySide } from "@/components/content/SideBySide";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { LinkRows } from "@/components/data/LinkRows";
import { formatInt } from "@/lib/format";
import { formatShareOf } from "@convex/lib/format";
import { openGraphBaseNoImage } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { getFAQPageSchema } from "@/lib/structuredData";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { monthsPhrase, pickFormRow } from "@/lib/uscisQuarterlyShape";
import { WEEKLY_WAITS_ID, waitsOf } from "@/lib/weeklyWaits";
import { DACA_PAGE, INITIAL_REQUESTS_WORDS, RENEWAL_EARLIEST_DAYS, RENEWAL_LATEST_DAYS } from "@convex/lib/daca";
import { longDate } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";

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

/** USCIS's own words on when to renew, from its DACA page, read again on the day below. */
const WHEN_WORDS =
  "As USCIS has long recommended, we strongly encourage DACA recipients to submit your DACA renewal request to us between 120 and 150 days (4 to 5 months) before the expiration date located on your current Form I-797 DACA approval notice. Filing during this window reduces the risk that your current period of DACA and employment authorization will expire before you receive a decision on your renewal request. Please note that filing earlier than 150 days before your current DACA expiration date will not result in a faster decision.";
const WHEN_READ = "December 24, 2026";

const TIME_LINKS = [
  { href: "/uscis-processing-times/i-821d", title: "Every quarter of I-821D processing time and backlog" },
  { href: "/uscis-processing-times/i-821d#sample", title: "How far USCIS has got with I-821Ds, month by month" },
  { href: "/uscis-processing-times/i-821d#posted-follow", title: "Email me when USCIS posts a new I-821D time" },
];

/** What the court's order leaves open, as USCIS describes it (COURT_WORDS and INITIAL_REQUESTS_WORDS). */
const COURT_SIDES = [{ name: "Renewals" }, { name: "First-time requests" }];
const courtCell = (text: string, tint: "good" | "bad") => ({ text, tint });
const COURT_ROWS = [
  { what: "USCIS accepts them", cells: [courtCell("Yes", "good"), courtCell("Yes", "good")] },
  { what: "USCIS processes them", cells: [courtCell("Yes", "good"), courtCell("No", "bad")] },
];

export default async function DacaPage() {
  const today = easternDay();
  // Every read but the weekly record throws on a failure, so the page keeps its last good render.
  const [posted, quarter, byCountry, byState, requests, allWaits] = await Promise.all([
    getUscisPosted(),
    getUscisFormQuarter(),
    getDacaActive("country"),
    getDacaActive("state"),
    getDacaRequests(),
    getWeeklyWaits().catch(softFail("daca.waits", null)),
  ]);
  const waits = waitsOf(allWaits, "I-821D");
  const record = allWaits?.records?.["I-821D"] ?? null;
  const within = record ? [RENEWAL_LATEST_DAYS, RENEWAL_EARLIEST_DAYS].map((n) => approvedWithin(record, n)).filter((w) => w !== null) : [];
  const renewal = dacaPostedTimes(posted, today)?.i821d.renewal ?? null;
  const i821d = quarter ? pickFormRow(quarter.forms, { form: "I-821D" }) : null;

  const windowLine = `USCIS recommends filing your DACA renewal ${RENEWAL_LATEST_DAYS} to ${RENEWAL_EARLIEST_DAYS} days before your DACA ends.`;
  const renewalLead = renewal ? `USCIS's posted time for a renewal: ${monthsPhrase(renewal.min)} (${day(renewal.postedOn)}).` : null;
  const renewalTime = renewal
    ? `USCIS's posted time for a renewal is ${monthsPhrase(renewal.min)} at ${renewal.where} (posted ${day(renewal.postedOn)}).`
    : null;
  const median = i821d?.medianMonths
    ? `Half of the I-821Ds USCIS decided in the quarter to ${day(quarter!.quarterEnd)} took ${monthsPhrase(i821d.medianMonths)} or less.`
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
  const dacaPage = (
    <a href={DACA_PAGE.url} {...EXTERNAL} className="link">
      {`USCIS's DACA page, read ${WHEN_READ}`}
    </a>
  );

  const answer = renewalLead ? `${windowLine} ${renewalLead}` : windowLine;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <header>
        <PagePicture name="shield" />{" "}
        <h1 className={PAGE_TITLE}>DACA renewal: when to file and how long it takes</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{answer}</KeepWhole>
        </p>{" "}
        <AnswerShare line={answer} path="/daca" />
      </header>{" "}
      <section className="mt-10" aria-label="Your renewal window">
        <DacaRenewalCalculator record={record} />
      </section>{" "}
      <StageClosingBox stage="protected" source="daca" className="mt-8 max-w-5xl" />{" "}
      {record ? (
        <>
          <section id="approvals" className="mt-12 scroll-mt-24" aria-labelledby="approvals-title">
            <h2 id="approvals-title" className={SECTION_TITLE}>
              Which filing months USCIS is approving now
            </h2>{" "}
            <SearchParamsBoundary>
              <DacaApprovedMonths record={record} note={<><KeepWhole>{FIRST_REQUESTS}</KeepWhole> {dacaPage}.</>} />
            </SearchParamsBoundary>
          </section>{" "}
          <section id="filed" className="mt-12 scroll-mt-24" aria-labelledby="filed-title">
            <h2 id="filed-title" className={SECTION_TITLE}>
              How people who filed when you did are doing
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed">
              <KeepWhole>{`${NO_FORECAST} Here's what happened to requests received the same week as yours.`}</KeepWhole>
            </p>{" "}
            <FinePrint summary="How we tested this" className="mt-1">
              <p>
                <KeepWhole>{NO_FORECAST_TEST}</KeepWhole>
              </p>
            </FinePrint>{" "}
            <DacaFiledWeek record={record} />{" "}
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              <KeepWhole>{[`These are the ${withIoeNumbers("I-821Ds")} on the USCIS receipts we check.`, besideUscis(record)].filter(Boolean).join(" ")}</KeepWhole>
            </p>
          </section>{" "}
          <section id="not-filed" className="mt-12 scroll-mt-24" aria-labelledby="not-filed-title">
            <h2 id="not-filed-title" className={SECTION_TITLE}>
              If you haven&apos;t filed yet
            </h2>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed">
              <p>
                <KeepWhole>{`File ${RENEWAL_LATEST_DAYS} to ${RENEWAL_EARLIEST_DAYS} days before your DACA ends. Filing earlier won't get a faster decision.`}</KeepWhole>
              </p>{" "}
              <FinePrint summary="What USCIS says">
                <p>
                  <KeepWhole>{`“${WHEN_WORDS}”`}</KeepWhole> {dacaPage}.
                </p>
              </FinePrint>{" "}
              {within.length ? (
                <ul className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
                  {within.map((w) => (
                    <li key={w.days} className="border-2 border-border bg-card p-4">
                      <p className="font-heading text-3xl font-bold tabular-nums">{formatShareOf(w.approved, w.filed)}</p>{" "}
                      <p className="mt-1 font-semibold">{`approved within ${w.days} days`}</p>{" "}
                      <p className="mt-1 text-sm leading-snug text-muted-foreground">
                        <KeepWhole>{`${formatInt(w.approved)} of ${formatInt(w.filed)} requests we checked, received ${day(w.from)} to ${day(w.to)}`}</KeepWhole>
                      </p>{" "}
                    </li>
                  ))}
                </ul>
              ) : null}{" "}
              <p>
                <KeepWhole>{"Enter the day your DACA ends at the top of this page to see the same count for the days you have left."}</KeepWhole>
              </p>
            </div>
          </section>{" "}
          {waits ? (
            <section id={WEEKLY_WAITS_ID} className="mt-12 scroll-mt-24" aria-labelledby={`${WEEKLY_WAITS_ID}-title`}>
              <SearchParamsBoundary>
                <WeeklyWaits waits={waits} />
              </SearchParamsBoundary>
            </section>
          ) : null}{" "}
        </>
      ) : null}
      <section id="time" className="mt-12 scroll-mt-24" aria-labelledby="time-title">
        <h2 id="time-title" className={SECTION_TITLE}>
          How long a renewal takes
        </h2>{" "}
        <FigureRow className="mt-4">
          {renewal ? (
            <Figure kind="official" label="Posted time for a renewal" value={monthsPhrase(renewal.min)} note={`At ${renewal.where}, posted ${day(renewal.postedOn)}.`} />
          ) : null}{" "}
          {i821d?.medianMonths ? (
            <Figure kind="official" label="Typical for those decided" value={monthsPhrase(i821d.medianMonths)} note={`I-821Ds USCIS decided in the quarter to ${day(quarter!.quarterEnd)}.`} />
          ) : null}{" "}
          {i821d?.medianMonths && i821d.pending !== null ? (
            <Figure kind="official" label="Waiting at the quarter's end" value={formatInt(i821d.pending)} note="First requests included: USCIS accepts them but doesn't process them." />
          ) : null}
        </FigureRow>{" "}
        <LinkRows className="mt-4 max-w-2xl" rows={TIME_LINKS} />{" "}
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
      <section id="your-dates" aria-labelledby="your-dates-title" className="mt-12 scroll-mt-24">
        <h2 id="your-dates-title" className={SECTION_TITLE}>
          Add your DACA dates
        </h2>{" "}
        <ShareFormDates form="I-821D" className="mt-2" />
      </section>{" "}
      <DacaRequestsByYear requests={requests} />{" "}
      <DacaHolders byCountry={byCountry} byState={byState} />{" "}
      <section id="courts" className="mt-12 scroll-mt-24" aria-labelledby="courts-title">
        <h2 id="courts-title" className={SECTION_TITLE}>
          Where the courts leave DACA
        </h2>{" "}
        <SideBySide
          sides={COURT_SIDES}
          rows={COURT_ROWS}
          note={
            <>
              <a href={DACA_PAGE.url} {...EXTERNAL} className="link">
                {`USCIS's DACA page, last updated ${PAGE_UPDATED}`}
              </a>
              . The ruling is the U.S. Court of Appeals for the Fifth Circuit&apos;s, issued January 17, 2025.
            </>
          }
        />{" "}
        <FinePrint summary="USCIS's own words">
          <p>
            <KeepWhole>{`“${COURT_WORDS} ${INITIAL_REQUESTS_WORDS}”`}</KeepWhole>
          </p>
        </FinePrint>
      </section>{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>Questions</h2>{" "}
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
            {record
              ? ` The approvals by filing month and what became of each week's filings${waits ? ", and the weekly waits," : ""} are counted by us, from the USCIS receipts we check. Most take the day USCIS received them from the receipt numbers around them, which can be a day or two off.`
              : ""}
          </p>
        </Fold>
      </FoldList>{" "}
      <GuidesFor page="/daca" />{" "}
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/uscis-processing-times/i-821d", label: "I-821D processing time", note: "USCIS's typical time and backlog, quarter by quarter" },
          { href: "/tps", label: "TPS countries and dates", note: "every TPS country, when its TPS ends, and re-registration" },
          { href: "/uscis-case-status", label: "USCIS case status", note: "read your receipt on USCIS's own Case Status page" },
        ]}
      />
    </div>
  );
}
