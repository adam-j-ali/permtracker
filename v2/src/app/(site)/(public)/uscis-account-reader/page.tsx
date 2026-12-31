import { SilentUpdateLine } from "@/components/uscis/SilentUpdateLine";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { IndexHeader } from "@/components/data/IndexHeader";
import { PageBasics, type BasicsEntry } from "@/components/data/PageBasics";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { UscisAccountReader } from "@/components/tools/UscisAccountReader";
import { AccountCodeList } from "@/components/tools/AccountCodeList";
import { AccountReaderInvite } from "@/components/tools/AccountReaderInvite";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { DataProvenance } from "@/components/data/DataProvenance";
import { AccountCodeTimes } from "@/components/uscis/AccountCodeTimes";
import { NextCodesTable } from "@/components/uscis/NextCodesTable";
import { getOpenOdds } from "@/lib/db/uscisDecisions";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { filedWithYouOf, outlooksOf } from "@/lib/filedWithYou";
import { openGraphBase } from "@/lib/openGraphBase";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { PhonePart } from "@/components/ui/phone-part";
import { formatInt } from "@/lib/format";
import { searchCodes } from "@/lib/uscis/accountCodes";
import { keepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FORM_PAGES } from "@/lib/uscisForms";

/**
 * Open your case at USCIS, then paste what your own online account shows: each update by date, what its code means, and a way to add them to
 * your green card timeline. The reading happens in the browser (src/components/tools/UscisAccountReader.tsx,
 * src/lib/uscis/accountReader.ts); this page is static and never sees the paste. Under it, every code with its
 * meaning, searchable (src/components/tools/AccountCodeList.tsx).
 *
 * USCIS has never published a key to the account's codes, so every meaning says where it comes from
 * (src/lib/uscis/accountCodes.ts): USCIS's own code lists, our reading of people's own updates, or that USCIS doesn't
 * say. The page says plainly that a code is never a decision.
 */

const TITLE = "USCIS API Tracker: Silent Updates and Codes";
const DESCRIPTION =
  "Open your case at USCIS from its receipt number, paste what it shows, and see each silent update and what codes like FTA0, FTA1 and H008 mean.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/uscis-account-reader" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/uscis-account-reader" },
  },
  "uscis-account-reader",
);

/** The questions, in words a search engine and a screen reader both read, and the FAQ schema from the same text. */
const FAQS: { q: string; a: string }[] = [
  {
    q: "What does it mean to check the USCIS API?",
    a: "People say \"the API\" for the case data your own signed-in USCIS account loads. It lists each update with its day and a short code, including silent ones the public status page never shows. This page opens it for you at USCIS and reads what you paste.",
  },
  {
    q: "Can I track a USCIS case by receipt number alone?",
    a: "Yes, its public status: check it on the USCIS case status page here, with no account. Silent updates and codes show only in your own signed-in USCIS account, so for those you open your case at USCIS and paste what it shows.",
  },
  {
    q: "Does this page see my USCIS account?",
    a: "No. It never signs in to USCIS and never asks for your login. It reads only what you paste or the files you choose, in this browser. Nothing is sent unless you save it, to your timeline or to your own case. Close the page and the paste is gone.",
  },
  {
    q: "How do I get my case data from my USCIS account?",
    a: "Sign in at my.uscis.gov, then type your receipt number at the top of this page and press Open my case at USCIS. It opens USCIS's own page about your case, in your browser, with every update. Smaller buttons under it open its office, USCIS's estimate and its letters. Copy what the page shows and paste it here. If your phone downloads a file instead, choose that file.",
  },
  {
    q: "What is the estimate in my USCIS account, and why did it jump?",
    a: "For some forms USCIS's account gives a count of days to the next step and to a decision. It drops by one a day and starts again when USCIS sets a new one, so it can jump back up. It's USCIS's guess about your case, never a promise.",
  },
  {
    q: "What does FTA0 mean in my USCIS account?",
    a: "USCIS's own code list from 2008 reads FTA0 as \"DATABASE CHECKS RECEIVED\". It often shows within hours of biometrics, and again later. It doesn't say which check ran or whether the result was clear, and a third FTA0 isn't a sign that approval is close.",
  },
  {
    q: "What does FTA1 mean?",
    a: "USCIS doesn't say, and FTA1 is in neither government code list. In shared account data it came after FTA0, after an interview was scheduled (FJ) or after an evidence response (HA). It came before H008 or an evidence request (IK). That tells you when it shows up. It doesn't tell you what it means.",
  },
  {
    q: "What does H008 mean?",
    a: "H008 is in no USCIS list. Our reading is that it comes with an approval. Most posts that name it also name an approval, and in shared account data it was usually the newest code. Wait for the approval notice, because on July 22 and 23, 2026 a USCIS fault wrote H008 on cases that weren't approved.",
  },
  {
    q: "Is a code in my account a decision on my case?",
    a: "No. USCIS decides a case in a notice, mailed and shown in your account. On July 22 and 23, 2026 a USCIS fault wrote H008, which people read as an approval, on cases that weren't approved.",
  },
  {
    q: "Where do these meanings come from?",
    a: "USCIS has never published a key to the codes in your account. Most codes are in the code table of USCIS's CLAIMS 3 manual, released under the Freedom of Information Act. The same table is in the NIEM data standard of the Department of Homeland Security, and we quote its wording. A code in neither list gets our reading of what it comes with in people's own updates, labelled as ours. Where that doesn't settle it, we say USCIS doesn't say what it means.",
  },
  {
    q: "Can I share my timeline as a picture?",
    a: "Yes. Once you paste your updates, a picture of each form shows under them: the days in process, each update with what its code means, and the longest stretch with no visible movement. It's made in your browser and never shows your receipt number or your name. Share picture opens your phone's share sheet, and Save picture keeps it as an image.",
  },
  {
    q: "What happens when I add these updates to my timeline?",
    a: "They fill the timeline form on this page, and nothing is sent yet. A box above Save asks whether to keep them, and it starts unticked. Ticked, Save keeps each update's day, form and code. It never keeps your name, A-Number, date of birth, address or receipt number. Each timeline is checked before it shows, and once five timelines report a code, the green card timelines page shows how many saw it. Remove my timeline deletes it at any time.",
  },
];

