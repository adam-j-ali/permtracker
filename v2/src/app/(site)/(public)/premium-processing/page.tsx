import { searchOn } from "@/lib/search/switch";
import { MoreText } from "@/components/data/MoreText";
import { PhoneFold } from "@/components/ui/phone-fold";
import { FinePrint } from "@/components/data/FinePrint";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon, ArrowsClockwiseIcon, StampIcon, WarningIcon } from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { SectionNext } from "@/components/board/perm/BoardParts";
import { PageSection } from "@/components/data/PageSection";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { LinePicture } from "@/components/tools/LinePicture";
import { PremiumClock } from "@/components/tools/PremiumClock";
import { ShareLine } from "@/components/updates/ShareLine";
import { PremiumRequests } from "@/components/uscis/PremiumRequests";
import { PremiumSpeed } from "@/components/uscis/PremiumSpeed";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CrumbData } from "@/components/seo/CrumbData";
import { getPremiumRequests } from "@/lib/db/uscisQuarterly";
import { getPremiumSpeed, getSamplePremium } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDollars, formatInt, formatShareOf } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FEE_SCHEDULE } from "@/lib/perm";
import { PREMIUM_GUIDE, PREMIUM_PAGE_FAQS, PREMIUM_ROWS } from "@/lib/premiumPage";
import { DHS_PREMIUM_REFUNDS, premiumMeasured, premiumReallyTakes } from "@/lib/premiumSample";
import { SITE_URL } from "@/lib/constants/site";
import { softFail } from "@/lib/softRead";
import { premiumSpeed } from "@/lib/premiumSpeed";
import { packPremium } from "@/lib/uscisLoads";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { longDate } from "@convex/lib/months";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { PagePicture } from "@/components/ui/page-picture";
import { FoldCaret } from "@/components/data/Fold";

/**
 * "Premium processing": what every form that has it promises, side by side. Each filing's business days, the day they
 * start from, the fee and how often DHS says USCIS missed them, from the one clock (convex/lib/perm premiumClock.ts),
 * the one fee schedule (greenCardFees.ts) and DHS's own counts (premiumSample.ts), with a link to the form's page,
 * where our sample's own figures are. The guide on the I-140 explains one form; this compares them all.
 */

const PATH = "/premium-processing";
const NAME = "Premium processing";
const TITLE = "Premium Processing Fee, Days and Refund";
const DESCRIPTION =
  "Which USCIS forms have premium processing, how many business days each gives, the I-907 fee, when the clock starts and when USCIS refunds it.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-processing-times",
);

const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

const NEXT = [
  { href: PREMIUM_GUIDE, label: "Premium processing on an I-140, step by step" },
  { href: "/uscis-processing-times/i-140", label: "The I-140 wait without premium processing" },
  { href: "/tools/green-card-fees", label: "Every fee from PERM to the green card" },
  { href: "/uscis-filing-fees", label: "What USCIS charges to file each form" },
  { href: "/uscis-case-status", label: "Look up a receipt and see where its premium clock stands" },
  { href: "/guides/uscis-expedite-request", label: "No premium for your form? When USCIS will expedite" },
] as const;

// USCIS posts the requests file once a quarter.
export const revalidate = 604800;

