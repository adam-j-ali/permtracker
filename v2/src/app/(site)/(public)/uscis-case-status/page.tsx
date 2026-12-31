import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";
import { ArrowRightIcon, ArrowSquareOutIcon, WarningIcon } from "@phosphor-icons/react/ssr";

import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageBasics } from "@/components/data/PageBasics";
import { FaqList } from "@/components/tools/FaqList";
import { TimelinePictureLink } from "@/components/tools/TimelinePictureLink";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { SavedReceipts } from "@/components/tools/SavedReceipts";
import { CaseNumberPost } from "@/components/consular/CaseNumberPost";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { ExampleReceipt } from "@/components/uscis/ExampleReceipt";
import { FiledBeforeYours } from "@/components/uscis/FiledBeforeYours";
import { SameMonthStillOpen } from "@/components/uscis/SameMonthStillOpen";
import { RememberReceipt } from "@/components/uscis/YourReceipt";
import { ReceiptSampleNote } from "@/components/uscis/ReceiptSampleNote";
import { StepBothSources } from "@/components/community/StepBothSources";
import type { StepGroup } from "@/lib/reportedSummary";
import { NextStatusCard } from "@/components/uscis/NextStatuses";
import { PremiumStatusCard } from "@/components/uscis/PremiumStatusCard";
import { easternDay } from "@/lib/time";
import { OwnPostedTimeCard } from "@/components/uscis/OwnPostedTime";
import { ApprovedNow } from "@/components/uscis/ApprovedNow";
import { OddsLikeYours } from "@/components/uscis/OddsLikeYours";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { QueuedBlockLine } from "@/components/uscis/QueuedBlockLine";
import { ReceiptStatusCard } from "@/components/uscis/ReceiptStatusCard";
import { statusHref } from "@/lib/uscisStatusPages";
import { TrackerGrid } from "@/components/uscis/TrackerGrid";
import { trackerHref } from "@/lib/uscisFormFaces";
import { approvedNow } from "@/lib/approvedNow";
import { getMonthSoFar } from "@/lib/db/uscisDecisions";
import { getReceiptLastStatus, getReceiptVisits, getSampleNext, getSampleSteps } from "@/lib/db/uscisSample";
import { softFail } from "@/lib/softRead";
import { receiptRoad } from "@/lib/uscisSteps";
import { isOpenGroup, QUEUED_READ_MINUTES, RECEIPT_LAST_STATUS_SHOWN } from "@/lib/uscisSample";
import { TypedReceiptBeacon } from "@/components/uscis/TypedReceiptBeacon";
import { UscisStatusResult } from "@/components/tools/UscisStatusResult";
import { ReceiptTelegramAlert } from "@/components/tools/TelegramAlert";
import { ReceiptPushAlert } from "@/components/tools/UscisPushAlerts";
import { UscisWatchForm } from "@/components/tools/UscisWatchForm";
import { LookupFollowBox } from "@/components/tools/LookupFollowBox";
import { LookupQuestion } from "@/components/tools/LookupQuestion";
import { carriedReceipt } from "@/lib/carriedCase";
import { watchableReceipt } from "@convex/lib/uscisWatch";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { normaliseCaseNumber } from "@/lib/caseNumberShape";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import {
  RECEIPT_PREFIXES,
  decodeReceipt,
  STATE_NUMBER_MESSAGE,
  STATE_STATUS_URL,
  stateCaseNumber,
  normaliseReceipt,
  readPartialReceipt,
  type ReceiptDigits,
  receiptOfficeLine,
  wrongReceipt,
} from "@/lib/uscis/receipt";
import { formatInt } from "@/lib/format";
import { inSandboxSession } from "@/lib/uscis/sandboxSession";
import { uscisPublic } from "@/lib/uscis/torchClient";
import { MoreText } from "@/components/data/MoreText";
import { FinePrint } from "@/components/data/FinePrint";
import { Fold, FoldList } from "@/components/data/Fold";
import { buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { SandboxLookup } from "./SandboxLookup";
import { USCIS_STATUS_FRAME } from "./frame";
import { UscisStatusAlso, UscisStatusHeading, UscisStatusIntro } from "./UscisStatusShell";
import { GuidesFor } from "@/components/content/GuidesFor";
import { SilentUpdateLink } from "@/components/uscis/SilentUpdateLink";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * A USCIS receipt number in; what it encodes, and (with USCIS's API keys on
 * the deployment) the case status from USCIS's Case Status API.
 *
 * TWO STATES, BOTH HONEST. Until production keys exist on the deployment
 * (sandbox keys don't count: the sandbox knows only test receipts), the page decodes the receipt (prefix, office, the
 * conventional reading of the digits) and hands the reader to USCIS's own
 * status page and to Emma. It shows no status at all and says nothing about
 * access it does not have (round 3, Oct 15 2026: a page promising a lookup it
 * cannot make read as broken). With the keys present, the client half asks
 * `/api/uscis-case-status`, which carries every guard.
 *
 * The two links to USCIS's own tools are in uscis.gov's blue (#1A4480, read
 * from its stylesheet Oct 15 2026; white on it measures 10:1). Only those: the
 * owner tried the whole page in navy and kept the rest as every other page.
 *
 * WHY A SEPARATE PAGE FROM `/perm-case-status`. Different agency, different
 * record, different lookup, different terms of use. One page that reads both
 * is how a P-100 row leaked into the PERM table. The DOL page recognises a
 * receipt and redirects here; this page recognises a DOL number and points
 * back.
 *
 * `?receipt=` results are `noindex` for the same reasons `?case=` is on the
 * DOL page: an unbounded crawl space of federal identifiers. The bare path is
 * canonical on every variant.
 */

const TITLE = "USCIS Case Status Tracker by Receipt Number";
const DESCRIPTION =
  "USCIS case status for an H-1B, I-140, I-485 or any receipt: the last status we saw, an email when it changes, and how many ahead are still open.";

const USCIS_STATUS_URL = "https://egov.uscis.gov/casestatus/landing.do";
const USCIS_EMMA_URL = "https://www.uscis.gov/tools/meet-emma-our-virtual-assistant";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ receipt?: string }>;
}): Promise<Metadata> {
  const { receipt: raw } = await searchParams;
  const hasReceipt = typeof raw === "string" && raw.trim().length > 0;
  return withSocialCard({
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/uscis-case-status" },
    ...(hasReceipt ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      ...openGraphBase,
      title: `${TITLE} | PERM Tracker`,
      description: DESCRIPTION,
      url: "/uscis-case-status",
    },
  }, "uscis-case-status");
}