/** What to do when one of USCIS's pages doesn't open, or looks strange. */
const HELP = (
  <FinePrint summary="If a page doesn't open, or looks strange" className="mt-4">
    <ul className="list-disc space-y-2 pl-5">
      <li>
        <span className="font-semibold">It asks you to sign in, or says unauthorized.</span>{" "}
        Sign in at{" "}
        <a href="https://my.uscis.gov" className="link" target="_blank" rel="noopener noreferrer">
          my.uscis.gov
        </a>{" "}
        in the same browser, then press it again.
      </li>{" "}
      <li>
        <span className="font-semibold">Your phone downloads a file.</span>{" "}
        That file is the answer. Press Choose files in step 2 and pick it: on an iPhone it&apos;s in the Files app, under
        Downloads.
      </li>{" "}
      <li>
        <span className="font-semibold">It&apos;s a page of brackets and quotes.</span>{" "}
        That&apos;s what we read. Select all of it, copy, and paste it in step 2.
      </li>{" "}
      <li>
        <span className="font-semibold">It says not found.</span>{" "}
        USCIS shows these only for a case in your own account, and gives an estimate for some forms only.
      </li>
    </ul>{" "}
    <p>
      It&apos;s your own data, opened by your own browser. A list copied from your case page works too, with a date and a
      code on each line.
    </p>{" "}
    <p>
      Looking for the office that holds your case? See{" "}
      <Link href="/guides/which-uscis-office-has-your-case" className="link">
        how to check which USCIS office has your case
      </Link>
      .
    </p>
  </FinePrint>
);

const ENTRIES: BasicsEntry[] = FAQS.map((f) => ({ q: f.q, a: f.a }));

// No WebApplication node: Google's Software App check requires a rating or review on one, and a tool with neither
// would be an invalid item (src/lib/__tests__/structured-data-gate.test.ts). The FAQ carries what the page answers.
// The account codes' figures come from the hourly summary of people's timelines.
export const revalidate = 3600;