export default async function PremiumProcessingPage() {
  const total = DHS_PREMIUM_REFUNDS.total;
  const requests = packPremium(await getPremiumRequests().catch(softFail("premium-processing.getPremiumRequests", [])));
  const newest = requests.at(-1);
  // What our sample measured, on the form's first card: USCIS's page never says which kind an I-129 or I-140 is.
  const sample = await getSamplePremium().catch(softFail("premium-processing.getSamplePremium", null));
  const speed = await getPremiumSpeed().catch(softFail("premium-processing.getPremiumSpeed", null));
  const view = premiumSpeed(speed);
  const usual = view ? ([view.low, view.high] as const) : null;
  const firstOf = new Set(PREMIUM_ROWS.filter((r, i, all) => all.findIndex((x) => x.form === r.form) === i).map((r) => r.key));
  const measuredOf = (r: (typeof PREMIUM_ROWS)[number]) => (firstOf.has(r.key) ? premiumMeasured(sample, r.form) : null);
  const anyMeasured = PREMIUM_ROWS.some((r) => measuredOf(r) !== null);
  const really = premiumReallyTakes(sample);
  const longest = Math.max(...PREMIUM_ROWS.map((r) => r.days));
  const faqs = [...(really ? [really] : []), ...PREMIUM_PAGE_FAQS];
  // One line for a group chat, about the I-140, the petition most readers here file. DHS's count is of refunds, which
  // isn't the same as every case acted on in time, so the line says what was counted.
  const i140 = PREMIUM_ROWS.find((r) => r.key === "i140")!;
  const i140Long = PREMIUM_ROWS.find((r) => r.key === "i140-long")!;
  const refunds = DHS_PREMIUM_REFUNDS.forms["I-140"];
  const refundShare = formatShareOf(refunds.refunds, refunds.requests);
  const longDays = `${i140Long.days} for an EB-1C or national interest waiver`;
  const shareWords = `Premium processing on an I-140 costs ${formatDollars(i140.fee)} and gives USCIS ${i140.days} business days (${longDays}). DHS counted refunds on ${refundShare} of I-140 requests, over ${DHS_PREMIUM_REFUNDS.years}.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={PATH} name={NAME} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <header>
        <PagePicture name="wait" />{" "}
        <h1 className={PAGE_TITLE}>{NAME}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(
            "Pay an extra fee with Form I-907, and USCIS has to act in 15, 30 or 45 business days or give the fee back.",
          )}
        </p>
      </header>{" "}
      <PremiumSpeed doc={speed} className="mt-6" />{" "}
      <PageSection id="clock" title="When will yours come back?" lede="Enter the day USCIS received it. Weekends and federal holidays are left out.">
        <PremiumClock everyForm inAddress usual={usual} />
      </PageSection>{" "}
      <SectionNext label="Follow by email" steps={[{ href: "/uscis-case-status", label: "Email me when my receipt's status changes" }]} />{" "}
      <ul aria-label="Premium processing by form" className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PREMIUM_ROWS.map((r) => ({ r, measured: measuredOf(r) })).map(({ r, measured }) => (
          <li key={r.key} className="object flex min-w-0 flex-col p-5">
            <h2 className="font-heading text-lg font-bold">{keepWhole(r.name)}</h2>{" "}
            <p className="mt-1 text-sm text-soft">{keepWhole(r.who)}</p>{" "}
            <p className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-heading text-3xl font-bold tabular-nums">
                {r.days} <span className="text-base font-semibold">business days</span>
              </span>{" "}
              <span className="text-base font-semibold tabular-nums">{`Fee ${formatDollars(r.fee)}`}</span>
            </p>{" "}
            {/* The days drawn on one scale, so the three promises compare at a glance; the number is printed above. */}
            <div aria-hidden="true" className="mt-2 h-4 bg-tint">
              <div className="h-full bg-data-info-ink" style={{ width: `${(r.days / longest) * 100}%` }} />
            </div>{" "}
            {measured ? (
              <p className="mt-3 text-base">
                Usually decided in <b>{measured.decided}</b>{" "}
                {measured.onTime ? <span className="block text-sm text-soft">{`USCIS acted in time on ${measured.onTime} `}</span> : null}
              </p>
            ) : null}{" "}
            <details className="group/fold group mt-1">
              <summary className="link inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-base font-semibold [&::-webkit-details-marker]:hidden">
                When the clock starts <FoldCaret />
              </summary>{" "}
              <p className="text-base">{keepWhole(r.fromPrerequisites ? "Once USCIS has everything it needs to decide, which can be after the I-907 arrives." : "The day USCIS receives the I-907 and its fee.")}</p>
            </details>{" "}
            <p className="mt-auto pt-3">
              <IntentLink href={r.href} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
                {keepWhole(r.link)} <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
              </IntentLink>
            </p>
          </li>
        ))}
      </ul>{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        {"The premium fee comes on top of the form's own fee, and USCIS can pause the service for a form, so check its page before you pay."}
      </p>{" "}
      <FinePrint summary="Where the days and fees come from" className="max-w-3xl">
        <p>
          {keepWhole("The days are from 8 CFR 106.4(e), on the ")}
          <a href="https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-106/section-106.4" {...outside} className="link">
            eCFR
          </a>
          {". The fees are on "}
          <a href={FEE_SCHEDULE.source} {...outside} className="link">
            USCIS&apos;s fee schedule
          </a>
          {`, edition ${FEE_SCHEDULE.edition}, read ${formatAsOf(FEE_SCHEDULE.i907ReadIso)}.`}
        </p>{" "}
        {anyMeasured && sample ? (
          <p>{`How long a decision usually takes is from our large sample of USCIS receipts, as of ${longDate(sample.as_of)}, and counts every premium petition on that form together.`}</p>
        ) : null}
      </FinePrint>{" "}
      <PhoneFold phoneOnly plain className="mt-4" title={<span className="font-bold"><KeepWhole>{"Share the I-140 figure"}</KeepWhole></span>}>
      <ShareLine
        quiet
        className="mt-2"
        event="board_line_shared"
        line={`${shareWords} ${SITE_URL}${PATH}`}
        day={DHS_PREMIUM_REFUNDS.asOf}
        picture={
          <LinePicture
            spec={{
              kind: "figure",
              kicker: "USCIS premium processing",
              title: "Form I-140",
              value: String(i140.days),
              unit: "business days",
              under: [`Fee ${formatDollars(i140.fee)}`, `${i140Long.days} days for an EB-1C or NIW petition`, `DHS counted refunds on ${refundShare} of requests, ${DHS_PREMIUM_REFUNDS.years}`],
            }}
            line={shareWords}
            file="premium-i140"
            event="board_line_shared"
            day={DHS_PREMIUM_REFUNDS.asOf}
          />
        }
      />
      </PhoneFold>{" "}
      <PageSection id="refund" title="When you get the fee back" lede="USCIS refunds the premium fee when its last day passes and it hasn't acted. It still decides the case.">
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          <ul className="space-y-2">
            {[
              { Icon: StampIcon, head: "What counts as acting", text: "Acting means an approval, a denial, a request for evidence or a notice of intent to deny." },
              { Icon: ArrowsClockwiseIcon, head: "An RFE restarts the clock", text: "A request for evidence counts, so there's no refund for one. It stops the clock, and a whole new period starts the day USCIS receives your answer." },
              { Icon: WarningIcon, head: "One exception", text: "There's one exception. If USCIS opens a fraud investigation, it can keep the fee without telling you." },
            ].map(({ Icon, head, text }) => (
              <li key={head} className="flex gap-3 border-2 border-border bg-card p-3">
                <Icon className="size-8 shrink-0" weight="duotone" aria-hidden="true" />{" "}
                <span className="min-w-0">
                  <span className="block font-bold">{head}</span>{" "}
                  <span className="block">{keepWhole(text)}</span>
                </span>
              </li>
            ))}
          </ul>{" "}
          <MoreText gist={`Refunds are rare: ${formatShareOf(total.refunds, total.requests)} of requests a year.`}>
            <p>
              {`DHS counted ${formatInt(total.refunds)} a year out of ${formatInt(total.requests)} requests over ${DHS_PREMIUM_REFUNDS.years}. The count is in its `}
              <a href={DHS_PREMIUM_REFUNDS.source} {...outside} className="link">
                proposed rule
              </a>
              {` of ${formatAsOf(DHS_PREMIUM_REFUNDS.asOf)}.`}
            </p>
          </MoreText>
        </div>{" "}
        <dl className="mt-5 grid max-w-3xl grid-cols-1 gap-x-8 sm:grid-cols-2">
          {Object.entries(DHS_PREMIUM_REFUNDS.forms).map(([form, f]) => (
            <div key={form} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b-2 border-border py-2">
              <dt>{keepWhole(form)}</dt>{" "}
              <dd className="tabular-nums">
                <b>{formatShareOf(f.refunds, f.requests)}</b>{" "}
                <span className="text-sm text-soft">{`${formatInt(f.refunds)} of ${formatInt(f.requests)} a year`}</span>
              </dd>
            </div>
          ))}
        </dl>
      </PageSection>{" "}
      {newest ? (
        <PageSection
          id="requests"
          title="Premium requests USCIS received"
          lede={`In the quarter ending ${longDate(newest.end)}, USCIS received ${formatInt(newest.total)} premium processing requests: ${formatInt(newest.concurrent)} filed with the petition and ${formatInt(newest.upgrade)} added to one already pending.`}
        >
          <SearchParamsBoundary>
            <PremiumRequests quarters={requests} search={searchOn()} />
          </SearchParamsBoundary>
        </PageSection>
      ) : null}{" "}
      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NEXT.map((l) => (
            <li key={l.href}>
              <IntentLink href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                <KeepWhole>{l.label}</KeepWhole>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      </PageSection>{" "}
      <section className="mt-12" aria-labelledby="faq-h" id="questions">
        <h2 id="faq-h" className={SECTION_TITLE}>
          Questions
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}
      <DataProvenance datasets={["uscis-posted-times", ...(speed?.weeks.length ? (["uscis-sample"] as const) : []), ...(newest ? (["uscis-i907-premium"] as const) : [])]} />
    </div>
  );
}