function faqsFor(enabled: boolean) {
  return [
    {
      q: "What is a USCIS receipt number?",
      a: "The 13-character identifier USCIS assigns to a filing: three letters and ten digits, like EAC3512345678. USCIS's glossary says the letters are the office that took the case (EAC, WAC, LIN, SRC, NBC, MSC or IOE) and the ten digits are the number itself. It's the key to the case at USCIS, the way a G-100 number is the key to a PERM case at the Department of Labor.",
    },
    {
      q: "Where do I find my receipt number?",
      a: "At the top of the I-797 notice USCIS mailed after the filing was accepted, and on every later notice about the same case. If the filing went through a USCIS online account, the receipt starts with IOE and is shown in the account. The employer's attorney has it if you don't.",
    },
    {
      q: "Does this page show my case status?",
      a: enabled
        ? "Yes. It asks USCIS's Case Status API for the receipt you type and shows USCIS's own status text and dates, with the time we last heard from USCIS printed beside them. A copy under six hours old is answered from our record, without asking USCIS again."
        : RECEIPT_LAST_STATUS_SHOWN ? "Yes. For a receipt we've checked, it shows the last status we saw and the day we saw it. A number we haven't checked yet joins our checks, and its status usually shows here within about " + QUEUED_READ_MINUTES + " minutes. For today's answer, USCIS Case Status Online answers every receipt, and Emma, USCIS's virtual assistant, answers questions about a case. Both are linked on this page."
        : "No. It reads what the receipt number encodes. For the status itself, USCIS Case Status Online answers every receipt, and Emma, USCIS's virtual assistant, answers questions about a case. Both are linked on this page.",
    },
    {
      q: "Is this the same as my PERM case number?",
      a: "No. A PERM case number (G-100-26125-868956) is the Department of Labor's record of the labor certification. A USCIS receipt number is USCIS's record of the petition filed after it, most often the I-140, or of the I-485 filed after that. Each agency answers only its own number. Type a DOL number here and this page sends you to the PERM lookup.",
    },
    {
      q: "What do the digits mean?",
      a: "USCIS doesn't publish a reading of them. On a number that starts with a center's letters, practitioners read the digits in three parts: the federal fiscal year (two digits), the day of that year (three) and a sequence number (five). A 9 right after the year marks another series: a count for the year at a USCIS lockbox, the office that takes in paper filings, so there's no day to read. IOE numbers count up in one run and don't name a year or a day. This page shows each reading and labels it, because USCIS hasn't confirmed any of them.",
    },
    {
      q: "Can you email me when my USCIS case changes?",
      a: "Yes. Look up your receipt, then add your email under the answer. We email you when its status changes, usually within the hour. You confirm by email first, every email says when we checked, and one click stops it.",
    },
    {
      q: "Do you store the receipt number I type in?",
      a: enabled
        ? "A lookup keeps the receipt and nothing about you: each one sends the receipt number to USCIS and keeps what comes back, the form type, the status text, the dated history and the time of the lookup, for twelve months after the last lookup of that receipt, or less on request. If you ask us to email you about a receipt, we keep it with your email address until you stop. Section 18 of the privacy policy states exactly this."
        : "A lookup doesn't store it. The number sits in the page's address so you can bookmark or share the result, and decoding it asks nothing of USCIS. A list you save stays in your own browser. If you ask us to email you about a receipt, we keep it with your email address until you stop, as section 18 of the privacy policy says.",
    },
  ];
}