export default async function UscisAccountReaderPage() {
  const [sample, odds] = await Promise.all([
    getSampleMonths().catch(softFail("uscis-account-reader.sampleMonths", null)),
    getOpenOdds().catch(softFail("uscis-account-reader.openOdds", null)),
  ]);
  // Every form at once, so the browser picks the reader's own and nothing they paste is asked about.
  const forms = FORM_PAGES.map((p) => p.form);
  const group = { filedWithYou: filedWithYouOf(sample, forms), outlooks: outlooksOf(odds, sample, forms) };
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={getFAQPageSchema(FAQS.map((f) => ({ question: f.q, answer: f.a })))} />
      <IndexHeader
        picture="plug"
        title="USCIS API case tracker"
        lede="Type your receipt number, open your case at USCIS and paste what it shows. See every update, silent ones too, and what each code means."
        aside={
          <p className="text-base leading-relaxed text-soft">
            What you paste stays in your browser. Only have a code?{" "}
            <Link href="#codes" className="link">
              Look up what it means
            </Link>
            .
          </p>
        }
      />{" "}

      <div className="mt-8 max-w-6xl" data-answer>
        <UscisAccountReader help={HELP} group={group} />{" "}
        <ReceiptCadenceLine className="mt-6 max-w-2xl text-base leading-relaxed text-soft" />
      </div>{" "}

      <AccountReaderInvite />{" "}

      <PhonePart shutOn="both" title="What each code means" className="max-sm:mt-3" line={`${formatInt(searchCodes("").length)} codes, each with what it means and what to do.`}>
        <div className="max-sm:[&>section]:mt-4 [&>section>h2]:sr-only">
          <section id="codes" className="mt-12 max-w-4xl scroll-mt-28" aria-labelledby="codes-h">
            <h2 id="codes-h" className={SECTION_TITLE}>
              What each code means
            </h2>{" "}
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
              Type a code from your account to see what it means and what to do, if anything. A code is never a decision:
              USCIS decides a case in a notice.
            </p>{" "}
            <SilentUpdateLine className="mt-2 max-w-3xl text-base" />{" "}
            <div className="mt-5">
              <AccountCodeList />
            </div>{" "}
            <FinePrint summary="Where these meanings come from" className="mt-6 max-w-3xl">
              <p>
                USCIS has never published a key to the codes in your account, so each meaning says where it comes from.
              </p>{" "}
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li>
                  <span className="font-semibold">USCIS&apos;s words.</span>{" "}
                  Nearly every code is in the action code table of USCIS&apos;s manual for its CLAIMS 3 case system (Attachment
                  C, dated September 16, 2008), which{" "}
                  <a href="https://www.uscis.gov/sites/default/files/document/foia/CLAIMS_3_Database_User_Manual.pdf" className="link" target="_blank" rel="noopener noreferrer">
                    USCIS released under the Freedom of Information Act
                  </a>
                  , or in the{" "}
                  <a href="https://niem.github.io/model/5.0/scr/BenefitDocumentStatusCategoryCodeSimpleType/" className="link" target="_blank" rel="noopener noreferrer">
                    Department of Homeland Security&apos;s NIEM list
                  </a>{" "}
                  that carries the same table. We quote NIEM&apos;s wording and put it in plain words. Two codes are labelled by
                  the account&apos;s own data.
                </li>{" "}
                <li>
                  <span className="font-semibold">Our reading.</span>{" "}
                  A code in neither list gets what it comes with in people&apos;s own updates: the account data people posted,
                  and the codes they listed beside dates. It&apos;s labelled as ours everywhere it shows.
                </li>{" "}
                <li>
                  <span className="font-semibold">USCIS doesn&apos;t say.</span>{" "}
                  Where nothing official names a code and what it comes with doesn&apos;t settle it, we say so and don&apos;t
                  guess.
                </li>
              </ul>{" "}
              <p className="mt-3">
                USCIS has never said that the codes in your account are the codes in that table. The letters match, and a{" "}
                <a href="https://www.dhs.gov/sites/default/files/2024-07/24_0731_priv_pia-uscis-071a-myuscisaccountexperience-appendixb-update.pdf" className="link" target="_blank" rel="noopener noreferrer">
                  DHS privacy filing
                </a>{" "}
                says the CLAIMS 3 system updates your account at each step of a case. A code&apos;s use can change, and the table
                is from 2008. A change in your account&apos;s update time with no new code is only that: USCIS doesn&apos;t say
                what changed.
              </p>{" "}
              <p className="mt-3">
                The fuller story, with the sources:{" "}
                <Link href="/guides/uscis-silent-updates" className="link">
                  USCIS silent updates and account codes
                </Link>
                .
              </p>
            </FinePrint>
          </section>
        </div>
      </PhonePart>{" "}

      <NextCodesTable />{" "}
      {/* When people saw each code, from the timelines they shared (the hourly summary). */}
      <AccountCodeTimes />{" "}

      <section className="mt-12" aria-labelledby="next-h">
        <h2 id="next-h" className={SECTION_TITLE}>
          Where to look next
        </h2>{" "}
        <ul className="mt-3 grid grid-cols-1 gap-x-8 sm:grid-cols-2 [&>*]:min-w-0">
          {[
            { href: "/uscis-silent-updates", label: "How often silent updates come, and what comes next" },
            { href: "/green-card-timelines", label: "Green card timelines people shared" },
            { href: "/i485-by-field-office", label: "I-485s at each USCIS office" },
            { href: "/uscis-case-status", label: "Check a USCIS case by receipt number" },
            { href: "/guides/uscis-silent-updates", label: "What silent updates are, and aren't" },
          ].map((l) => (
            <Fragment key={l.href}>
              <li>
                <IntentLink href={l.href} className="link inline-flex min-h-11 items-center">
                  {keepWhole(l.label)}
                </IntentLink>
              </li>{" "}
            </Fragment>
          ))}
        </ul>
      </section>{" "}

      {/* The code figures come from the hourly build of what people reported. */}
      <DataProvenance datasets={["reported-cases"]} />{" "}
      <PageBasics page="uscis-account-reader" entries={ENTRIES} />
    </div>
  );
}
