import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";

/**
 * The homepage FAQ, single-sourced: SIX questions, three per audience.
 *
 * The brand-defining questions live here and not on /faq (which keeps its
 * process questions): Google gives "what is PERM Tracker" to the page whose
 * answers define the product, so the page that should own the name has to
 * answer what the name is, for both audiences: three for the person waiting,
 * three for the practice. One page answers each question;
 * `about-surfaces.test.ts` asserts the split in both directions.
 *
 * One list carries both shapes, because Google requires the FAQPage schema
 * text to match the visible text and two hand-maintained copies drift
 * silently: `answer` is the canonical plain text (schema), `rich` is the same
 * answer with inline links for the accordion. Editing a question or answer
 * here updates both consumers.
 */

export interface HomeFaqItem {
  question: string;
  /** Canonical plain text. This is what the FAQPage schema publishes. */
  answer: string;
  /** The same answer with inline links, for the visible accordion. */
  rich: React.ReactNode;
}

export const HOME_FAQS: HomeFaqItem[] = [
  // ---- for the person waiting ----
  {
    question: "What exactly does PERM Tracker do?",
    answer:
      "Two things, both free. Anyone waiting on a case can look up a PERM, prevailing wage or H-1B LCA number, pending ones included. They see the federal record and where DOL's queue stands, and they can get an email when the status changes. They can also search every filing by employer, law firm, state or occupation, with no account. Past PERM, a USCIS receipt number shows the last status our sample saw for it, with an email when it changes. For attorneys, paralegals and HR teams, and anyone following their own case, there's a case-management app. It computes every deadline per case, with reminders, calendar sync, import and encrypted client data, and keeps each case's USCIS receipts with one-click alerts, family-based cases included.",
    rich: (
      <>
        Two things, both free. Anyone waiting on a case can{" "}
        <IntentLink href="/perm-case-status" className="link"><KeepWhole>{"look up a PERM, prevailing wage or H-1B LCA number"}</KeepWhole></IntentLink>,
        pending ones included. They see the federal record and where DOL&apos;s queue
        stands, and they can get an email when the status changes. They can also search every filing by
        employer, law firm, state or occupation, with no account. Past PERM,{" "}
        <IntentLink href="/uscis-case-status" className="link">a USCIS receipt number</IntentLink>{" "}
        shows the last status our sample saw for it, with an email when it changes. For attorneys,
        paralegals and HR teams, and anyone following their own case, there&apos;s{" "}
        <IntentLink href="/for-attorneys" className="link">a case-management app</IntentLink>. It computes every
        deadline per case, with reminders, calendar sync, import and encrypted client data, and keeps each
        case&apos;s USCIS receipts with one-click alerts, family-based cases included.
      </>
    ),
  },
  {
    question: "Is PERM Tracker really free?",
    answer:
      "Yes. No credit card and no case limit. Looking up a case, reading the data pages and setting an email alert need no account at all. Managing your own caseload with computed deadlines takes a free account.",
    rich: (
      <>
        Yes. No credit card and no case limit. Looking up a case, reading the
        data pages and setting an email alert need no account at all. Managing
        your own caseload with computed deadlines takes a free account.
      </>
    ),
  },
  {
    question: "Can I check my PERM status without an account?",
    answer:
      "Yes. Enter the case number on the homepage or on the case status page, and it shows DOL's current status and when it was last seen. It also shows how many cases DOL is working ahead of yours, and an estimate when the data supports one. It takes every DOL number: a PERM case (G- or A-), a prevailing wage request (P-), an H-1B LCA (I-), or an H-2A, H-2B or CW-1 application (H-300-, H-400-, C-500-). From there you can set a free email alert for the next change.",
    rich: (
      <>
        Yes. Enter the case number on the homepage or on{" "}
        <IntentLink href="/perm-case-status" className="link">the case status page</IntentLink>{" "}
        <KeepWhole>
          {"and it shows DOL's current status and when it was last seen. It also shows how many cases DOL is " +
            "working ahead of yours, and an estimate when the data supports one. It takes every DOL number: a PERM " +
            "case (G- or A-), a prevailing wage request (P-), an H-1B LCA (I-), or an H-2A, H-2B or CW-1 application " +
            "(H-300-, H-400-, C-500-). From there you can set a " +
            "free email alert for the next change."}
        </KeepWhole>
      </>
    ),
  },
  {
    question: "How do I check a PERM case status by employer name?",
    answer:
      "Open \"Find it by employer and filing date\" under the case number box at the top of this page. Type the employer's name, and the day the case was filed or a span of up to three months if you know it. It lists the matching cases from DOL's record, pending ones included, and picking one shows its status. Without dates, the case search finds every filing by the employer's name.",
    rich: (
      <>
        <KeepWhole>
          {"Open \"Find it by employer and filing date\" under the case number box at the top of this page. Type the " +
            "employer's name, and the day the case was filed or a span of up to three months if you know it. It lists " +
            "the matching cases from DOL's record, pending ones included, and picking one shows its status. Without " +
            "dates, "}
        </KeepWhole>
        <PendingLink href="/case-search" className="link">the case search</PendingLink>{" "}
        finds every filing by the employer&apos;s name.
      </>
    ),
  },
  // ---- for the practice ----
  {
    question: "What does the case-management app do for attorneys and HR teams?",
    answer:
      "Enter a case's dates once and every deadline comes out computed under 20 CFR 656: prevailing wage expiration, recruitment clocks, the 30-180 day ETA 9089 filing window, audit and RFI response dates, and the I-140 filing cutoff. Change one date and the downstream dates recalculate. Email and push reminders run 1 to 30 days out with quiet hours and calendar sync. A weekly case summary arrives on Mondays in any week something changed, and an AI assistant answers questions over your own cases.",
    rich: (
      <>
        <KeepWhole>
          {"Enter a case's dates once and every deadline comes out computed under 20 CFR 656: prevailing wage " +
            "expiration, recruitment clocks, the 30-180 day ETA 9089 filing window, audit and RFI response dates, " +
            "and the I-140 filing cutoff. Change one date and the downstream dates recalculate. Email and push " +
            "reminders run 1 to 30 days out with quiet hours and calendar sync. A weekly case summary arrives on " +
            "Mondays in any week something changed, and an AI assistant answers questions over your own cases."}
        </KeepWhole>{" "}
        <IntentLink href="/for-attorneys" className="link">How the software works <ArrowRightIcon aria-hidden="true" weight="bold" className="inline size-4 align-[-0.125em]" /></IntentLink>
      </>
    ),
  },
  {
    question: "Is my client data secure?",
    answer:
      "Yes. Your data is encrypted in transit and at rest by our database host, and the most sensitive fields (the employer's tax number and calendar tokens) are encrypted again with AES-256-GCM. Sessions end after 30 minutes without activity. On your own device you can tick “Keep me signed in on this device” when you sign in, for up to 30 days. Access is isolated per account, so no other firm can see your cases. A privacy mask in Settings blurs client names, case and receipt numbers and email addresses while you share your screen. The public data pages carry only DOL's published records, with no client data at all.",
    rich: (
      <>
        Yes. Your data is encrypted in transit and at rest by our database host,
        and the most sensitive fields (the employer&apos;s tax number and calendar
        tokens) are encrypted again with AES-256-GCM. Sessions end after 30
        minutes without activity. On your own device you can tick “Keep me
        signed in on this device” when you sign in, for up to 30 days. Access is
        isolated per account, so no other firm can see your cases. A privacy mask in Settings blurs client
        names, case and receipt numbers and email addresses while you share your
        screen. The public data pages carry only DOL&apos;s published
        records, with no client data at all.{" "}
        <IntentLink href="/security" className="link">Security details <ArrowRightIcon aria-hidden="true" weight="bold" className="inline size-4 align-[-0.125em]" /></IntentLink>
      </>
    ),
  },
  {
    question: "Can I import my existing cases?",
    answer:
      "Yes. Upload an Excel, CSV or JSON file of cases, such as an export from PERM Tracker. Every case is checked before anything is saved, and duplicates are flagged. You can export to CSV or JSON at any time.",
    rich: (
      <>
        Yes. Upload an Excel, CSV or JSON file of cases, such as an export from PERM Tracker.
        Every case is checked before anything is saved, and duplicates are
        flagged. You can export to CSV or JSON at any time.
      </>
    ),
  },
];