const READING = [
  {
    href: "/perm-case-status",
    label: "Check a PERM case at DOL",
    note: "The other half of the same process: the labor certification that comes before the I-140.",
  },
  {
    href: "/uscis-processing-times/i-140#queue",
    label: "The I-140 queue",
    note: "USCIS's published I-140 volumes and processing times, which is what a receipt number is waiting in.",
  },
  {
    href: "/tools/i485-queue-position#i485-ahead",
    label: "Your place in the green card line",
    note: "Where a priority date stands in USCIS's own pending inventory.",
  },
] as const;

const link = "font-bold underline underline-offset-2 hover:text-primary";

/** The forms whose step people report and an agency times: their receipt shows both beside its answer. */
const STEP_OF_FORM: Partial<Record<string, StepGroup>> = { "I-130": "i130", "I-140": "i140", "I-485": "i485" };

export default async function UscisCaseStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ receipt?: string }>;
}) {
  const { receipt: raw } = await searchParams;
  const typed = typeof raw === "string" ? raw.slice(0, 60) : "";
  const trimmed = typed.trim();
  // USCIS's demo, in the admin's own browser: the same form and the same answer, asked of USCIS's test system, with
  // none of the parts below that keep, follow or count a number.
  if (await inSandboxSession()) return <SandboxLookup typed={trimmed} />;
  const enabled = uscisPublic();

  // A DOL number belongs on the other page. Checked FIRST, so a G-100 typed
  // here is routed rather than reported as a bad receipt. An A-number written with dashes starts the same way.
  const dolNumber =
    trimmed.length > 0 && /^[A-Z]-\d/i.test(trimmed) && readPartialReceipt(trimmed).otherKind !== "a-number"
      ? (normaliseCaseNumber(trimmed) ?? trimmed.toUpperCase())
      : null;
  // A State Department case number has a receipt's length and nothing at USCIS: said so, and never sent there.
  const stateNumber = dolNumber ? null : stateCaseNumber(trimmed);
  const receipt = !dolNumber && !stateNumber && trimmed.length > 0 ? normaliseReceipt(trimmed) : null;
  // A masked receipt reads as one, but only a whole number can be watched.
  const watchable = receipt ? watchableReceipt(receipt) : null;
  const decoded = receipt ? decodeReceipt(receipt) : null;
  // Anything typed gets its answer right under the box, whichever agency's number it is and even when it's no number.
  const asked = trimmed.length > 0;
  const wrong = asked && !dolNumber && !stateNumber && receipt === null ? wrongReceipt(trimmed) : null;
  // The answer first (Nov 29 2026): our sample's last status for this exact number, or the card that says it's queued.
  const showSample = !enabled && watchable !== null && RECEIPT_LAST_STATUS_SHOWN;
  const seen = showSample && watchable ? await getReceiptLastStatus(watchable).catch(softFail("getReceiptLastStatus", null)) : null;
  // Its road under the card (plan N27 E): every status the sample saw it hold, and how long the next step usually takes;
  // then what cases of its form usually showed next after its status.
  const [visits, stepTimes, nextDoc] =
    seen && watchable
      ? await Promise.all([
          getReceiptVisits(watchable, seen).catch(softFail("getReceiptVisits", null)),
          getSampleSteps().catch(softFail("getSampleSteps", null)),
          getSampleNext().catch(softFail("getSampleNext", null)),
        ])
      : [null, null, null];
  const monthDoc = asked ? null : await getMonthSoFar().catch(softFail("getMonthSoFar", null));
  // A receipt we've seen at one status only has a timeline too: received, where it is, and what's ahead.
  const road = visits
    ? receiptRoad(visits.visits)
    : seen
      ? receiptRoad([{ status: seen.status, grp: seen.grp, firstSeen: seen.since_on || null, lastSeen: seen.checked_on || null, uscOn: seen.usc_on ?? null }])
      : null;
  // What "Save it to my road" carries: the receipt, with the form the sample read when it's one of the road's.
  const roadReceipt = watchable ? carriedReceipt(watchable, seen?.form) : null;

  const faqs = faqsFor(enabled);
  const faqSchema = getFAQPageSchema(faqs);

  const prefixes = Object.entries(RECEIPT_PREFIXES);
  // With a number typed, its answer comes first and the intro goes: it only says what to type.
  // One drawing of the intro, shared with the loading state (UscisStatusShell.tsx).
  const intro = <UscisStatusIntro live={enabled} />;

  return (
    <div className={USCIS_STATUS_FRAME}>
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <UscisStatusHeading />{" "}
        {asked ? null : intro}
      </header>

      <div className="mt-8 border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
        <UscisReceiptForm defaultValue={typed} live={enabled} />
      </div>{" "}
      {asked ? null : <UscisStatusAlso live={enabled} />}{" "}
      {/* With nothing typed, an example of the answer comes next, then the months being approved now. */}
      {asked ? null : <ExampleReceipt today={easternDay()} className="mt-8" />}{" "}
      {monthDoc ? <ApprovedNow month={monthDoc.month} forms={approvedNow(monthDoc)} className="mt-8" /> : null}{" "}
      {asked ? null : <TrackerGrid className="mt-10" />}{" "}
      {asked ? null : <TimelinePictureLink className="mt-10" />}

      {wrong ? (
        <div className="mt-6 flex items-start gap-2 border-2 border-data-warn bg-data-warn/8 px-4 py-3 text-base leading-relaxed text-soft">
          <WarningIcon className="mt-1 h-4 w-4 shrink-0 text-data-warn-ink" weight="fill" aria-hidden="true" />{" "}
          <div>
            <p>
              <b className="font-bold text-data-warn-ink">Nothing was looked up.</b> {keepWhole(wrong.text)}
            </p>{" "}
            {wrong.suggestion ? (
              <IntentLink
                href={`/uscis-case-status?receipt=${wrong.suggestion}`}
                className="link inline-flex min-h-11 items-center font-bold"
              >
                Did you mean {wrong.suggestion}?
              </IntentLink>
            ) : null}
          </div>
        </div>
      ) : null}

      {stateNumber ? (
        <div className="mt-6 bg-tint p-5 border-2 border-border">
          <p className="text-base leading-relaxed">{keepWhole(STATE_NUMBER_MESSAGE)}</p>{" "}
          <CaseNumberPost number={stateNumber} className="mt-2 text-base leading-relaxed" />{" "}
          <p className="mt-3">
            <a href={STATE_STATUS_URL} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>
              Check {stateNumber} at State
            </a>
          </p>{" "}
          <p className="mt-2 flex flex-wrap gap-x-6">
            <IntentLink href="/ceac-visa-status" className="link inline-flex min-h-11 items-center text-base">
              What each status means
            </IntentLink>{" "}
            <IntentLink href="/nvc-processing-times" className="link inline-flex min-h-11 items-center text-base">
              How far NVC has reached
            </IntentLink>
          </p>
        </div>
      ) : null}

      {dolNumber ? (
        <div className="mt-6 bg-tint p-5 border-2 border-border">
          <p className="text-base leading-relaxed">
            <b className="font-bold">That&apos;s a Department of Labor number.</b> USCIS has no record
            under it. DOL does, and the PERM case page reads it.
          </p>{" "}
          <p className="mt-3">
            <IntentLink
              href={`/perm-case-status?case=${encodeURIComponent(dolNumber)}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Look up {dolNumber} at DOL
            </IntentLink>
          </p>
        </div>
      ) : null}

      {showSample && watchable ? <ReceiptStatusCard receipt={watchable} seen={seen} uscisUrl={USCIS_STATUS_URL} meaningHref={seen ? statusHref(nextDoc, seen.status) : null} queuedNote={seen ? null : <QueuedBlockLine receipt={watchable} />} /> : null}
      {road ? <ReceiptRoad road={road} form={seen?.form ?? null} source={visits?.source ?? "moves"} steps={stepTimes} month={seen?.month || null} /> : null}
      {/* A premium status: what it means and where its clock stands, from every status the sample saw. */}
      {seen ? (
        <PremiumStatusCard
          form={seen.form}
          status={seen.status}
          visits={visits?.visits ?? [{ status: seen.status, grp: seen.grp, firstSeen: seen.since_on || null, uscOn: seen.usc_on ?? null }]}
          today={easternDay()}
        />
      ) : null}
      {/* How the people who filed with it did, while it waits; then the box to be told; then what usually comes next. */}
      {seen?.form && seen.month && isOpenGroup(seen.grp) ? <OddsLikeYours form={seen.form} month={seen.month} /> : null}{" "}
      {/* One optional question, then the lookup's box. */}
      {watchable ? <LookupQuestion source="uscis-receipt" className="mt-10" /> : null}{" "}
      {/* The result ends with the lookup's box, where the receipt's email alert always sat (#watch): the alert, or the
          receipt on the person's road, with its form when the sample read one. */}
      {watchable ? (
        <LookupFollowBox
          id="watch"
          kind="receipt"
          className="mt-8 sm:mt-8"
          email={<UscisWatchForm receipt={watchable} source="uscis-case-status" />}
          carried={roadReceipt}
          road={roadReceipt !== null}
          number={watchable}
          ownExtras={
            <>
              <ReceiptPushAlert receipt={watchable} /> <ReceiptTelegramAlert receipt={watchable} />
            </>
          }
        />
      ) : null}{" "}
      {seen ? <NextStatusCard doc={nextDoc} form={seen.form} status={seen.status} /> : null}{" "}
      {enabled && receipt ? (
        <div className="mt-8">
          <UscisStatusResult receipt={receipt} />
        </div>
      ) : null}
      {/* How many cases around it are still open answers the next question, so it sits with the answer. */}
      {receipt ? <RememberReceipt receipt={receipt} /> : null}
      {receipt ? <ReceiptSampleNote receipt={receipt} form={seen?.form ?? null} /> : null}
      {/* Only while it's undecided: a decided case has nobody filed before it to wait on. */}
      {seen?.form && seen.month && isOpenGroup(seen.grp) ? (
        <FiledBeforeYours form={seen.form} month={seen.month} />
      ) : null}
      {seen?.form === "I-130" && seen.month ? (
        <>
          <SameMonthStillOpen form="I-130" month={seen.month} />{" "}
          <I130CategoryNote className="mt-3" />
        </>
      ) : null}
      {/* How long its form is taking, from USCIS's own figure and from people's reports, and the day it can be asked
          about: the next questions after "where is it". */}
      {seen?.form && STEP_OF_FORM[seen.form] ? (
        <StepBothSources
          gate
          foldOnPhone
          groups={[STEP_OF_FORM[seen.form]!]}
          title={`How long the ${seen.form} is taking, from both sides`}
          id="form-both-sources"
        />
      ) : seen?.form ? (
        <OwnPostedTimeCard form={seen.form} grp={seen.grp} month={seen.month ?? null} />
      ) : null}{" "}
      {seen?.form && trackerHref(seen.form) ? (
        <p className="mt-6 text-base">
          <IntentLink href={trackerHref(seen.form)!} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
            {keepWhole(`What each ${seen.form} status means, and what comes next`)}{" "}
            <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
          </IntentLink>
        </p>
      ) : null}{" "}
      {seen?.form ? (
        <p className="mt-6 text-base">
          <IntentLink
            href={`/tools/uscis-case-inquiry?form=${encodeURIComponent(seen.form)}`}
            className="link inline-flex min-h-11 items-center gap-1 font-semibold"
          >
            {keepWhole(`When USCIS decides ${seen.form}s like this one, and the day you can ask about it`)}{" "}
            <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
          </IntentLink>
        </p>
      ) : null}
      {receipt && !seen ? (
        <div className="mt-8">
          <UscisStatusAlso />
        </div>
      ) : null}

      {receipt ? <TypedReceiptBeacon receipt={receipt} /> : null}

      <SavedReceipts current={receipt} />

      {enabled ? null : (
        <div className="mt-8">
          <CheckWithUscis />
        </div>
      )}

      {/* What the letters and digits name is reference: folds. */}
      <FoldList className="mt-14 sm:mt-14">
        {decoded ? (
          <Fold title={<>What <span className="font-mono">{decoded.receipt}</span> encodes</>} hint="The office its letters name, and what its digits say.">
            <dl className="mt-4 grid gap-x-8 gap-y-4 border-2 border-border bg-tint p-5 text-sm shadow-hard sm:grid-cols-3 sm:p-6">
              <div>
                <dt className="font-bold text-muted-foreground">Prefix {decoded.prefix}</dt>{" "}
                <dd className="mt-1 text-base">
                  {decoded.office ? decoded.office.name : "An office USCIS's glossary doesn't name"}
                  {decoded.office?.source === "notices" ? " (seen on notices, missing from USCIS's glossary list)" : ""}
                </dd>
              </div>{" "}
              <ReceiptDigitsRows digits={decoded.digits} />
            </dl>{" "}
            <p className="mt-3 text-base leading-relaxed">
              {receiptOfficeLine(decoded.prefix)}{" "}
              <IntentLink href="/guides/which-uscis-office-has-your-case" className="link inline-flex min-h-11 items-center">
                Which office has my case?
              </IntentLink>
            </p>{" "}
            <FinePrint summary="Where these readings come from" className="mt-2">
              <p>
                USCIS publishes what the letters mean. It doesn&apos;t publish what the digits mean,
                so each reading here is labelled with where it comes from: practitioners&apos;
                guides, or the numbers on real notices.
              </p>
            </FinePrint>
          </Fold>
        ) : null}{" "}
        <Fold title="The three letters" hint={"Seven office prefixes from USCIS's glossary, plus one seen on notices."}>
          <p className="max-w-2xl text-base leading-relaxed text-soft">
            USCIS&apos;s glossary names seven prefixes. One more, YSC, appears on
            notices from the Potomac Service Center and is listed here as seen on
            notices. USCIS doesn&apos;t define it. Any three letters
            are accepted by USCIS&apos;s own validation, so a new one would still
            look up. None of them says where your file is now:{" "}
            <IntentLink href="/guides/which-uscis-office-has-your-case" className="link">
              how to check which office has your case
            </IntentLink>
            .
          </p>{" "}
          <dl className="mt-4 divide-y divide-border border-y-2 border-border bg-tint">
            {prefixes.map(([code, p]) => (
              <div key={code} className="grid gap-x-6 gap-y-1 px-5 py-3 sm:grid-cols-[6rem_1fr] sm:items-center sm:px-6">
                <dt>
                  <span className="font-mono text-base font-bold">{code}</span>
                </dt>{" "}
                <dd className="text-base leading-relaxed text-soft">
                  {p.name}
                  {p.source === "notices" ? " (seen on notices, missing from USCIS's glossary list)" : ""}
                  {p.note ? ` ${p.note}` : ""}{" "}
                </dd>{" "}
              </div>
            ))}
          </dl>
        </Fold>
      </FoldList>

      {receipt ? <TimelinePictureLink className="mt-14" /> : <SilentUpdateLink className="mt-10 max-w-3xl" />}{" "}
      <p className="mt-6 text-base">
        Choosing an app to follow a receipt? <IntentLink href="/compare/uscis-apps" className={link}>See the USCIS case tracker apps compared</IntentLink>.
      </p>

      <section className="mt-14">
        <h2 className={SECTION_TITLE}>FAQs</h2>{" "}
        <FaqList items={faqs} />
      </section>

      <GuidesFor page="/uscis-case-status" skip={["what-uscis-case-statuses-mean"]} />{" "}
      {enabled ? <DataProvenance datasets={["uscis-case-status"]} /> : null}
      {enabled ? (
      <MoreText gist={"Statuses are USCIS's own words, timed. USCIS is the authority."} className="mt-2">
        <p className="text-sm text-muted-foreground">
          Statuses on this page, when shown, are USCIS&apos;s own words from its Case
          Status API, with the time we last heard from USCIS printed beside them. USCIS
          is the authority for any receipt, and{" "}
          <a href={USCIS_STATUS_URL} rel="noopener noreferrer" className={link}>
            its own status page
          </a>{" "}
          answers every receipt today. The office names come from USCIS&apos;s glossary.
          The reading of the digits is a convention and is labelled as one.{" "}
          <IntentLink href="/privacy#uscis-case-status" className={link}>
            Section 18 of the privacy policy
          </IntentLink>{" "}
          states what a lookup sends and what&apos;s kept.
        </p>
      </MoreText>
      ) : (
        <FinePrint summary="Where this comes from" className="mt-10">
          <p>
            The office names come from USCIS&apos;s glossary. The reading of the digits is a
            convention and is labelled as one. USCIS is the authority for any receipt, and{" "}
            <a href={USCIS_STATUS_URL} rel="noopener noreferrer" className={link}>
              its own status page
            </a>{" "}
            answers every one.
          </p>
        </FinePrint>
      )}

      <PageBasics page="uscis-case-status" title="More questions" />

      <ToolPageFooter
        guide={{ href: "/guides/what-uscis-case-statuses-mean", label: "How to read a USCIS case status, and what comes next" }} currentHref="/uscis-case-status" reading={READING} />
    </div>
  );
}

/**
 * Where the status lives while this page has no USCIS keys: USCIS's own two
 * tools, as uscis.gov-blue buttons in an ordinary box. Says nothing about access it does not have, and
 * never shows a status it did not get from USCIS.
 */
function CheckWithUscis() {
  const tiles = [
    {
      href: USCIS_STATUS_URL,
      title: "USCIS Case Status Online",
      note: "Opens egov.uscis.gov.",
    },
    {
      href: USCIS_EMMA_URL,
      title: "Emma, USCIS's virtual assistant",
      note: "USCIS's own chat tool for case and form questions. Opens uscis.gov.",
    },
  ];
  return (
    <section
      aria-labelledby="check-heading"
      className="border-2 border-border bg-card p-5 shadow-hard sm:p-6"
    >
      <h2 id="check-heading" className={SECTION_TITLE}>
        Check case status with USCIS
      </h2>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {tiles.map((t) => (
          <Fragment key={t.href}>
            {" "}
            <li className="flex">
              <a
                href={t.href}
                rel="noopener noreferrer"
                className="lift flex min-h-[44px] w-full items-start justify-between gap-3 border-2 border-black bg-[#1A4480] px-4 py-3 text-white shadow-hard-sm hover:bg-[#005288] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="flex flex-col">
                  <span className="font-heading text-base font-bold">{keepWhole(t.title)}</span>{" "}
                  <span className="text-sm text-white/85">{keepWhole(t.note)}</span>
                </span>{" "}
                <ArrowSquareOutIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0" />
              </a>
            </li>
          </Fragment>
        ))}
      </ul>
    </section>
  );
}


/** The digit rows of the decoded receipt: one reading per series (src/lib/uscis/receipt.ts), each labelled. */
function ReceiptDigitsRows({ digits }: { digits: ReceiptDigits }) {
  if (digits.series === "day" || digits.series === "lockbox") {
    return (
      <>
        <div>
          <dt className="font-bold text-muted-foreground">Fiscal year, by convention</dt>{" "}
          <dd className="mt-1 text-base">FY{digits.fiscalYear}</dd>
        </div>{" "}
        {digits.series === "day" ? (
          <div>
            <dt className="font-bold text-muted-foreground">Day and number, by convention</dt>{" "}
            <dd className="mt-1 text-base">
              Day {digits.day} of the year, number {digits.sequence}
            </dd>
          </div>
        ) : (
          <div>
            <dt className="font-bold text-muted-foreground">Lockbox count, read from real notices</dt>{" "}
            <dd className="mt-1 text-base">
              Number {formatInt(digits.counter)} of the year at a USCIS lockbox, the office that takes in paper filings
            </dd>
          </div>
        )}
      </>
    );
  }
  const words = {
    online: "IOE numbers count up in one run, so they don't name a year or a day.",
    masked: "Masked by USCIS, so there's nothing to read.",
    unread: "These digits don't fit any known reading, so this page doesn't guess a year.",
  }[digits.series];
  return (
    <div className="sm:col-span-2">
      <dt className="font-bold text-muted-foreground">Digits</dt>{" "}
      <dd className="mt-1 text-base">{words}</dd>
    </div>
  );
}
