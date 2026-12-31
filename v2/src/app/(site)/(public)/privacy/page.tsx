/**
 * Privacy Policy Page
 *
 * Privacy policy for PERM Tracker.
 * Statically generated for fast loading.
 *
 */

import { VISIT_LINKS_ON } from "@/lib/visitLinks";
import { AFTER_CARD_OFFICE_OPEN, AFTER_CARD_TIMELINES_OPEN, OTHER_FORM_TIMELINES_OPEN, STATUS_TIMELINES_OPEN, TPS_COUNTRY_FLOOR } from "@convex/lib/formTimelineSwitches";
import { ASYLUM_FROM_CASE_LINE, ASYLUM_FROM_CASE_OPEN } from "@convex/lib/asylumTimeline";
import { BULLETIN_DATE_OPEN } from "@convex/lib/bulletinDateOpen";
import { JOB_SEARCH_TEXT_LIVE } from "@convex/lib/jobSearchText";
import type { Metadata } from "next";
import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { withSocialCard } from "@/lib/socialCard";
import { SplitColumns } from "@/components/data/SplitColumns";
import { SectionIndex } from "@/components/legal/SectionIndex";
import { LEGAL_DBA, LEGAL_FORM, LEGAL_NAME, POSTAL_ADDRESS, TRADE_NAME } from "@/lib/constants/about";
// The floors the policy states are the ones the code holds, read from the same constants.
import { BOARD_OPENS_AT, HELD_STATUS_OPEN, INTERVIEW_SCHEDULED_OPEN, METRIC_MIN_N, CONSULATE_OPEN, MIN_CASE_REPORTERS, NOID_OPEN, NVC_ROW_OPEN, OFFICE_LIST_OPENS_AT, PRIORITY_DATE_OPEN, RFE_DAYS_OPEN } from "@/lib/communityTimeline";
// How long a deleted case can be restored, the same constant the restore and the retention run read.
import { DELETED_CASE_DAYS } from "@convex/lib/deletedCases";
// The invitations an account can send a day, the same constant the invitation's cap reads.
import { REMINDER_INVITES_PER_ACCOUNT } from "@convex/lib/alertBudgets";
// How many recent searches the boxes keep, the same constant the list is cut to.
import { RECENT_SEARCHES_KEPT } from "@/lib/search/recentSearches";
import { openGraphBase } from "@/lib/openGraphBase";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { EXTENSION_PRIORITY_PRIVACY_LINE, EXTENSION_TOKEN_PRIVACY_LINE, USCIS_READING_PRIVACY_LINE } from "../../../../../extension/src/uscis/policy";
import { USCIS_READING_ENABLED } from "../../../../../extension/src/uscis/flags";
import { VISA_READING_PRIVACY_LINE } from "../../../../../extension/src/visa/policy";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FoldCaret } from "@/components/data/Fold";
import { PagePicture } from "@/components/ui/page-picture";
import { FIRM_DAY_EMAIL_ON } from "@convex/lib/firmDayEmailSwitch";
import { OWN_ADDRESS_STARTS_AT_ONCE } from "@convex/lib/ownAddressSwitch";

// Force static generation for instant loading
export const dynamic = "force-static";

/** On the three lines whose facts a person can pick for an asylum timeline, once they can (ASYLUM_FROM_CASE_OPEN). */
const SHARED_PICKS = ASYLUM_FROM_CASE_OPEN ? `. ${ASYLUM_FROM_CASE_LINE}` : "";

export const metadata: Metadata = withSocialCard({
  title: "Privacy policy",
  description:
    "Privacy policy for PERM Tracker: what we collect, how we use it, who processes it and how we protect immigration case data.",
  alternates: {
    canonical: "/privacy",
  },
  openGraph: {
    ...openGraphBase,
    title: "Privacy policy | PERM Tracker",
    description:
      "Privacy policy for PERM Tracker: what we collect, how we use it, who processes it and how we protect immigration case data.",
    url: "/privacy",
  },
}, "privacy");

const SECTIONS = [
  { id: "introduction", title: "1. Introduction" },
  { id: "information-we-collect", title: "2. Information We Collect" },
  { id: "how-we-use-your-information", title: "3. How We Use Your Information" },
  { id: "google-oauth-disclosure", title: "4. Google OAuth Disclosure" },
  { id: "data-storage-security", title: "5. Data Storage & Security" },
  { id: "ai-chat-assistant", title: "6. AI Chat Assistant" },
  { id: "product-analytics", title: "7. Product Analytics" },
  { id: "error-monitoring-session-replay", title: "8. Error Monitoring & Session Replay" },
  { id: "bot-fraud-prevention", title: "9. Bot & Fraud Prevention" },
  { id: "push-notifications", title: "10. Push Notifications" },
  { id: "google-calendar-integration", title: "11. Google Calendar Integration" },
  { id: "cookies-local-storage", title: "12. Cookies & Local Storage" },
  { id: "thirdparty-services", title: "13. Third-Party Services" },
  { id: "data-retention-deletion", title: "14. Data Retention & Deletion" },
  { id: "your-rights", title: "15. Your Rights" },
  { id: "international-data-transfers", title: "16. International Data Transfers" },
  { id: "childrens-privacy", title: "17. Children's Privacy" },
  { id: "uscis-case-status", title: "18. USCIS Case Status Lookups" },
  { id: "changes-to-this-policy", title: "19. Changes to This Policy" },
  { id: "contact-us", title: "20. Contact Us" },
] as const;

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
      <div>
        <PagePicture name="safe" />{" "}
        <h1 className={PAGE_TITLE}>Privacy policy</h1>{" "}
        <p className="mb-8 mt-4 text-lg text-muted-foreground">
          Effective Date: February 17, 2026 | Last Updated: December 31, 2026
        </p>{" "}

        {/* The contents beside the text on a wide page, held in view while it scrolls; above it on a phone. */}
        <SplitColumns asideFirst sticky aside={<SectionIndex sections={SECTIONS} side />}>
        <div className="prose prose-neutral dark:prose-invert max-w-none space-y-6">
          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="introduction" className={`m-0 ${SECTION_TITLE}`}>1. Introduction</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              Welcome to PERM Tracker. PERM Tracker is operated by {LEGAL_NAME},{" "}
              {LEGAL_FORM} doing business as {TRADE_NAME} (&quot;we,&quot; &quot;our,&quot; or &quot;us&quot;), which
              runs permtracker.app and is the controller of the personal information this policy describes. This Privacy Policy explains
              how we collect, use,
              disclose, and safeguard your information when you use our web
              application for tracking Permanent Labor Certification (PERM)
              cases.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              By using PERM Tracker, you agree to the collection and use of
              information in accordance with this policy. If you don’t agree with
              this policy, please don’t use our service.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="information-we-collect" className={`m-0 ${SECTION_TITLE}`}>2. Information We Collect</h2>{" "}
              <FoldCaret />
            </summary>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Account Information
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                <strong>Email address</strong>: used to sign you in, to confirm
                the address is yours, to send the email you’ve asked for, to send one note if an
                account holding cases goes unused for 60 days, and to send occasional
                product updates you can turn off (see Product Update Emails below)
              </li>{" "}
              {FIRM_DAY_EMAIL_ON ? (
                <li>
                  {"If you manage cases, " +
                    "we email you once a day at most when DOL or USCIS changes a case in your account, listing that " +
                    "day's changes. It's on for new accounts that manage cases; choose \"Right away\", \"Once a day\" " +
                    "or \"Off\" in Settings, under Notifications."}
                </li>
              ) : null}{" "}
              <li>
                <strong>Name</strong>: from Google if you sign in with Google,
                or typed at sign-up, where it’s optional
              </li>{" "}
              <li>
                <strong>Profile photo</strong>: if you sign in with Google, the
                address of your Google profile photo (see Section 4)
              </li>{" "}
              <li>
                <strong>Password</strong>: if you sign up with an email address
                and a password, we store only a one-way hash of the password,
                never the password itself
              </li>{" "}
              <li>
                <strong>One-time codes</strong>: to confirm your address,
                when you reset your password and when you change your email, we
                email you a one-time code. It works once and expires after 10
                minutes
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">Case Data</h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>Employer names and position titles</li>{" "}
              <li>Beneficiary identifiers</li>{" "}
              <li>Case status and progress information</li>{" "}
              <li>Important dates (PWD filing, recruitment dates, etc.)</li>{" "}
              <li>
                <KeepWhole>
                  {"For a PERM case: the job’s code and the state where the job is, if you enter them, and the wage " +
                    "level and prevailing wage on DOL’s wage determination, which you can enter or we can fill in from " +
                    "DOL’s public file. We use them to show them on your case, with DOL’s wage levels for that job in " +
                    "that state and the level it’s likely to get. They’re never on a firm’s client page"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The wage the employer offers, if you enter it, to show it beside the prevailing wage and tell you " +
                    "when it’s lower"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a PERM case: the job’s description, if you add one. We use it to show it on your case, and never in the public figures."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a PERM case, if you enter them: the days a redetermination, a Center Director review or a " +
                    "BALCA review of the wage was asked for and answered, and what the answer was; and for " +
                    "supervised recruitment, the days DOL asked for the draft ad and the recruitment report, the " +
                    "days they’re due and the days they were sent. We use them to show them on your case, and to " +
                    "put the last day for each next step in your deadlines, your calendars if you connect them, and " +
                    "the reminder emails you and anyone you chose for that case already get. They’re never in " +
                    "a firm’s client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If premium processing was used, the day USCIS must act on your I-140 by, to remind you of it and " +
                    "to tell you when a refund is owed"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If premium processing was asked for after the I-140 was filed, the day USCIS received the I-907, " +
                    "if you enter it, so the premium processing clock counts from that day"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If premium processing was asked for on your own O-1, H-1B or H-2B petition or OPT work permit, the day its " +
                    "premium clock started, if you enter it, to count the days USCIS has to act, remind you on the last " +
                    "one, and tell you when the fee may be owed back"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"Any update from the USCIS account behind a case that you type in: its day, its code if it had one, and the " +
                    "receipt number it belongs to. We show it on the case with the updates read from the account. You can " +
                    "remove each one, and they're deleted with the case or your account"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The green card's own steps, if you enter them: whether the case goes through adjustment of " +
                    "status in the US or a visa at a consulate, the preference category and its kind (such as EB-2 " +
                    "or EB-3 other worker), and the dates of the I-485, the work permit, the travel document, the " +
                    "National Visa Center, the DS-260, the interview and the card"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a family-based case, if you enter them: the family category (an immediate relative of a " +
                    "US citizen, or F1, F2A, F2B, F3 or F4) and the dates of the I-130. We use the category only " +
                    "to name the family visa bulletin line your case is in. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an H-1B or H-2 case, if you enter them: the labor condition application's or the temporary " +
                    "labor certification's case number and dates, the I-129 petition's receipt number and dates, " +
                    "the job's start and end dates, the first day in H-1B, L or H-2 status, and the days spent " +
                    "outside the US that count back toward the six-year limit"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an H-1B or H-2 case, the last day at the job, if you enter it, to count the days that may be " +
                    "left to stay, and the day of the Department of Labor’s notice of deficiency and the day it was " +
                    "answered, to remind you of the answer day"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an H-2A or H-2B case, the day the Department of Labor denied the application or granted part " +
                    "of it, and the day you appealed, if you enter them, to remind you of the last day to appeal"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a CW-1 case, the labor certification’s case number and dates, the I-129CW petition’s receipt " +
                    "number and dates, and the day the job ended, if you enter them, to show the case’s steps and " +
                    "remind you of its dates. They’re deleted when you delete the case or your account"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"USCIS receipt numbers you enter for the I-130, the I-485 and its Supplement J (the I-485J), the work permit and the travel " +
                    "document. We use a receipt number only to show it on your case, to link it to the public " +
                    "status page you ask for, and to check its status with USCIS if you turn on its alerts (Section 18)"}
                </KeepWhole>
              </li>{" "}
              <li>
                The country of birth and, when it differs, the country the case is charged to. We store each as a
                two-letter country code. We use them to name the visa bulletin line your case is in and, on a case
                through a consulate, to show a caution when a presidential proclamation restricts visas for people
                from that country, to show how many visas the State Department issued for that country in its newest
                month, and, on a case you share, to say whether a visa number is available (see below), and
                nowhere else but the public figures, apart from the email described next. They count in the public
                figures only as &quot;Your Cases in the Public Figures&quot; describes. They&apos;re deleted with the
                case or your account
              </li>{" "}
              <li>
                The country of citizenship or birth on your own case. We use it to email you when a presidential
                proclamation that restricts visas adds or removes that country. You can turn this off in Settings.
              </li>{" "}
              <li>
                If you enter it, your country of citizenship, stored as a two-letter country code. Apart from that
                email, we use it only to show a caution on a case through a consulate when a presidential proclamation
                restricts visas for people from that country. It&apos;s deleted with the case or your account, and it
                never shows on any public page
              </li>{" "}
              <li>
                The consulate handling your immigrant visa, the day the visa was issued and the day you entered the
                US, if you enter them. We use the consulate only to estimate when your interview should be scheduled,
                from the State Department&apos;s public scheduling figures for that consulate, and to show you how long
                people there reported each step took, apart from the email described next. These facts count in the
                public figures only as &quot;Your Cases in the Public Figures&quot; describes
              </li>{" "}
              <li>
                The consulate on your case. We use it to email you when people report immigrant visa interviews there
                again. You can turn this off in Settings.
              </li>{" "}
              <li>
                The day your immigrant visa was issued and the day you entered the United States. We use them to
                remind you, in the app and by email, to pay USCIS&apos;s immigrant fee and to travel before the visa
                expires. You can turn the reminder off in Settings.
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an immigrant visa refused at a consulate, if you enter them: the day it was refused and " +
                    "the ground of the law, such as public charge, unlawful presence or a crime. We use them only " +
                    "to show them on your case, the last day to send the consulate new evidence without a new fee, " +
                    "and whether the law allows a waiver of that ground. They’re never in our public figures, a " +
                    "firm’s client page or the assistant"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an EB-4 or H-1B case, which kind of petition it is (such as a religious worker or a special " +
                    "immigrant juvenile, or a change of status, an extension or a visa from abroad), if you tell us. " +
                    "We use it only to show USCIS’s own posted time for that kind. It’s never in the public figures, " +
                    "in a firm’s client page or in the assistant."}
                </KeepWhole>
              </li>{" "}
              <li>
                If you keep cases for your spouse or children in your account, you can link them into one family view.
                Linking changes nothing about what each case holds, and unlinking or deleting a case removes it from
                the view
              </li>{" "}
              <li>
                For an immigration court case, if you enter them: the court, and the date and kind of each hearing. We
                use them only to remind you before each hearing and, if you ask, to put them on your calendar. We never
                ask for your A-number, and none of this shows on any public page
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an asylum case, if you enter them: the day your I-589 was filed and its receipt number, " +
                    "the asylum office, and the dates of your interview and the decision. We use them only to show " +
                    "your case's steps, to work out your work permit clock and the day your annual asylum fee is due, " +
                    "to remind you before your interview, and, if you turn it on for that case, to check its status with USCIS " +
                    "every hour and email you when it changes, to show the last day to file a Form I-730 after a grant, and, " +
                    "if you connect a calendar and turn on Interviews in Settings, to put your interview on it. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes. We " +
                    "never ask for your A-number" + SHARED_PICKS}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"On your own asylum case, if you enter them for a spouse or child you ask to join you: the " +
                    "receipt number of your Form I-730 and the days it was filed, approved or denied. We use them " +
                    "to show them on your case and to check the receipt with USCIS the way we check your other " +
                    "receipts, and we use the day asylum was granted to show the last day to file one. They’re " +
                    "never in a firm’s client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you enter them: the day of your fingerprint appointment on an asylum case, the day of an " +
                    "I-130 interview on a family case, and the receipt number of a Form I-907 (premium processing). " +
                    "We use them only to show them on your case. If you connect a calendar and turn on Biometrics " +
                    "appointments or Interviews in Settings, the fingerprint appointment, your asylum interview and " +
                    "your I-130 interview go on that calendar too, until the case is decided. They’re never in " +
                    "a firm’s client page or the assistant, and we don’t check the I-907’s number " +
                    "with USCIS. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes" + SHARED_PICKS}
                </KeepWhole>
              </li>{" "}
              <li>
                For an asylum case in immigration court, the adjournment code of each hearing, the day a judge decided
                the case and the day a higher court sent it back, if you enter them, to count the days toward your work
                permit. They&apos;re never in our public figures, a firm&apos;s client page or the assistant
              </li>{" "}
              <li>
                <KeepWhole>
                  {"How a case was decided, if you enter it: for an asylum case, whether the asylum office granted " +
                    "it, denied it or referred it to an immigration judge; and for any case in immigration court, " +
                    "the date on the Notice to Appear, the day the judge decided it and what the judge decided. We " +
                    "use them only to show the case’s steps, to count how long it has been open and the days toward " +
                    "your work permit, and to show the last day to ask the judge to reopen a case decided at a " +
                    "missed hearing. They’re never in a firm’s client page or the assistant. The asylum office’s decision counts in " +
                    "the public figures only as \"Your Cases in the Public Figures\" describes, and the Notice to Appear " +
                    "and what a judge decided are never in them" + SHARED_PICKS}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a Temporary Protected Status case, if you enter them: the country it’s for, your I-821’s " +
                    "receipt number, the days it was filed, its biometrics appointment and its decision, and the day " +
                    "you re-registered, with your work permit’s receipt and dates as on any case. We use them only to" +
                    " show your case’s steps, to show the re-registration window the Federal Register sets for your " +
                    "country, to remind you of it, and in your Monday email; an I-821 receipt you add is checked on USCIS’s Case Status " +
                    "page for its alert, like any receipt you add. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes. " +
                    "We never ask for your A-number"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a DACA case, if you enter them: your I-821D’s receipt number and the day it was filed, " +
                    "whether it’s a first request or a renewal, the dates of your biometrics appointment and the " +
                    "decision, the day your DACA ends, and the day you filed to renew it. We use them only to show " +
                    "your case’s steps, to show when USCIS recommends filing your renewal, to remind you of them, " +
                    "and to email you when USCIS moves your I-821D. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes. " +
                    "We never ask for your A-number"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"On a DACA, TPS or asylum case, the dates you entered, to remind you before your recommended DACA " +
                    "renewal window opens, before your DACA ends, before your country’s TPS re-registration closes, and " +
                    "before the day your asylum clock reaches 150 days, before your annual asylum fee falls due, and to put your asylum clock’s days in your " +
                    "Monday email. Reminders come by email and in your notifications. We send them only to you, never " +
                    "to someone else you’ve added to your reminders, and never to a calendar you connect"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a naturalization case, if you enter them: your N-400’s receipt number and the day it was " +
                    "filed, the dates of your biometrics, interview and decision, the day you took the oath, the " +
                    "Resident since date on your green card, which rule you’re filing under, and, on the three-year " +
                    "rule, the day you married and the day your spouse became a citizen. We use them only to show " +
                    "your case’s steps, to work out the first day you can file and remind you of it, and to email you when USCIS moves " +
                    "your N-400. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes. " +
                    "We never ask for your A-number"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"On your own naturalization case, the first day you can file the N-400, worked out from the dates you " +
                    "entered, to remind you of it by email and on any calendar you connect"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For your own O-1, if you enter them: your I-129 petition’s receipt number and the day it was " +
                    "filed, whether premium processing was asked for, the days of a request for evidence and your " +
                    "answer, USCIS’s decision, whether you took up the status at a consulate or by a change of status" +
                    " and the day your visa was stamped, the first and last day of the period on your approval " +
                    "notice, and the day an extension was filed. We use them only to show your case’s steps, to " +
                    "estimate when USCIS decides, to remind you when an extension or an answer is due, and to email you when USCIS" +
                    " moves your receipt. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes. " +
                    "We never ask for your A-number"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For your OPT, if you enter them: your I-765 receipt number, its category and the day it was " +
                    "filed, USCIS’s decision, the day your card came and the first and last day on it, the first day " +
                    "of your OPT job and the last day of a job that ended, and the days without a job you counted " +
                    "before. We use them only to show your case’s steps, to estimate when USCIS decides, to count " +
                    "your days without a job against the limit, to tell you the day your OPT ends, and to email you " +
                    "when USCIS moves your receipt. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes. " +
                    "We never ask for your SEVIS ID or A-number"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"On your own OPT case, the day your OPT ends, the day you reach the limit on days without a job and " +
                    "the days your STEM reports are due, worked out from the dates you entered, to remind you of them " +
                    "by email and on any calendar you connect"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"On a STEM OPT case, the days you handed your school your training plan, each report and each " +
                    "self-evaluation, if you enter them, to show which one is due next"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an H-4 work permit case: the I-765 receipt number, the days it was filed, decided and its card " +
                    "came and ends, the day a renewal was filed, and what it rests on (your spouse’s approved I-140 or " +
                    "their H-1B past six years), if you enter them. We use them only to show your case’s steps, to " +
                    "check its status with USCIS and to remind you of the renewal. They’re never in " +
                    "a firm’s client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For your spouse’s or child’s H-4 status, if you add it beside your H-1B: the receipt number of " +
                    "their Form I-539, and the days it was filed, its biometrics, any request for evidence and the " +
                    "answer, and its decision, if you enter them. We use them only to show the case’s steps, to " +
                    "estimate its wait from the day it was filed and the times USCIS posts, to check its status " +
                    "with USCIS and to remind you when an answer is due. They’re never in a " +
                    "firm’s client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a K-1 case: the I-129F receipt number, and the days it was filed, decided and reached the " +
                    "National Visa Center, the visa interview, the visa, the entry to the United States and the " +
                    "wedding, if you enter them. We use them only to show your case’s steps, to check its status with " +
                    "USCIS and to tell you the day to marry by. You can add a child who comes on a K-2 visa to the " +
                    "same case. None of it is in a firm’s client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For an I-751 case (removing the conditions on a green card), if you enter them: its receipt " +
                    "number and the day it was filed, the dates of your biometrics, interview and decision, and the " +
                    "day your conditional green card ends. We use them only to show your case’s steps, to remind you " +
                    "when the 90 days before that day open for filing, and to email you when USCIS moves your " +
                    "receipt. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes. " +
                    "We never ask for your A-number"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For another USCIS form tracked as its own case (an I-90, I-129, I-131, I-290B, I-526E, I-539, I-601, " +
                    "I-601A, I-730, I-824, I-829, N-336, N-565, N-600 or N-600K), if you enter them: its receipt " +
                    "number, the days it was filed, your biometrics were taken, USCIS asked for more evidence, your " +
                    "interview was held and it was decided, and the visa class. We use them to show your case, count " +
                    "its days, remind you before a day you've entered and email you when USCIS moves it. These facts " +
                    "count in the public figures only as \"Your Cases in the Public Figures\" describes."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you enter them, the day your passport, your I-94 and your visa stamp end. We use them only to" +
                    " show them on your road and calendar and to remind you before each one ends, by email and on any" +
                    " channel you turned on. We never ask for the passport or I-94 number, and none of this shows on " +
                    "any public page"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The USCIS field office handling your I-485, if you choose it or our Chrome extension reads it from your own " +
                    "USCIS account. We use it only to show you the times USCIS posts for that office and the times people " +
                    "report there, to estimate your I-485's dates, and to link that office's page on our site. " +
                    "It counts in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The USCIS field office handling your N-400, N-600 or N-600K, if you enter it. We use it only to show you " +
                    "the times USCIS posts for that office, to estimate your case's dates and, for an N-400, to link that " +
                    "office's page on our site"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The receipt number of your own Form I-539, and the days it was filed, its biometrics, any request " +
                    "for evidence and your answer, and its decision, if you enter them, to check its status with USCIS " +
                    "and remind you when an answer is due"}
                </KeepWhole>
              </li>{" "}
              <li>
                Your National Visa Center case number, if you enter it. We show it on your case so you have it to hand.
                We never look it up anywhere
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you add it, a case’s visa status from the State Department’s status page: the status, whether " +
                    "it’s an immigrant or a K visa or another kind, the days that page says the case was created and last " +
                    "updated, the day you looked, whether you picked it or our Chrome extension read it, and each change. " +
                    "We use it to show it on your case, to tell you when what you save has changed, and to remind you " +
                    "once a week to look again while it can still change, for up to six months after your last look, " +
                    "which you can turn off in Settings. It stays out of the assistant, a case you share and our public " +
                    "figures. We delete it when you remove it, or delete the case or your account"}
                </KeepWhole>
              </li>{" "}
              <li>
                Notes, and any documents you upload to a case. An uploaded file is
                deleted when you delete it, its case or your account
              </li>{" "}
              <li>
                A recruitment log you keep for a case: for each applicant, a reference
                you choose (the form asks for no name or contact details), the dates the
                applicant applied and was contacted, how they were contacted, and the
                job-related reason you recorded. It is deleted when you delete it, its
                case or your account
              </li>{" "}
              <li>
                When you delete a case, or replace it by importing a file, we keep a copy of it for{" "}
                {DELETED_CASE_DAYS} days so you can restore it from Settings. Then it&apos;s erased, along with our
                record of the changes made to the case. After the copy is erased, we keep a record that your account
                deleted the case and when and, if you restored it, when you did. We keep that record until you delete
                your account. Its documents and recruitment log are deleted when you delete the case or replace it, so a restored case comes back without them. It also comes back without the employer&apos;s FEIN, which the copy never holds
              </li>{" "}
              <li>RFI/RFE information and response dates</li>{" "}
              <li>
                <KeepWhole>
                  {"On a case of your own about TPS, DACA, citizenship, an O-1, an I-751 or a K-1, or a Form I-730 for " +
                    "your spouse or child, if you enter them: the day USCIS asked for more evidence, the day your answer " +
                    "is due, the day you sent it, and any title or notes kept with the request. We use them only to show " +
                    "them in your account, to keep an estimate of the wait right where we give one, and to remind you " +
                    "when your answer is due, by email and on any channel you turned on. We send those reminders only to " +
                    "you, never to someone else you’ve added to your reminders, and never to a calendar you connect. " +
                    "They’re never in a firm’s client page or the assistant. They count in the public figures only as " +
                    "\"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you enter them: a notice that USCIS means to deny a filing or take back an approval, with the day " +
                    "it came, the day your answer is due, the day you sent it, and any title or notes kept with it; and " +
                    "the day USCIS revoked a petition’s approval, denied a work permit, a travel document or an H-2 " +
                    "petition, or the day the Department of Labor’s appeals board (BALCA) decided. We use them to show " +
                    "them in your account, to work out where the case stands and the last day to appeal or ask USCIS to " +
                    "look again, to keep an estimate of the wait right where we give one, and to remind you when an " +
                    "answer to a notice is due, by email and on any channel you turned on. On an employer’s or a family " +
                    "petition, they go where a request for evidence on that case goes: a notice’s reminder also to " +
                    "someone you’ve added to your reminders and to a calendar you connect, the notices and days to the " +
                    "assistant when you ask it about the case, and it can save one for you when you ask, and to a client " +
                    "you share the case with. On a case of your own about asylum, TPS, DACA, citizenship, an O-1, OPT, an " +
                    "I-751, an H-4 or a K-1, they’re for you alone: never someone else you’ve added, a calendar you " +
                    "connect, a firm’s client page or the assistant. They’re never in our public figures, except that a " +
                    "notice on an employer’s or a family petition counts the case apart in the totals that show how " +
                    "accurate our estimates are, as a request for evidence does, and the day the appeals board decided " +
                    "counts as \"Your Cases in the Public Figures\" describes."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"When the app shows you an estimate for a step of your own case, we keep that estimate (the step," +
                    " the dates it gave and what it was based on) until the step is decided, then compare it with " +
                    "what happened, to measure how accurate each kind of estimate is. We publish only the totals, " +
                    "never your case"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"We also keep the last estimate your Monday email gave for each case, so the next email can tell you " +
                    "when it moved"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"Your Monday email can also say what DOL did that week with the cases of the employers you follow by " +
                    "email and, if you manage cases for others, of the employers on your cases, which we find from their " +
                    "DOL case numbers. You can turn the Monday email off in Settings"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you give a to-do on a case a day, we put its words and that day in your reminders, by email and " +
                    "push, and in your Monday email. On a case that's private or has a court date, they say only \"Your " +
                    "to-do\". You can also put your to-dos on your calendar addresses. That's off until you turn it on. " +
                    "They go to you alone, never to anyone else your case's reminders are copied to. You can turn each " +
                    "off in Settings."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you gave a case a name, that name is in the emails and notifications we send you about it, " +
                    "including the subject line and a notification’s title, which can show on a locked screen"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"We use the receipt dates on your saved cases to email you once, on the first day USCIS takes a " +
                    "question about a step that’s still pending, and we keep a note that you were told. You can turn " +
                    "deadline reminders off in Settings"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you manage cases for others, you can also keep a client’s asylum, TPS, DACA, naturalization, " +
                    "O-1, OPT, I-751, H-4 work permit or K-1 case: the receipt numbers and dates you enter, to show the " +
                    "case’s steps and when each step may be decided, and remind you of its dates. They’re never in " +
                    "the assistant, and the case can’t be shared through a client link. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"What we don’t collect: your exact location, payment or bank details, and medical records. Our " +
                    "analytics estimate a country or a city from your IP address (Section 7). A wage or a medical " +
                    "exam date is kept only if you add it to your case."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you haven’t saved a case you’re entering or changing, the form keeps what you typed in this " +
                    "browser tab for up to a day, so an idle sign-out or a reload doesn’t lose it. We never receive it, " +
                    "and it’s gone when you save, sign out yourself or close the tab"}
                </KeepWhole>
              </li>
            </ul>{" "}
            <h3 id="counted-cases" className="font-heading text-lg font-bold mt-6 mb-3">
              Your Cases in the Public Figures
            </h3>{" "}
            <p className="text-soft mb-3">
              <KeepWhole>
                {"Unless you switch off \"Count my cases in the public figures\" in Settings, the facts on your saved " +
                  "cases that change how long a case waits are counted in the figures our public pages show. This covers " +
                  "every kind of case you can save: employment, family, asylum, TPS, DACA and the others."}
              </KeepWhole>
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                <KeepWhole>
                  {"What counts: the day of each step, such as filed, biometrics, interview and decided, and whether it " +
                    "was approved or denied; the form and category; premium processing; a request for evidence and the " +
                    "day it was answered; the country of birth; the priority date; and the USCIS office, service " +
                    "center, asylum office or consulate. Dates we filled in from your own USCIS account count too"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a PERM case, the day an audit was answered, and the days a reconsideration or an appeal to the " +
                    "Board of Alien Labor Certification Appeals was asked for and answered. For an account made before " +
                    "this line was added, they count only if you say yes when we ask."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you save updates from your USCIS account to a case, the day, form and code of each one count too, " +
                    "including updates with no new notice. For an account made before this line was added, they count " +
                    "only if you say yes when we ask."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"What never counts: a name, an employer, a law firm, a job, a case number, receipt number or " +
                    "A-number, why a visa was refused, what an immigration judge decided, a note, a document or " +
                    "anything else about your account"}
                </KeepWhole>
              </li>{" "}
              <li>
                Only counts and times across many cases are published, never one case. Nothing is shown from fewer than
                five cases, and how asylum cases ended is shown only as totals
              </li>{" "}
              <li>
                If you manage cases for others, the same facts count from your clients&apos; cases. Switch it off if a
                client hasn&apos;t agreed
              </li>{" "}
              <li>
                For an account made from December 26, 2026, the switch starts on. If your account is older, we ask you
                once, and these facts count only if you say yes. If you already count your cases, the dates you agreed
                to keep counting
              </li>{" "}
              <li>
                Counting your cases makes the figures better for everyone waiting on the same step. The risk is small,
                since only counts and times across many cases are published, never your case. A family-based timeline
                can hold a relative&apos;s dates, so count it only if they&apos;re comfortable with that
              </li>{" "}
              <li>
                When you switch it off, or delete a case or your account, that case leaves the figures at the next
                update, within the hour
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you leave it on, we also count the days since your I-589 was filed and show them beside the waits " +
                    "from shared asylum timelines, on your case's page alone."}
                </KeepWhole>
              </li>
            </ul>{" "}

            <h3 id="reminder-recipients" className="font-heading text-lg font-bold mt-6 mb-3">
              A Second Person for a Case&apos;s Deadline Reminders
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                If you add a second address to a case&apos;s deadline reminders, such as a paralegal&apos;s or the
                employer&apos;s HR contact&apos;s, we email it once to ask it to confirm. That email names you by the
                name on your account, cut short if it&apos;s long. It calls you a PERM Tracker user when your account
                has no name, or when the name breaks the plain-text rule. Under that rule, a name may hold only Latin
                letters (the common accented ones included), digits, spaces and a few punctuation marks: hyphens and
                dashes, round brackets, the ampersand, comma, apostrophe, full stop and slash. Nothing in it may be
                written as a web address, an email address or a phone number either. It names the case by its employer
                and job title, or calls it a PERM case when either one breaks the same rule
              </li>{" "}
              <li>
                Only after it confirms do we send it that case&apos;s deadline reminders. They name the employer,
                the job title and the deadlines only. They call the case a PERM case by the same rule, checked each
                time one is sent. Nothing else from the case or your account is included, not even your name
              </li>{" "}
              <li>
                They follow your own email switches in Settings. When &quot;Email notifications&quot;,
                &quot;Deadline reminders&quot; or the switch for a kind of deadline is off, that reminder goes to
                neither of you
              </li>{" "}
              <li>
                Each reminder has a link that stops them with one click. It ends your account&apos;s reminders to
                that address on every case and deletes the address from each one. The invitation has a link that
                says not to invite the address again, and it deletes the address from that invitation. Each case
                shows you that they were stopped
              </li>{" "}
              <li>
                The invitation&apos;s link puts the address on a list that refuses every account&apos;s invitations
                to it from then on. A reminder&apos;s Stop link puts it on the list for your account only, so other
                accounts can still invite it. We keep the list as a keyed one-way hash of each address. It can tell
                us an address is on it, but it can&apos;t be read back as addresses. A refusal of every account has
                no time limit. A refusal of your account is deleted with your account
              </li>{" "}
              <li>
                If you try to invite an address we won&apos;t invite, you get one plain answer that doesn&apos;t say
                which: an address that refused, one we can&apos;t email, and one you&apos;ve invited twice all look
                the same. Each try counts toward the {REMINDER_INVITES_PER_ACCOUNT.limit} invitations your account
                can send a day
              </li>{" "}
              <li>
                Your account can invite the same address twice in all, even if an invitation lapsed or you removed
                it. To count them, we keep the same keyed hash of the address with your account, never the address.
                We also keep the number of invitations and the date of the last one. It&apos;s all deleted with
                your account
              </li>{" "}
              <li>
                We keep the address until it stops the reminders, you remove it, or you delete the case or your
                account. An invitation that isn&apos;t confirmed is deleted, with its address, after 30 days, and
                nothing else is sent to it. When the address goes, so does any email to it still waiting to be
                resent
              </li>{" "}
              <li>
                If the account holder asks for the invitation in the chat, we email that person only after the account
                holder presses Confirm on a card that shows the address, and the invitation then follows the same rules
                as one sent from the case&apos;s page.
              </li>
            </ul>{" "}

            <h3 id="cases-shared-with-you" className="font-heading text-lg font-bold mt-6 mb-3">
              A Case a Law Firm Shares With You
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                If a law firm&apos;s account invites you to see a case it keeps for you, we store your email address
                with the invitation. Once you accept, you see that case in your own account, read-only, and you can
                turn on its alerts. You or the firm can end the link at any time, and ending it removes the case from
                your account. The firm sees only that you accepted, unless you choose to show it what your USCIS account says about
                that case. You see exactly what it would see first: for each receipt you agree to, the status, the day
                USCIS received it, and each update and its day, new ones included. It never sees any other receipt,
                notice or case in your account. We keep only your choice, never a copy for the firm, and the firm stops
                seeing it as soon as you turn it off or the link ends. The invited address is deleted when an invitation ends, and the invitation&apos;s record 30 days after
              </li>{" "}
              <li>
                <KeepWhole>
                  {"You can also suggest a date that's missing from that case. The firm sees the step, the date and that it " +
                    "came from the person at the address it invited, and decides whether to add it. We tell the firm in its " +
                    "account, and by email unless it turns that off. We delete a suggestion when the firm accepts it, when " +
                    "you take it back or when the link ends"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If your law firm asks you for something on a case it shares with you, you both see the words, the day " +
                    "and when you ticked it done. We send you an email that there's something to do, without saying " +
                    "what. The words are on your calendar and in your Monday email, except on a case you've marked " +
                    "private. A request is deleted 30 days after you tick it, or when the sharing ends"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"Once you accept, that case's dates also show in your own calendar, your Monday email and your account's " +
                    "search. Only you see them there, and you can turn the Monday email off in Settings"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The shared page also says whether a visa number is available for the case this month. We work that " +
                    "out from the country of birth on the case, and the page shows only the answer, never the country"}
                </KeepWhole>
              </li>
            </ul>{" "}
            <h3 id="cases-you-share" className="font-heading text-lg font-bold mt-6 mb-3">
              A Case You Share With Someone
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                If you share your own case with someone you choose, your attorney for example, we store the email
                address you invite with the invitation. Once they accept, they see that case in their own account,
                read-only: its case and receipt numbers and its dates, never your notes, your documents or anything
                else in your account, and they can turn on its alerts. You can end the link at any time, and ending it
                removes the case from their account. The invited address is deleted when an invitation ends, and the
                invitation&apos;s record 30 days after
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The shared page also says whether a visa number is available for the case this month. We work that " +
                    "out from the country of birth on the case, and the page shows only the answer, never the country"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"A case can hold details about other people, like a spouse, a child or a client. Sharing it " +
                    "shares their details too, so share it only with someone they’d be comfortable with."}
                </KeepWhole>
              </li>
            </ul>{" "}

            <h3 id="colleagues" className="font-heading text-lg font-bold mt-6 mb-3">
              Colleagues Who Work on Your Cases
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                <KeepWhole>
                  {"If you invite a colleague to work on your cases, they sign in with their own account and can see and " +
                    "change every case you keep, except any you've marked as your own. Everyone on the team sees each " +
                    "other's names, or the email address of an account with no name, and which of them has each case. We " +
                    "keep the email address you invite, who each case is given to, and a record of who added or changed " +
                    "it. They can't see your settings or your password, or delete a case. Either of you can end it in " +
                    "Settings at any time, and their access ends at once. The invited address is deleted when an " +
                    "invitation or a place on the team ends, and its record 30 days after."}
                </KeepWhole>
              </li>{" "}
              <li>We also keep which colleague each to-do is given to.</li>
            </ul>{" "}

            <h3 id="shared-recruitment-records" className="font-heading text-lg font-bold mt-6 mb-3">
              Recruitment Records You Share by Link
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                If you share a case&apos;s recruitment record by link, anyone with the link can see that record,
                with no sign-in, until you turn the link off: the employer, the job title, the recruitment steps
                and their dates, the filing window and the recruitment log (each applicant&apos;s reference, the
                dates they applied and were contacted, how they were contacted, the outcome and the reason you
                recorded). Nothing else from your account is shown
              </li>{" "}
              <li>
                That leaves out the beneficiary identifier, notes, documents, case numbers and the wage, and any
                note you keep on an applicant you hired or are still considering
              </li>{" "}
              <li>
                We keep only a one-way hash of the link, so it can&apos;t be shown again. Our server&apos;s request
                logs and our error reports blank the key in the page&apos;s address. The page it opens runs
                no analytics, isn&apos;t indexed by search engines and tells the browser not to pass its address
                on. We note the day the link was last opened, to show you on the case, and the note says nothing
                about who opened it
              </li>{" "}
              <li>
                A link you turn off stops working at once. A link is deleted when you delete its case or your
                account
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              User Preferences
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>UI settings (dark mode, sorting preferences)</li>{" "}
              <li>Notification preferences (email, push, quiet hours)</li>{" "}
              <li>Dismissed deadline alerts</li>{" "}
              <li>Calendar sync preferences</li>{" "}
              <li>AI chat action mode preferences</li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Contact Form Submissions
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                Name, email address and message text you submit through the
                contact form, plus the submitting IP address, which we use only
                to limit abuse and keep with the message
              </li>{" "}
              <li>
                Submissions are stored and forwarded to the inbox we read, in
                Gmail, so we can reply. They’re never used for marketing and
                never shared. We keep them, and the email you send to an
                @permtracker.app address, until you ask us to delete them (see
                Section 14)
              </li>{" "}
              <li>
                Each submission, like each email sent to an @permtracker.app
                address, goes through a spam check first (see Section 9). A
                message the check holds is stored for us to read and deleted 30
                days later
              </li>
            </ul>{" "}

            <h3 id="email-alerts" className="font-heading text-lg font-bold mt-6 mb-3">
              Email Alerts Without an Account
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                You can ask for an email when DOL changes a case’s status, when
                DOL’s queue reaches your filing month, when a visa bulletin
                cutoff moves, when the cases of an employer you follow change status,
                when the cases in a USCIS receipt block you follow move, or once a day
                with the USCIS receipt blocks whose cases moved.
                No account is needed. For each, we keep your email address, what
                you asked to follow (a case number, a filing month, a bulletin
                category and country, an employer’s page, a receipt block, or the daily summary), the page you signed
                up on, and when we confirmed, checked and emailed. The queue alert also asks, if you choose to say, whether you’re an
                attorney, an applicant or an employer
              </li>{" "}
              {BULLETIN_DATE_OPEN ? (
                <li>
                  If you add your priority date to a visa bulletin alert, we keep it with the alert and use it only to
                  tell you whether your date is current. It&apos;s deleted when you stop the alert
                </li>
              ) : null}{" "}
              <li>
                If you&apos;re signed in, the news about a receipt block you follow also shows in your account&apos;s
                notifications
              </li>{" "}
              <li>
                You can also ask for our weekly digest (DOL’s queue, visa
                bulletin moves, USCIS times and new rules, in one email). It
                needs the same confirming click, and we keep your email address
                and when you confirmed
              </li>{" "}
              <li>
                If you switch on &quot;Email me when this line moves&quot; on a case, we send the visa bulletin
                alert for that case&apos;s line (its category and the bulletin column its country falls in) to your
                account&apos;s address. It&apos;s the same alert anyone can sign up for on the bulletin pages, with the
                same link to stop it in every email. We store your address and the line, never the country of birth
                itself. Two cases on the same line share one alert. If your account&apos;s address hasn&apos;t been
                confirmed, we email it once to ask first. The alert stops when you switch it off, use the link in an
                email, or delete your account
              </li>{" "}
              <li>
                <KeepWhole>
                  {"A link in an email we send to your confirmed address can turn on a visa bulletin alert for that " +
                    "address, with the priority date from your case filled in. The link works once, for 30 days"}
                </KeepWhole>
              </li>{" "}
              <li>
                If you follow a prevailing wage request and DOL later publishes
                a PERM filing that looks like the one it led to, we email you
                once to say so (“A PERM that may be yours”). It’s matched from
                DOL’s published records, and its link stops that one alert
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you follow an H-2B or CW-1 wage request or an H-2A job order, we also look in DOL’s published " +
                    "records for the application that may follow it, and tell you once for each one we find, by the way " +
                    "you chose to follow it. We keep the case numbers we’ve told you about, so you aren’t told twice"}
                </KeepWhole>
              </li>{" "}
              <li>
                If you follow policy changes, we keep your email address and the kinds of change you picked, and email
                you when one is recorded, until you stop
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you follow one country’s TPS, we keep your email address and the country, to email you when a new " +
                    "notice about that country’s TPS is recorded, until you stop"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you ask to hear when USCIS posts a new count of pending I-485s, we keep your email address and " +
                    "email you each time USCIS posts one, until you stop."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you follow a law firm, we keep your email address and the firm, to email you when the Labor " +
                    "Department’s quarterly file adds cases that firm filed. You can stop it from any email or your " +
                    "email settings"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you follow an immigration court, we keep your email address, the court and the figures we " +
                    "last sent you for it, to email you when the immigration courts’ monthly file shows its cases " +
                    "waiting or its median wait has moved. You can stop it from any email or your email settings"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you follow an employer’s H-1B filings, we keep your email address and the employer, to " +
                    "email you after a week in which it filed new H-1B applications with the Labor Department. You " +
                    "can stop it from any email or your email settings."}
                </KeepWhole>
              </li>{" "}
              <li>
                {"If you follow an employer’s open jobs, we keep your email address, the employer, how often you want " +
                  "to hear, and the job title and state if you pick them, to email you when it posts new ones. You " +
                  "can stop it from any email or your email settings."}
              </li>{" "}
              {JOB_SEARCH_TEXT_LIVE ? (
                <li>
                  {"If you follow a search of open jobs, we keep your email address, the job title, state and sponsorship " +
                    "choice you searched with, and how often you want to hear, to email you when an employer posts a job " +
                    "that matches. You can stop it from any email or your email settings."}
                </li>
              ) : null}{" "}
              <li>
                <KeepWhole>
                  {"If you follow the month the National Visa Center is scheduling at a consulate, we keep your email " +
                    "address, the consulate, the kind of case and the month your case was complete, to send you one " +
                    "email when State’s table reaches that month. You can stop it from any email or your email settings"}
                </KeepWhole>
              </li>{" "}
              <li>
                Nothing else is sent until you click the link in our
                confirmation email. If you don&rsquo;t confirm an alert, we send one
                reminder the next day. An unconfirmed sign-up is deleted
                after 30 days. If
                you’re signed in with a confirmed address and choose to watch
                your own case during setup, that alert starts at once
              </li>{" "}
              {OWN_ADDRESS_STARTS_AT_ONCE ? (
                <li>
                  {"If you're signed in with a confirmed address and ask to follow something at that same address, it " +
                    "starts at once with no confirmation email, and every email still has a link that stops it. Any " +
                    "other address gets the confirmation email. With the mark in your browser that says you're signed " +
                    "in, our follow forms also fill your own address in for you"}
                </li>
              ) : null}{" "}
              <li>
                Your IP address is used only to limit how many sign-ups one
                address can make. It’s kept in our rate-limit records, not with
                the alert, and those are deleted within a day
              </li>{" "}
              <li>
                If you follow a form and filing month without a receipt, we keep the form, the month and your email,
                and email you when our sample shows USCIS deciding that month&apos;s cases
              </li>{" "}
              <li>
                If you follow a USCIS form or field office&apos;s posted processing time, we keep your email address
                and what you follow, and email you when USCIS posts a new time for it, until you stop following
              </li>{" "}
              <li>
                If you follow a consulate&apos;s visa interview wait, we keep your email address, the consulate and visa you
                follow and the last wait we told you, and email you when the State Department prints a new one, until
                you stop following
              </li>{" "}
              <li>
                A case alert keeps watching for a year after DOL decides the
                case, in case it’s appealed or reopened, and then stops
              </li>{" "}
              <li>
                A copy of each alert email waits with us until it’s sent, and is
                deleted 30 days after that. An email that fails to send is kept
                whole for up to 14 days while we try again, and a confirmation
                email held back by our daily sending limit for up to 7
              </li>{" "}
              <li>
                Every alert email has a link that stops it: one click on your mail
                app’s own Unsubscribe, or one button on the page the link
                opens. It also links to a page listing everything your address
                receives, where you can turn any of it off. When you stop an alert, we keep a
                note that your address opted out, so it can’t be restarted
                without a new confirmation. To have that note deleted too, write
                to{" "}
                <a href="mailto:support@permtracker.app" className="link">
                  support@permtracker.app
                </a>
              </li>{" "}
              <li>
                If you delete your account, the alerts sent to its email address
                stop as well
              </li>
            </ul>{" "}

            <h3 id="product-updates" className="font-heading text-lg font-bold mt-6 mb-3">
              Product Update Emails
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                If you have an account, we may email you occasional product
                updates: new features and changes to PERM Tracker. You can turn
                them off at any time in Settings, under Notifications, or with
                the unsubscribe link in any of them. Turning them off doesn’t
                stop the reminders, alerts and account emails you’ve set up
              </li>{" "}
              <li>
                Among them, one note a week after you sign up about your own cases, asking how PERM Tracker is working
                for you. Accounts made before this note began get it once
              </li>{" "}
              <li>
                If you have an account, a short note about every two months asking how PERM Tracker is working for
                you, written around your own cases. It&apos;s a product update, so turning those off in Settings stops it
              </li>{" "}
              <li>
                Without an account, you get product updates only if you tick the
                box for them when you sign up for an alert, and then confirm it
              </li>{" "}
              <li>
                We send them through Resend, which keeps your email address,
                your first name if you gave one, and whether you’ve turned them
                off (see Section 13)
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Reviews
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                The rating, review and name you submit through the review form.
                Once we approve a review, its rating, text and name show on the
                site
              </li>{" "}
              <li>
                <KeepWhole>
                  {"This browser keeps a key for the last review you sent from it, so you can change its words " +
                    "later. New words wait until we’ve read them, and the words we approved before stay on the site " +
                    "until then. If we don’t show the new words, we delete them."}
                </KeepWhole>
              </li>{" "}
              <li>
                An email address, if you give one. It&apos;s never shown or
                shared, and is used only to follow up about your review. If
                you&apos;re signed in, or arrive from a link in our email, the
                form fills in your name and address for you to keep or change.
                A link from our email is kept in this browser for one day,
                sealed so it can&apos;t be read there, so the form still knows
                it&apos;s you after a reload; it&apos;s cleared once you send
                the review
              </li>{" "}
              <li>
                The submitting IP address, used only to limit spam and never
                stored with the review
              </li>{" "}
              <li>
                A review we don&apos;t show (spam, abuse, someone&apos;s
                personal details, or not about PERM Tracker) has its words,
                name and email deleted 90 days after we decide; its rating and
                the reason stay
              </li>{" "}
              <li>
                After a rating of 3 stars or fewer, an optional private note on
                what we could do better. Only we read it; it&apos;s never shown
                with the review, and it&apos;s deleted 90 days after you send it
              </li>{" "}
              <li>
                The 1 to 5 rating you tap in a case&apos;s last alert email,
                kept with your address and the case, the time of each tap, and
                the browser line your browser sends with it. We keep that line
                so a mail scanner opening the links isn&apos;t counted as your
                rating. A note you add can be kept without your address. Once
                we approve it, the rating can show on the reviews page as
                &quot;Case alert reader&quot; with the month, never with your
                name, address or case. If you also write a review, it takes the
                rating&apos;s place, so you&apos;re counted once. The same rating tapped
                in a USCIS receipt&apos;s last alert email is kept with your address and that it was about a receipt, never
                the receipt number. The same rating tapped in the app is kept with your address
              </li>
            </ul>{" "}

            <h3 id="community-timelines" className="font-heading text-lg font-bold mt-6 mb-3">
              Timelines You Share
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                <KeepWhole>
                  {"On a case’s page, a USCIS office’s page or the green card timelines page you can save your " +
                    "green card case’s dates: for an employment-based case, those after PERM, and for a " +
                    "family-based case, those from the I-130 on (the I-130, the I-140, the I-485, a biometrics " +
                    "appointment, a work permit, a " +
                    "travel document, a Supplement J approval, an interview, the green card, the day premium " +
                    "processing was requested, the move to a field office, the card’s arrival) and a few choices " +
                    "from fixed lists, such as your category, your country, whether the case is the main " +
                    "applicant’s or a spouse’s or child’s, whether the interview was held or waived, and whether one " +
                    "interview covered both the I-130 and the I-485 or was for your whole family, the USCIS " +
                    "office handling your I-485 and the service center that took it in. You can also add the " +
                    "updates your own USCIS account showed: the day, the form and the code, and what you did to " +
                    "move the case (a service request, an Emma chat, a call, a congressional inquiry, the CIS " +
                    "Ombudsman or an expedite request), each with its day, and a spouse’s H-4 dates (the H-4 " +
                    "extension and the H-4 work permit, each filed and approved, and whether the work permit was " +
                    "filed with the extension). On the site they show as days from filing to approval and that " +
                    "route, and an H-4 work permit approved this week counts toward the week's tally once five " +
                    "people report one. No receipt number is asked for or kept. There’s no free-text box. The one " +
                    "thing you can type is an account code, 2 to 6 letters and digits, and we read any code that " +
                    "isn’t on our list before the timeline shows. A PERM case number is optional; when you give " +
                    "one, the PERM dates come from DOL’s own record and are never typed by you, and the number is " +
                    "never shown on any page"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a case finishing abroad: the day the National Visa Center created the case, the welcome " +
                    "letter, the fees paid, the DS-260 submitted and the day the case was documentarily complete. " +
                    (NVC_ROW_OPEN
                      ? "We use them for the consular figures on the site. If you chose to show your timeline in the " +
                        "public lists, its row shows these days too, as days from filing, never the dates, and never " +
                        "with your name or a case number."
                      : "We use them only for the consular figures on the site, and they never show with your name or a " +
                        "case number")}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"For a case finishing abroad, if you add them: the day a consulate put your visa on hold under 221(g) " +
                    "and why, picked from a short list, the day you sent the documents it asked for, the day your passport " +
                    "came back with the visa and the day you entered the US. If you share from a saved case, we fill in the " +
                    "days it already holds for you to check first. We use them for the consular figures on the site, each " +
                    "over at least five cases, and to tell when two reports are the same case. If you chose to show your " +
                    "timeline in the public lists, its row shows these days too, as days from filing, never the dates, and " +
                    "never with the reason, your name or a case number"}
                </KeepWhole>
              </li>{" "}
              {RFE_DAYS_OPEN ? (
                <li>
                  <KeepWhole>
                    {"If you add them, each request for evidence USCIS sent you: the form it was on, what it asked for, " +
                      "the days it came and you answered, and how it ended. They count in the figures. If you chose to " +
                      "show your timeline in the public lists, its row shows the days too, as days from filing, never the " +
                      "dates."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              <li>
                <KeepWhole>
                  {"If you give it, the day USCIS denied your I-140 or I-485. We use it in figures, such as how " +
                    "long a denial takes and how many petitions were denied. If you chose to show your timeline in the public " +
                    "lists, its row shows the denial too, as days from filing, never the date."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you give it, the day of an interview on your I-130. We use it for a figure of how long that " +
                    "interview takes to come. If you chose to show your timeline in the public lists, its row shows it too, as " +
                    "days from filing, never the date."}
                </KeepWhole>
              </li>{" "}
              {CONSULATE_OPEN ? (
                <li>
                  <KeepWhole>
                    {"For a case finishing abroad, the consulate that has it, if you pick one. We use it for that consulate’s " +
                      "figures, each over at least five cases. If you chose to show your timeline in the public lists, its row " +
                      "names the consulate only once at least five listed timelines name it."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              {PRIORITY_DATE_OPEN ? (
                <li>
                  <KeepWhole>
                    {"Your priority date, if you give it. We use it only in totals over at least five people, such as how far the " +
                      "cases with a priority date near yours have got. It’s never on a timeline’s row in the public lists."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              {HELD_STATUS_OPEN ? (
                <li>
                  <KeepWhole>
                    {"The status you hold while you wait, picked from a short list (such as H-1B, L-1 or F-1), if you say so. " +
                      "We use it only in totals over at least five people, never on a timeline’s row."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              {NOID_OPEN ? (
                <li>
                  <KeepWhole>
                    {"Whether a notice from USCIS was a request for evidence or a notice of intent to deny, if you say so. We " +
                      "count the two apart, and if you chose to show your timeline in the public lists, its row says which it was."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              {INTERVIEW_SCHEDULED_OPEN ? (
                <li>
                  <KeepWhole>
                    {"The day USCIS or the consulate told you your interview was scheduled, if you give it. We use it for " +
                      "a figure of how much notice people get. If you chose to show your timeline in the public lists, its " +
                      "row shows it too, as days from filing, never the date."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              <li>
                <KeepWhole>
                  {"For a shared timeline, whether your biometrics appointment was attended, waived, or reused from " +
                    "earlier fingerprints and photo, if you say so. We show it only as a count"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you add them, the papers beside your case: an OPT or STEM OPT work permit, an I-539 for a visitor, " +
                    "a student or an L-2 spouse or child, the day a Supplement J was filed, the Department of Labor's " +
                    "request for information on a PERM, a request for evidence on the I-130 (the day it was dated and the " +
                    "day you answered), an I-129F for a fiancé(e), an O-1 petition and an I-751 (each filed and approved, " +
                    "and whether premium processing was used for the O-1), and an N-400 (filed, and the day of the oath), " +
                    "and a work permit that rests on a pending asylum case, on TPS or on parole (the days it was filed and " +
                    "approved and the card arrived, and whether it was a first card or a renewal), which we count only in " +
                    "a median over at least five people and never list or show by office, " +
                    "each with its dates, and whether you asked for premium processing. " +
                    "They count only toward the anonymous medians"}
                </KeepWhole>
              </li>{" "}
              {AFTER_CARD_TIMELINES_OPEN ? (
                <li>
                  <KeepWhole>
                    {"You can also share an I-751 or an N-400 on its own: the days it was filed, your biometrics were " +
                      "taken, your interview was held and it was approved or denied, for an N-400 the day of your " +
                      "oath, and the USCIS office that has it. Each is optional. We never ask for your name, your " +
                      "A-number or a receipt number. They count in totals from at least five people. If you tick " +
                      "\"Show my timeline in the public lists\", the list shows days from filing, never the dates." +
                      (AFTER_CARD_OFFICE_OPEN
                        ? " If you chose to show your timeline in the public lists, its row names the USCIS office only once " +
                          "at least five listed timelines name it."
                        : "")}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              {STATUS_TIMELINES_OPEN ? (
                <li>
                  <KeepWhole>
                    {"You can also share a TPS case (Form I-821) or a DACA case (Form I-821D) on its own: the days it was " +
                      "filed, your biometrics were taken, USCIS asked for more evidence and it was approved or denied, the " +
                      "day your work permit was approved, whether it's your first or a renewal, and for TPS the day your " +
                      "work permit was filed and the country. Each is optional. We never ask for your name, your A-number " +
                      "or a receipt number. They count in totals from at least five people. Your country is used only to " +
                      `say how long that country's cases took, to the nearest month, once at least ${TPS_COUNTRY_FLOOR} people have given it. ` +
                      "If you tick \"Show my timeline in the public lists\", the list shows days from filing, never the " +
                      "dates, and says whether it's a first request or a renewal only once at least five listed timelines " +
                      "say the same."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              {OTHER_FORM_TIMELINES_OPEN ? (
                <li>
                  <KeepWhole>
                    {"You can also share another USCIS form on its own: an I-90, I-129, I-129F, I-131, I-290B, I-526E, I-539, I-601, I-601A, " +
                      "I-730, I-824, I-829, N-336, N-565, N-600 or N-600K. We ask for the days it was filed, your biometrics were taken, USCIS " +
                      "asked for more evidence, your interview was held and it was approved or denied, the visa class for an I-129 or an I-539, " +
                      "whether you paid for premium processing, and the USCIS office or service center that has it. Each is optional. We never " +
                      "ask for your name, your A-number or a receipt number. They count in totals from at least five people. If you tick \"Show " +
                      "my timeline in the public lists\", the list shows days from filing, never the dates, and names the visa class or the " +
                      "office only once at least five listed timelines name it. An I-601, an I-601A or an I-730 counts only in totals and is " +
                      "never listed."}
                  </KeepWhole>
                </li>
              ) : null}{" "}
              <li>
                <KeepWhole>
                  {"If you share an asylum timeline: the days your I-589 was filed, your fingerprints were taken, " +
                    "your interview was held and the asylum office decided, whether it granted your case, denied it " +
                    "or referred it to an immigration judge, and which asylum office has it. Each is optional. We " +
                    "never ask for your name, your country, your A-number or a receipt number. We use them only in " +
                    "totals: how long each step took, for everyone together and for each asylum office, from at least " +
                    "five people, and how many cases ended each way, for all offices together, from at least 20 " +
                    "decisions. An asylum timeline is never listed, even without your name, and never shown by itself " +
                    "in our search, our downloads or our API"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"On an NIW or EB-1 timeline you may also add your field of work, whether your work is research or " +
                    "industry, and whether you or a lawyer filed. They’re optional, shown only in totals, and never " +
                    "with your other dates."}
                </KeepWhole>
              </li>{" "}
              <li>
                No account is needed. Your browser keeps a random key for your
                timeline, and we keep only a one-way hash of it. Anyone using
                that browser can change or remove the timeline, and removing it
                deletes it. The form can show you that key as an edit code, so
                you can open the timeline on another device; anyone you give
                the code to can change or remove it too
              </li>{" "}
              <li>
                We check each timeline as you save it: dates that can’t be right
                are refused, and one with an account code we haven’t seen waits
                until we’ve read the code. Anything else shows and counts at once,
                and we still look at each one after, declining a second copy or a
                test. A declined timeline stays visible to you, so you can fix it,
                and to nobody else
              </li>{" "}
              <li>
                We also keep a hash of your IP address with the timeline, to
                limit how many timelines one address can save. It’s made with a
                secret key, so it can’t be turned back into your address by
                trying every address; timelines saved before November 4, 2026
                carry an older hash made without that key. We treat both as
                personal data
              </li>{" "}
              <li>
                If you tick &quot;Show my timeline in the public lists&quot;,
                it’s listed on the green card timelines page and on its USCIS
                office’s page, and can be found in our search, with the month
                you filed and how many days each step took. A list never shows a case number, an employer or an
                exact date. The full list shows nothing until {BOARD_OPENS_AT}{" "}
                people have shared, and one office’s list nothing until{" "}
                {OFFICE_LIST_OPENS_AT} people from that office have. A row shows
                how many account updates and contacts it has and their codes and
                kinds, never their dates, and names a service center only once{" "}
                {OFFICE_LIST_OPENS_AT} shared timelines name it
              </li>{" "}
              <li>
                Whether or not you tick that box, once we’ve checked your
                timeline your dates count toward the anonymous medians on those
                pages and in our free API, which show no figure from fewer than {METRIC_MIN_N}{" "}
                timelines. Your account codes count the same way: how many
                timelines report a code shows only once {METRIC_MIN_N} do
              </li>{" "}
              <li>
                Anyone who looks up the same case number can see how many
                timelines were saved for it and how many report each step, but
                only once at least {MIN_CASE_REPORTERS} people have added dates
                for that case. They can never see the dates
              </li>{" "}
              <li>
                We keep a timeline until you remove it, or until we take it down. To have one removed without the
                browser or the edit code that saved it, email{" "}
                <a href="mailto:support@permtracker.app?subject=Remove%20my%20timeline" className="link">
                  support@permtracker.app
                </a>{" "}
                with the office and the dates you gave
              </li>{" "}
              <li>
                <KeepWhole>
                  {"The USCIS account reader reads what you paste into it in your own browser. Nothing you paste " +
                    "is sent to us or stored until you save it, and analytics never records it. Before anything can " +
                    "be saved with a timeline, it leaves out your name, A-Number, date of birth, address and receipt " +
                    "number. It keeps only each update's day, form and code and the day USCIS last updated the case, even " +
                    "with no new notice, and your I-485's service center and the day USCIS received it. Those reach us only if you tick the box to save them with your timeline " +
                    "and press Save"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If our Chrome extension saved updates from your USCIS account, you can add them to the timeline you " +
                    "share. We copy only each update's day, form and code, never the receipt number, and only when you " +
                    "tick the box for it and press Save."}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you're signed in and press Save to my case, the updates you pasted (each update's day, form " +
                    "and code and the day USCIS last updated the case, even with no new notice, and the receipt number they belong to) are saved to your own case, as if you had " +
                    "typed them in. If you manage cases for other people, or keep a case for your spouse or child, you " +
                    "can save what you paste to their case instead. It's kept with that case, seen by whoever can " +
                    "already see the case, and deleted with it. Paste only an account you're allowed to open. Updates " +
                    "for a form your case has no place for are kept in your account's settings, where you can delete " +
                    "them. Until you press Save in your account, they wait only in that browser tab. If you " +
                    "paste the receipt details from your USCIS account and press Save to my case, we also keep the USCIS " +
                    "office holding that case and fill in your I-485's field office when you haven't entered one. When you press " +
                    "Save to my case, we also keep USCIS's own estimate for the case (the days it gives and the step it " +
                    "says comes next), the title and date of each notice your account lists, and whether a request for " +
                    "evidence is open and the date it gives. We never keep the notices themselves"}
                </KeepWhole>
              </li>{" "}
              <li>
                When you tick that box and save, we also keep when you ticked it and the version of this policy you
                agreed to, for as long as we keep the timeline
              </li>
            </ul>{" "}

            <h3 id="consulate-reports" className="font-heading text-lg font-bold mt-6 mb-3">
              Consulate Reports
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                <KeepWhole>
                  {"On a consulate’s page, anyone who had a visa appointment there can report it: the kind of " +
                    "visa and its exact category (such as EB-2 or F2A), whether it was an interview or a drop box, " +
                    "the month NVC said the case was complete, the dates of the appointment letter, the interview, " +
                    "the approval and the visa, and what happened (such as a 221(g) with the reason given, its " +
                    "slip colour and whether you were asked to email documents, a refusal and its ground, or who " +
                    "cancelled or moved the interview), and, if you add them, the day you saw an open appointment slot at " +
                    "that consulate, and whether you asked for an expedited appointment, the day you asked and the " +
                    "answer you got and, for a K-1, the days your I-129F petition was filed and approved. Each is a " +
                    "date or a choice from a fixed list. There’s no " +
                    "free-text box"}
                </KeepWhole>
              </li>{" "}
              <li>
                No account is needed, and we never ask for or keep a name or a
                case number. Your browser keeps a random key for that
                consulate, and we keep only a one-way hash of it. Anyone using
                that browser can change or remove the report, and removing it
                deletes it
              </li>{" "}
              <li>
                We keep a hash of your IP address with the report, to limit how
                many reports one address can add. It’s made with a secret key,
                so it can’t be turned back into your address by trying every
                address, and it’s deleted from the report about a day after you
                save it. The record our limits keep of each save is deleted
                about a day later too. We treat both as personal data
              </li>{" "}
              <li>
                <KeepWhole>
                  {"Reports count toward the figures on that consulate’s page and on the consulates page and on " +
                    "the I-129F processing time page, which say they’re self-reported by visitors and not the " +
                    "State Department’s data. They never show a single report, and show no figure from fewer than " +
                    "3 reports"}
                </KeepWhole>
              </li>{" "}
              <li>
                We keep a report until you remove it, or until we take it down.
                To have one removed without the browser that saved it, email
                support@permtracker.app with the consulate, the kind of visa and
                the dates you gave
              </li>
            </ul>{" "}

            <h3 id="case-numbers" className="font-heading text-lg font-bold mt-6 mb-3">
              Case Numbers You Look Up or Save
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                When you look up a DOL case number we don’t hold yet, we ask
                DOL’s public case-status service about it. If DOL has a record,
                we add it to our case tables, where it shows like any other case
                DOL publishes: its number, status, employer, job title and filing
                date. Nothing about you is stored with it. When you press the button that
                checks a case with DOL now, we send DOL the case number only, and we keep
                only a daily count of these checks.
              </li>{" "}
              <li>
                Like any web server, ours keeps a log of each request for 14 days:
                your IP address, the address of the page asked for (which includes
                a case number or receipt number typed into it), the page you came
                from and your browser’s user agent. A diagnostic log on the
                same server, kept for 30 days, records errors and can name the
                case number that was being looked up. We use both to keep the
                site running and to stop abuse
              </li>{" "}
              <li>
                A DOL case number you save in your account, and any case number
                someone asks us to watch by email, browser notification or
                webhook, is checked with DOL every 5 minutes on weekdays from 7
                AM to 9 PM Eastern, and every 30 minutes at other times. We send
                DOL the case number only. What DOL returns goes into the same
                case tables, so a saved case DOL knows becomes part of the case
                records we show. You can turn this off for one saved case, or
                for every case in your account, in the app
              </li>{" "}
              <li>
                Our analytics removes case numbers from page addresses before
                anything is sent
              </li>{" "}
              <li>
                The USCIS lookup can keep up to 12 of your receipt numbers, with
                a label for each, on this device. They stay in your browser’s
                storage, and we never receive them
              </li>{" "}
              <li>
                A case&apos;s page keeps two things on this device, under that case
                number: the day you sent its email alert form from this browser,
                and the days you looked the case up. The page uses them to show
                the day you asked in place of the form, and to tell you how many
                days you&apos;ve checked. They stay in your browser’s storage, and we
                never receive them. Clearing this site&apos;s data in your browser
                removes them
              </li>{" "}
              <li>
                The search boxes keep your last {RECENT_SEARCHES_KEPT} searches on this device, so a box
                can offer them again: the case numbers and names you searched for, never a USCIS receipt
                number. They stay in your browser’s storage, and we never receive them. Clear under any
                search box removes them, and so does signing out
              </li>{" "}
              <li>
                <strong>Which USCIS updates you’ve seen.</strong> On a case with updates from your USCIS account, your
                browser keeps the days and codes it showed you last time, so the next visit can mark the new ones. It
                never keeps a receipt number there, we never receive the list, and signing out clears it.
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Technical Information
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>IP address and browser type</li>{" "}
              <li>Device information and screen resolution</li>{" "}
              <li>Usage patterns and interaction data</li>{" "}
              <li>Performance metrics (page load times, Core Web Vitals)</li>{" "}
              <li>Error logs and stack traces (for debugging)</li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              API Keys
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                If you make an API key, we keep its name, a one-way hash of it
                (never the key itself), its scopes, when you made it, and when it
                stops if you gave it a lifetime. A key you revoke keeps that
                record, marked revoked, so a call with it can be told the key was
                revoked. The records go when you delete your account
              </li>{" "}
              <li>
                How many calls each key made each day and when it was last used,
                under a random account number that names nobody. We keep these
                counts for 400 days, to enforce your plan&rsquo;s limits and show
                your usage in Settings. For receipt lookups we also count how
                many the account made that day, never which numbers, and keep
                that count for 90 days. If you delete your account, the counts
                stay under that random number, which then points to no one
              </li>{" "}
              <li>
                If you register a webhook, its address, the events it receives
                and its signing secret, stored encrypted. We keep a log of
                deliveries for 30 days. If you use API webhooks, the receipt
                alerts and block follows you confirm can also be sent to your
                webhook addresses
              </li>{" "}
              <li>
                If you connect an AI app to your account, such as ChatGPT or
                Claude, we keep which app it is and when you connected it. We
                keep the codes that let it in only as one-way hashes. Its calls
                are counted the way a key&rsquo;s are. It can read our public
                records and look up a USCIS receipt within your limits. It
                can&rsquo;t see your saved cases or anything about your clients.
                The record goes when you remove the app in Settings, after 60
                days without use, or when you delete your account
              </li>
            </ul>{" "}

            <h3 id="firm-claims" className="font-heading text-lg font-bold mt-6 mb-3">
              Claiming a Law Firm&rsquo;s Page
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              When someone claims a law firm&rsquo;s page, we keep the email
              address they used, the role they gave (shown to no one but us)
              and what they sent for the profile. The profile is public on the
              firm&rsquo;s page as the firm&rsquo;s own words; the address and
              role are not. To check a claim we compare the address&rsquo;s
              domain with the domains DOL&rsquo;s public filings list beside
              the firm, of which we keep only the domains, never the addresses.
              We may remove a profile at any time. Ask us to delete a claim and
              its profile at the address below.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              If you&apos;ve claimed a law firm&apos;s page here, we show that firm&apos;s name to the clients you share
              a case with.
            </p>{" "}

            <h3 id="chrome-extension" className="font-heading text-lg font-bold mt-6 mb-3">
              Our Chrome Extension
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>{EXTENSION_TOKEN_PRIVACY_LINE}</li>{" "}
              <li>{EXTENSION_PRIORITY_PRIVACY_LINE}</li>{" "}
              {USCIS_READING_ENABLED ? (
                <li>
                  <KeepWhole>{USCIS_READING_PRIVACY_LINE}</KeepWhole>
                </li>
              ) : null}{" "}
              <li>
                <KeepWhole>{VISA_READING_PRIVACY_LINE}</KeepWhole>
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              What the extension sends, and what it keeps in your browser, is on{" "}
              <Link href="/extension#privacy" className="link">the extension&apos;s page</Link>.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="how-we-use-your-information" className={`m-0 ${SECTION_TITLE}`}>3. How We Use Your Information</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              We use the information we collect to:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>Provide and maintain the PERM tracking service</li>{" "}
              <li>Authenticate your account and ensure security</li>{" "}
              <li>
                Send the deadline reminders, case alerts and other email and
                browser notifications you ask for
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If your case is waiting on the National Visa Center, we compare the day it received your case, or " +
                    "the day you submitted your DS-260, with the dates the State Department posts each week, and tell you " +
                    "once, in the app and by email, when it reaches that day. You can turn the email off in Settings. It " +
                    "goes to you alone, never to anyone else your case’s reminders are copied to"}
                </KeepWhole>
              </li>{" "}
              <li>
                <KeepWhole>
                  {"If you manage cases, your weekly summary also says how many of them are waiting on the National Visa " +
                    "Center"}
                </KeepWhole>
              </li>{" "}
              <li>
                Send account holders occasional product updates, which you can
                turn off (see Product Update Emails in Section 2)
              </li>{" "}
              <li>
                Send a personal note, written and sent by a person, after DOL
                certifies or approves a case you asked us to watch
              </li>{" "}
              <li>Power the AI chat assistant with case context for relevant responses</li>{" "}
              <li>Sync deadlines and appointments to your Google Calendar (if enabled)</li>{" "}
              <li>Monitor application errors and improve reliability</li>{" "}
              <li>Improve user experience and application features</li>{" "}
              <li>Respond to customer support requests</li>{" "}
              <li>Comply with legal obligations</li>
            </ul>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="google-oauth-disclosure" className={`m-0 ${SECTION_TITLE}`}>4. Google OAuth Disclosure</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              PERM Tracker uses Google OAuth as one of our authentication methods.
              When you sign in with Google:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                We receive your <strong>email address</strong>, your{" "}
                <strong>name</strong> and the address of your{" "}
                <strong>Google profile photo</strong>. We show the photo in your
                Settings; your browser loads it from Google&apos;s servers
              </li>{" "}
              <li>
                This information is used to sign you in, to identify your
                account, and to send you the email described in Section 2
              </li>{" "}
              <li>
                We do <strong>not</strong> access your Google contacts, calendar
                (unless you separately enable Calendar Sync), or any other Google
                services
              </li>{" "}
              <li>
                We do <strong>not</strong> share your Google account data with any
                third parties
              </li>{" "}
              <li>
                We do <strong>not</strong> store your Google password
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              If you sign in with Google, Google can tell us when it has ended your Google sessions, found that your
              Google account was taken over, or been told to remove our access. We then sign you out of PERM Tracker, and
              you can sign in again. If our access was removed, we also delete the Google tokens for your calendar. We use
              these notices only to protect accounts, share them with nobody, and keep each notice&apos;s number for 30
              days so we never act on it twice.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              Our use of Google user data complies with the{" "}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="link"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="data-storage-security" className={`m-0 ${SECTION_TITLE}`}>5. Data Storage &amp; Security</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              Your data is stored securely using industry-standard practices:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Database:</strong> Convex backend platform hosted on
                Amazon Web Services (AWS) in US East (N. Virginia)
              </li>{" "}
              <li>
                <strong>Encryption at Rest:</strong> 256-bit AES encryption for
                all stored data
              </li>{" "}
              <li>
                <strong>Encryption in Transit:</strong> All data transmitted via
                TLS/HTTPS encryption
              </li>{" "}
              <li>
                <strong>Access Control:</strong> Server-side authorization ensures
                each user can only access their own data through authenticated
                backend functions. Internal access to the database is restricted
                to authorized PERM Tracker personnel who may access your data
                only to provide technical support you have requested, diagnose
                and fix bugs, maintain service security and reliability, or
                fulfill legal obligations
              </li>{" "}
              <li>
                <strong>Authentication:</strong> Managed by Convex Auth with
                secure session handling
              </li>{" "}
              <li>
                <strong>Compliance:</strong> Our backend provider (Convex) is SOC
                2 Type II compliant and GDPR compliant
              </li>{" "}
              <li>
                <strong>Calendar Tokens:</strong> Google Calendar OAuth tokens are
                encrypted at rest using AES-256-GCM before storage
              </li>{" "}
              <li>
                <strong>Employer FEIN:</strong> Federal Employer Identification
                Numbers are encrypted at rest using AES-256-GCM and decrypted
                only when displayed to the authenticated case owner
              </li>{" "}
              <li>
                <strong>Backups:</strong><KeepWhole>{" each night we copy our databases to Cloudflare R2 storage. The copies that hold your account, your cases, our alert lists and the website's own database are sealed before they're stored, so that only a key kept off our servers and out of R2 can open them. The copy of the app's database (accounts, cases and alert lists) is made on a GitHub Actions runner, which holds it unsealed for the few minutes that takes, seals it and deletes the unsealed file. The one copy that isn't sealed holds only DOL's published H-1B LCA records. We keep the newest 4 nightly copies and the first copy of the newest month, so something you delete leaves our backups within about a month"}</KeepWhole>
              </li>{" "}
              <li>
                <strong>Signing out:</strong> when you&apos;re signed in, the app
                signs you out after 30 minutes without activity, and warns you
                two minutes before. If you tick &quot;Keep me signed in on this
                device&quot; when you sign in, it doesn&apos;t: you stay signed in on
                that device until you sign out, for up to 30 days. Leave it
                unticked on a computer other people use
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              While we implement robust security measures, no method of
              transmission over the Internet is 100% secure. We can’t guarantee
              absolute security of your data.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              <strong>If there&apos;s a breach.</strong>{" "}
              If a breach of our systems exposes your personal information,
              we&apos;ll email you as soon as we&apos;ve confirmed it. The email
              says what was exposed, what we&apos;ve done about it and what you
              can do, such as changing your password.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="ai-chat-assistant" className={`m-0 ${SECTION_TITLE}`}>6. AI Chat Assistant</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              PERM Tracker includes an AI-powered chat assistant to help you
              understand your cases, deadlines, and PERM processes. When you use
              the AI chat feature:
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              What Data Is Shared
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>Your chat messages and questions</li>{" "}
              <li>
                If you ask the assistant to invite someone to a case or to its deadline reminders, the email address
                you type, which goes to the AI providers below like the rest of your message
              </li>{" "}
              <li>
                Case data referenced in conversations (employer names, position
                titles, beneficiary identifiers, wage information, case numbers,
                status, dates, notes, and the day, code and meaning of the last
                update you saved from a case&apos;s USCIS account)
              </li>{" "}
              <li>
                The cases of a team you work on as a colleague, the ones your case list shows you, when you ask about
                cases
              </li>{" "}
              <li>
                Cases a firm or another account shares with you, as their shared case page shows them: who shares each,
                its stage and DOL&apos;s status, the firm&apos;s dates and its case and receipt numbers
              </li>{" "}
              <li>
                What you follow by email (case, receipt and block numbers, filing months, employers and the rest), with
                the newest status we hold, when you ask about it
              </li>{" "}
              <li>
                Your settings and the job descriptions you&apos;ve saved, when you ask the assistant about them or to
                change them
              </li>{" "}
              <li>
                System-generated context (the date and time, whether you’re waiting on a case or managing cases, and the
                page you’re on).
              </li>{" "}
              <li>Conversation history for context continuity</li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              AI Service Providers
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Your AI chat data is processed by the following third-party
              providers through their APIs, each tried in turn when another is
              unavailable. Your case data reaches them only when you use the
              chat. The assistant uses these providers&apos; free tiers, under
              their own terms:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Google Gemini</strong> (Google LLC): the primary
                provider. Under Google&apos;s terms for unpaid use, Google may
                use what is sent, and the responses, to provide, improve and
                develop its products, and human reviewers may read it after
                Google separates it from our account. The chat asks you to agree
                to this before your first message, and sends nothing to a provider
                until you do.
              </li>{" "}
              <li>
                <strong>Groq</strong>: doesn&apos;t keep requests by default.
                It may log them for up to 30 days to fix errors or investigate
                abuse.
              </li>{" "}
              <li>
                <strong>OpenRouter</strong>: routes a request to a
                model&apos;s own provider, whose policy decides whether the
                request is kept or used for training.
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Web Search
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              When the AI assistant performs web searches on your behalf, search
              queries are sent to:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Tavily</strong>: Primary web search provider
              </li>{" "}
              <li>
                <strong>Brave Search</strong>: Fallback web search provider
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              When the assistant searches the web, it writes the search itself from
              the conversation, so a search can include words from your question,
              such as an employer’s name. The search providers receive that
              search text only, never your account or your case records.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Your Controls
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>You can choose not to use the AI chat feature</li>{" "}
              <li>
                You can configure AI action modes (off, confirm, auto) in
                Settings
              </li>{" "}
              <li>
                You can delete your conversation history at any time
              </li>
            </ul>{" "}

            <div className="bg-tint p-4 mt-4 border-2 border-black shadow-hard-sm">
              <p className="text-soft leading-relaxed font-medium">
                <strong>IMPORTANT:</strong> Don’t share Social Security numbers,
                passport numbers, financial account information, or other highly
                sensitive personal data in AI chat messages. The AI assistant is
                designed to help with case management, not to process sensitive
                identity documents. Because it runs on the providers&apos; free
                tiers, don&apos;t put anything in a chat message you wouldn&apos;t
                want a provider to read.
              </p>
            </div>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="product-analytics" className={`m-0 ${SECTION_TITLE}`}>7. Product Analytics</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              We use PostHog (PostHog, Inc.) for product analytics to understand
              how the application is used and to improve features.
            </p>{" "}
            <p id="google-analytics" className="text-soft leading-relaxed mt-4">
              We also use Google Analytics (Google LLC) to count visits and see
              how people reach the site: the page, the site you came from, your
              browser and device, and your approximate country and city, which
              Google estimates from your IP address without keeping it. It sets
              cookies to tell visits apart.{" "}
              {VISIT_LINKS_ON
                ? "Where the law asks first (User Identification, below), it sets none until you say OK to the one " +
                  "question we ask, which covers it and PostHog."
                : "In the European Union, the United Kingdom and Switzerland it asks first and sets none until you agree."}{" "}
              The analytics switch at the foot of every page turns it
              off. Google acts as our processor. We also tell Google Analytics
              when a visit ends in a new account or an alert, never whose or for
              which case.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              What We Collect
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>Page views and navigation patterns</li>{" "}
              <li>Feature usage events (e.g., creating a case, using AI chat)</li>{" "}
              <li>Browser exceptions and JavaScript errors</li>{" "}
              <li>Browser type, device information, and screen resolution</li>{" "}
              <li>
                The country you’re visiting from, as our network provider
                (Cloudflare) reports it: the country only, never your city or
                your IP address. When you’re signed in, PostHog may also
                estimate your city from your IP address.
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              User Identification
            </h3>{" "}
            {VISIT_LINKS_ON ? (
              <>
                <p className="text-soft leading-relaxed">
                  We use cookies to see how people find and use the site, so we can make it better. Where the law asks
                  first (the European Union and the rest of the European Economic Area, the United Kingdom, Switzerland,
                  and wherever we can’t tell your country), nothing is stored until you say OK, and No thanks keeps it
                  that way. Everywhere else, PostHog keeps a cookie and local storage from your first visit. A browser
                  sending Global Privacy Control, or switched off with the switch at the foot of every page, gets neither.
                </p>{" "}
                <p className="text-soft leading-relaxed mt-4">
                  Without them, PostHog runs in cookie-free mode: it sets no cookies and stores nothing in your browser.
                  PostHog’s servers count visits with a one-way hash of your IP address, browser type and our site name,
                  mixed with a random value that changes every day and is deleted once that day is processed, so a visit
                  today can’t be linked to a visit tomorrow.
                </p>{" "}
                <p className="text-soft leading-relaxed mt-4">
                  When you sign in, analytics events are linked to your account, including the ones from earlier visits
                  that your cookie had kept, such as the first page you opened and the site you came from. PostHog uses a
                  cookie and local storage to keep that link. Your identity is reset when you sign out.
                </p>{" "}
                <h3 id="how-you-found-us" className="font-heading text-lg font-bold mt-6 mb-3">
                  How you found us
                </h3>{" "}
                <p className="text-soft leading-relaxed">
                  When you create an account, we save with it how you first reached the site: the name of the site you came
                  from (never the address of its page or what you searched for), the first page you opened, a campaign
                  label if the link carried one, the first day you visited and how many days you visited in that browser.
                  We save it only from a browser that may keep cookies, as above, and never a case or receipt number. After
                  you save your first case we may ask how you heard about us; you can skip the question, and we keep your
                  answer with your account. We use both to learn what brings people to the site. They’re in your data export
                  and are deleted with your account, and switching usage analytics off in Settings removes everything but
                  your answer.
                </p>{" "}
              </>
            ) : (
              <>
                <p className="text-soft leading-relaxed">
                  When you aren’t signed in, PostHog runs in cookie-free mode: it
                  sets no cookies and stores nothing in your browser. PostHog’s
                  servers count visits with a one-way hash of your IP address,
                  browser type and our site name, mixed with a random value that
                  changes every day and is deleted once that day is processed, so a
                  visit today can’t be linked to a visit tomorrow.
                </p>{" "}
                <p className="text-soft leading-relaxed mt-4">
                  When you’re signed in, analytics events are linked to your
                  account to help us understand usage patterns, and PostHog uses a
                  cookie and local storage to keep that link. Your identity is
                  reset when you sign out, and analytics goes back to cookie-free
                  mode.
                </p>{" "}{" "}
              </>
            )}{" "}
            <p className="text-soft leading-relaxed mt-4">
              You can switch usage analytics off at any time with the switch at
              the foot of every page: while it’s off, this browser sends PostHog
              nothing at all, signed in or not. Signed in, you can also switch it
              off in Settings, under Support, and that setting follows your
              account to every device you sign in on.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Data Routing
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Analytics data is sent through a reverse proxy on our domain
              (permtracker.app/ingest) to PostHog&apos;s US servers
              (us.posthog.com). This means analytics requests appear as
              first-party traffic in your browser&apos;s network tab rather than
              as requests to a third-party domain.
            </p>{" "}

            <p className="text-soft leading-relaxed mt-4">
              PostHog acts as our data processor. For details, see{" "}
              <a
                href="https://posthog.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="link"
              >
                PostHog&apos;s Privacy Policy
              </a>
              .
            </p>{" "}

            <h3 id="searches-that-find-nothing" className="font-heading text-lg font-bold mt-6 mb-3">
              What people search for
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              When a search on the site finds nothing, we record the words typed (up to 60 characters) so we can add
              what people look for. When a search finds something, we never record its words, and we drop any search
              that looks like a case number, a receipt number, an email address or a long number. The words are kept
              with our other usage counts and never tied to an account.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              The site keeps a list of questions it answers, such as &quot;How much is premium processing, and which
              forms have it?&quot; When you search and open one of those answers, we count which question on our list it
              was. We never record your words, or a date, form or place you typed with them.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Session Replay
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              PostHog can also record session replays: playbacks of page
              interactions (clicks, scrolls, navigation and on-screen content). Session replay is off.{" "}
              <strong>From December 14 to December 27, 2026, it was on in the signed-in app only</strong>,{" "}
              to see where people got stuck in it, with clicks that did nothing counted too. Nothing was recorded on
              public pages or the sign-up page, or for anyone who switched usage analytics off or whose browser sent
              Global Privacy Control. The rules below applied.
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Form inputs were masked</strong>: values you typed into
                fields, and all passwords, were redacted and not captured.
              </li>{" "}
              <li>
                <strong>On-screen text was masked too</strong>: the recorder was
                set to hide all text on the page, which can include case
                information. We would never use replays for advertising and
                never sell them.
              </li>{" "}
              <li>
                Replays were routed first-party through{" "}
                <code>permtracker.app/ingest</code> rather than to a third-party
                domain.
              </li>{" "}
              <li>
                <strong>Global Privacy Control (GPC):</strong> if your browser
                sends a GPC signal, we automatically disable PostHog analytics
                and session replay for your session.
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              Enabling Global Privacy Control in your browser opts you out of
              PostHog analytics (and replay, whenever it is on) and of Google
              Analytics. The only analytics left is Ahrefs Web Analytics
              (Section 13), which sets no cookies and collects no personal data,
              so there is nothing for GPC to switch off there.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Surveys
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              PostHog Surveys is switched off. If we ever use it to ask for
              in-app feedback, responses you choose to give are processed by
              PostHog as our data processor, and taking part is always
              optional.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-3">
              After a case lookup we may ask one optional question, such as which step you&apos;re at. Your answer is
              counted with everyone else&apos;s through PostHog, our analytics provider, and isn&apos;t joined to the case
              number you looked up or to your email.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="error-monitoring-session-replay" className={`m-0 ${SECTION_TITLE}`}>8. Error Monitoring &amp; Session Replay</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              We use Sentry (Functional Software, Inc.) to monitor application
              errors and improve reliability.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Error Tracking
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>JavaScript error messages and stack traces</li>{" "}
              <li>Browser and device information (browser type, OS, screen size)</li>{" "}
              <li>User actions leading to errors (page navigation, clicks)</li>{" "}
              <li>Application performance metrics</li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Session Replay
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Sentry does not record session replays for this site. That
              feature was removed on August 29, 2026; Sentry receives error reports, performance timings and
              diagnostic log lines (the warnings and errors the site prints),
              and nothing else.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Privacy Protections
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                When you&apos;re signed in, Sentry is told only your account
                number, never your name or email address, so an error can be
                traced to the account it happened in
              </li>{" "}
              <li>
                Email addresses in the message and details of an error report
                from your browser or from our backend are replaced by a short
                code before the report is sent
              </li>{" "}
              <li>
                The script in your browser removes request contents before it
                sends an error. Cookies aren&apos;t sent
              </li>{" "}
              <li>
                Error reports from the website&apos;s own server carry the page
                address and the error, never what was sent in the request that
                failed. We use them only to fix the error
              </li>{" "}
              <li>
                The key in a recruitment record&apos;s share link is replaced in every error report, timing and log
                line, from your browser or our server, before it&apos;s sent
              </li>{" "}
              <li>
                Sentry runs only on the live site; copies we run for development
                send nothing
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              Sentry acts as our data processor under a Data Processing Agreement.
              For details, see{" "}
              <a
                href="https://sentry.io/privacy/"
                target="_blank"
                rel="noopener noreferrer"
                className="link"
              >
                Sentry&apos;s Privacy Policy
              </a>
              .
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="bot-fraud-prevention" className={`m-0 ${SECTION_TITLE}`}>9. Bot &amp; Fraud Prevention</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              To protect our sign-up, password-reset, contact, review and consulate
              report forms, and the lists and searches that read our data, from
              automated abuse, we use Cloudflare Turnstile, operated by Cloudflare, Inc. On
              pages that read our data it runs in the background when the page
              opens, and most visitors never see it.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Signals Collected by Turnstile
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Per Cloudflare&apos;s Turnstile Privacy Addendum, the following
              signals are processed when a Turnstile challenge is rendered:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>Client IP address</li>{" "}
              <li>TLS fingerprint</li>{" "}
              <li>HTTP User-Agent header</li>{" "}
              <li>Your interactions with the page (mouse movement, click timing)</li>{" "}
              <li>The PERM Tracker sitekey and origin URL</li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              Turnstile does <strong>not</strong> use third-party tracking
              cookies and does <strong>not</strong> read the contents of form
              fields you type (email, password, or name).
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Cloudflare&apos;s Role
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Cloudflare acts as our data processor when providing Turnstile
              to us, and as an independent data controller when using
              aggregated signals to improve its own bot-detection capabilities.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              When Turnstile Appears
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                <strong>Sign-up:</strong> required. It runs out of sight for most
                visitors and asks for a click only when Cloudflare&apos;s risk
                analysis wants one
              </li>{" "}
              <li>
                <strong>Password reset:</strong> the widget is always visible
              </li>{" "}
              <li>
                <strong>Contact form:</strong> it runs out of sight for most
                visitors. A message whose check fails is refused. If the check
                couldn&apos;t run, the message isn&apos;t lost: it goes through
                the spam check below with that taken into account
              </li>{" "}
              <li>
                <strong>Review form and consulate report form:</strong> the check starts when you begin filling one in,
                and shows itself only when Cloudflare wants a click. If it can&apos;t run, what you send is still kept
                and marked for us as unchecked
              </li>{" "}
              <li>
                <strong>Sign-in:</strong> there&apos;s no Turnstile check.
                Sign-in is protected by your password and by limits on how many
                attempts one IP address and one email address can make
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Spam Check on Email and the Contact Form
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Email sent to an @permtracker.app address and messages sent
              through our contact form are checked for spam before they reach
              our inbox. The check uses our own rules (links, sales pitches,
              bulk-mail headers) and a second opinion from an AI model run by
              Cloudflare Workers AI, which reads the sender&apos;s domain, the
              subject and the start of the message. Per Cloudflare&apos;s Workers
              AI data-usage terms, Cloudflare doesn&apos;t keep that text after
              the check and doesn&apos;t use it to train AI models. A message the
              check holds is never deleted unread or bounced: it&apos;s stored,
              listed for us to read, and deleted 30 days after it was held.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Legal Basis
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              We process this data on the basis of our legitimate interest
              in preventing fraud, spam, and abuse of our service (GDPR
              Art. 6(1)(f); CCPA service-provider disclosure).
            </p>{" "}

            <p className="text-soft leading-relaxed mt-4">
              For more detail, see{" "}
              <a
                href="https://www.cloudflare.com/turnstile-privacy-policy/"
                target="_blank"
                rel="noopener noreferrer"
                className="link"
              >
                Cloudflare&apos;s Turnstile Privacy Addendum
              </a>{" "}
              and{" "}
              <a
                href="https://www.cloudflare.com/privacypolicy/"
                target="_blank"
                rel="noopener noreferrer"
                className="link"
              >
                Cloudflare&apos;s Privacy Policy
              </a>
              .
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-8 mb-3">
              Rate Limiting
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              We enforce multiple layers of rate limiting to prevent abuse:
              per-IP limits at the network edge (covering all traffic to
              sign-up, sign-in, password-reset, OTP verification, and AI
              chat endpoints), per-email limits on authentication actions,
              and per-user limits on hot backend mutations (case create,
              conversation create, notification marks, knowledge search,
              etc.). When a limit is reached, requests return an HTTP 429
              response for the duration of the rate-limit window. For each limited action we keep a short record of the attempt (what
              was tried, when, and what it was counted against: an IP address, an
              email address or an account number) and an internal blocklist of IP addresses that hit
              our limits three times within 15 minutes. A blocked address is
              unblocked automatically after one hour. Counter records are
              deleted within a day.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Automated Account Protection
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              If one account has 10 failed sign-in attempts within 30
              minutes while our limits are also catching an IP address
              flooding sign-in, which is the signature of credential
              stuffing, we&apos;re told about it by email. The account
              isn&apos;t locked: the limits above slow the attempts.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="push-notifications" className={`m-0 ${SECTION_TITLE}`}>10. Push Notifications</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              When you turn on browser notifications, your browser makes a
              subscription: an address at its push service and two encryption
              keys. If you&apos;re signed in, we store it on your user profile to
              deliver deadline reminders and case alerts.
            </p>{" "}

            <h3 id="push-without-account" className="font-heading text-lg font-bold mt-6 mb-3">
              Without an Account
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              You can also turn on a browser notification without an account or
              an email address. It can tell you when DOL changes one case&apos;s
              status or USCIS changes one receipt&apos;s status. It can also bring
              news about one USCIS receipt block, or each new visa bulletin for
              one category and country. It can also tell you when DOL&apos;s queue
              reaches the month you filed, when DOL moves cases for one employer,
              or when a PERM case appears that may follow a wage request you
              watch. We keep the subscription and a one-way
              hash of it. We also keep what you asked to follow (a case number,
              receipt number, receipt block and form, bulletin line, filing month
              or employer, and for a wage request the PERM cases we&apos;ve told
              you about) and the
              last status or news we told you about. Your IP address is
              used only to limit how many subscriptions one address can make, and
              that record is deleted within a day. A notification stops when you
              press stop on the page, when your browser or its push service ends
              the subscription, or when deliveries to it keep failing. A case
              notification also stops when DOL decides the case, except a wage
              request&apos;s, which keeps looking for the PERM case that may follow
              it until the wage determination expires. <KeepWhole>{"An H-2B or CW-1 wage request’s keeps looking for the application that may follow it for up to a year, and a job order’s for 90 days."}</KeepWhole>{" "}
              A receipt
              notification stops a year after USCIS decides the case with
              nothing new. A stopped
              subscription is kept in our records, marked stopped and never used
              again, and deleted 90 days after it stopped.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              <KeepWhole>
                {"If you turn on a browser notification for a filing month, a USCIS processing time or policy changes, " +
                  "we keep what you follow and the address your browser gives us for notifications, and nothing else. " +
                  "Stop it on the same page or in your browser's settings. A stopped one is deleted after 90 days."}
              </KeepWhole>
            </p>{" "}

            <h3 id="telegram-messages" className="font-heading text-lg font-bold mt-6 mb-3">
              Telegram Messages
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Our Telegram bot can send you an alert as a message, without an account or an email address. It can
              follow one DOL case, one USCIS receipt, one receipt block, one visa bulletin line, the month DOL&apos;s
              queue reaches, a USCIS form and the month you filed it, or one employer&apos;s PERM cases. For a wage request it follows, it also tells you about
              a PERM case that may follow it. The link on our page
              carries a one-time code that works once, within an hour, and never what you follow. You can also send the bot a DOL case number, a USCIS receipt number, a receipt block or a visa bulletin line, and it follows that for the chat; /list shows what the chat follows. A message it can&apos;t read as one of those is answered and not kept. Send /daily and the bot sends the day&apos;s figures each evening, the parts you choose, until you send /daily off or /stop. Once you start the
              chat, we keep its Telegram chat ID and what you asked to follow. We also keep the last status or news we
              told you about. Telegram also sends us your name and username, which we don&apos;t keep. Your IP address
              is used only to limit how many links one address can make, and that record is deleted within a day. Send
              /stop in the chat to stop every alert there, or /stop and a number to stop just that one. Alerts also stop if you block the bot or if messages to the
              chat keep failing. A case&apos;s alerts stop when DOL decides the case, except a wage request&apos;s, which
              keeps looking for the PERM case that may follow it until the wage determination expires. <KeepWhole>{"An H-2B or CW-1 wage request’s keeps looking for the application that may follow it for up to a year, and a job order’s for 90 days."}</KeepWhole>{" "}
              A
              receipt&apos;s alerts stop a year after USCIS&apos;s final decision. A stopped alert is kept in our
              records, marked stopped and never used again,
              and deleted 90 days after it stopped. A 1 to 5 rating you tap under a decision in Telegram is kept with
              the kind of alert, the day and the time you tapped, never with your chat ID, name or case. If you link the
              chat to your PERM Tracker account (Connect Telegram in Settings, then the one-time code in the chat), we
              keep which account the chat belongs to and when you linked it. The code is kept only as a keyed hash,
              works once and stops working after 15 minutes. In a linked chat, /mine shows your account&apos;s green
              card roads, the step each is on, and the case and receipt numbers and visa bulletin line on them, with the
              priority date you&apos;re waiting on. <KeepWhole>{"For a certified PERM, /mine also shows the last day to file the I-140, as DOL printed it or counted from the day the PERM was certified, or that the I-140 was filed and on what day."}</KeepWhole>{" "}
              It also
              shows your <KeepWhole>H-1B</KeepWhole>&apos;s numbers and the alerts we email you, but never your email address. /mine follow
              follows those numbers and lines in the chat. Send /unlink or /stop in the chat, choose Disconnect in
              Settings, or delete your account, and the link is deleted. Telegram
              delivers the messages and can read them, under its own privacy policy.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              What We Collect
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                <strong>Endpoint URL</strong>: Browser-generated URL for
                receiving notifications
              </li>{" "}
              <li>
                <strong>Encryption keys</strong> (p256dh, auth): Browser-generated keys for secure message delivery
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              This data identifies a browser and doesn&apos;t name anyone.
              Because it can be tied to the case you asked about, we treat it as
              personal data.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Delivery Services
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              Notifications are delivered through your browser&apos;s push
              service: Google&apos;s (Chrome, Edge on Android and other Chromium
              browsers), Mozilla&apos;s (Firefox), Microsoft&apos;s Windows push
              service (Edge on Windows) or Apple&apos;s (Safari). We only send to
              those services. They may collect technical device data.
              Notification content is encrypted end to end where the browser
              supports it.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              Your Controls
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>Push notifications require explicit opt-in via browser permission</li>{" "}
              <li>Disable anytime in browser settings or in-app notification preferences</li>{" "}
              <li>Configure quiet hours and notification types in Settings</li>{" "}
              <li>
                If you&apos;re signed in, your subscription is removed from your
                profile when you turn notifications off in the app, when your
                browser&apos;s push service tells us it has ended (for example
                after you block notifications in the browser), or when you
                delete your account
              </li>
            </ul>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="google-calendar-integration" className={`m-0 ${SECTION_TITLE}`}>11. Google Calendar Integration</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              <KeepWhole>
                {"You may optionally connect your Google Calendar to sync your cases' deadlines (a green card " +
                  "case's, or an H-1B or H-2 case's), and the green card appointments you enter, " +
                  "an asylum case’s fingerprint appointment and interview, and an I-130 interview, as calendar " +
                  "events. If you gave a case a name, that name is in the titles of the events we add to your calendar, " +
                  "except on an asylum, TPS or DACA case, or when the name itself mentions one of those or a removal case."}
              </KeepWhole>
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>OAuth Scope:</strong> We request access only to create,
                update, and delete calendar events
                (calendar.events scope)
              </li>{" "}
              <li>
                <strong>Data Synced:</strong>
                <KeepWhole>
                  {" Deadline dates and the dates of appointments you enter (the I-485 fingerprints and interview, " +
                    "the consular interview, an immigration court hearing), event titles with case information (employer, " +
                    "deadline or appointment " +
                    "type), and descriptions"}
                </KeepWhole>
              </li>{" "}
              <li>
                <strong>Token Storage:</strong> Your Google Calendar OAuth tokens
                are encrypted at rest using AES-256-GCM before storage in our
                database
              </li>{" "}
              <li>
                <strong>Disconnect Anytime:</strong> You can disconnect Google
                Calendar from Settings, which revokes access and removes stored
                tokens
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              We don’t access your existing calendar events, contacts, or other
              Google services through this integration.
            </p>{" "}
            <p id="calendar-addresses" className="text-soft leading-relaxed mt-4">
              You can also turn on a private calendar address for a case. A calendar app that subscribes to it reads the
              case&apos;s deadline and appointment dates, with event titles naming the employer and the step. The address
              is long and random, works until you turn it off or make a new one in Settings, and isn&apos;t listed or
              indexed anywhere.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="cookies-local-storage" className={`m-0 ${SECTION_TITLE}`}>12. Cookies &amp; Local Storage</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              We use the following storage technologies:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Session Cookies:</strong> Essential for authentication and
                maintaining your login session. They end when you close your
                browser, or last up to 30 days if you ticked &quot;Keep me signed
                in on this device&quot;. That choice is kept in your browser, in a
                cookie and in local storage, and signing out removes it
              </li>{" "}
              <li>
                <strong>LocalStorage:</strong> Stores preferences such as dark
                mode settings, UI preferences, temporary authentication state
                during OAuth redirects, for one day the sealed review link from
                our email (see Reviews above), your saved USCIS receipt numbers,
                the day you asked for a case&apos;s email alert and the days you
                looked that case up, the case number, receipt number or calculator dates you chose to save to an account,
                for up to 14 days, until you add them, discard them or sign out, your recent searches, the keys that let you change a timeline,
                a consulate report or a review you saved (see Section 2), and a mark that you&apos;re signed in on this
                device, so the case, receipt and visa bulletin boxes on our public pages can offer your own
                numbers, and a lookup&apos;s result can say the number is already on your case; the numbers come from
                your account each time a box or a result opens and are never kept in your browser, and signing out
                removes the mark. How many days you&apos;ve used the app, counted up to three, and when we last asked
                you for a rating. These stay in your browser.
              </li>{" "}
              <li>
                <strong>Error Monitoring:</strong> Sentry’s script runs only on
                the sign-in pages and inside the app, where it reports errors.
                It doesn’t record sessions; that feature was removed on August
                29, 2026
              </li>{" "}
              <li>
                <strong>Analytics:</strong>{" "}
                {VISIT_LINKS_ON
                  ? "PostHog keeps a cookie and local storage to tell your visits apart and, once you sign in, to link " +
                    "them to your account; not where the law asks first until you say OK, and never for a browser " +
                    "sending Global Privacy Control or switched off (cookie-free mode, Section 7). How you first reached " +
                    "the site is kept in local storage until it’s saved with your account or you sign out. "
                  : "if you aren’t signed in, PostHog stores nothing in your browser (cookie-free mode, Section 7). " +
                    "If you’re signed in, it uses a cookie and local storage to link your events to your account. "}
                Analytics data is routed through our domain (permtracker.app/ingest) rather than directly to PostHog
              </li>{" "}
              <li>
                <strong>Google Analytics:</strong> cookies named _ga and _ga_
                followed by our measurement ID, to tell visits apart (Section 7).
                In the European Union, the United Kingdom and Switzerland none is
                set until you agree, and your answer is kept in your browser
              </li>{" "}
              <li>
                <strong>Security Cookie:</strong> when your browser passes
                Cloudflare&apos;s check, Cloudflare sets a cookie named
                cf_clearance on permtracker.app, so our case lookups, lists and
                searches answer without checking again for 30 minutes. It holds
                no personal information and isn&apos;t used to track you.
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              These storage technologies are used for application functionality
              and service improvement. They don’t track you across other
              websites.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="thirdparty-services" className={`m-0 ${SECTION_TITLE}`}>13. Third-Party Services</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              We use the following third-party services to operate PERM Tracker:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Convex:</strong> Backend platform, database, and
                authentication (SOC 2 Type II, hosted on AWS)
              </li>{" "}
              <li>
                <strong>Oracle Cloud Infrastructure:</strong> Hosting for the website and
                its public-data database, on servers in the United States
              </li>{" "}
              <li>
              <strong>Cloudflare:</strong> The network in front of the
              website. Every request passes through it, so it receives your
              browser&apos;s standard request data (IP address, user agent)
              to deliver the page and screen out abusive traffic. It also
              provides DNS and encryption, Turnstile on our sign-up, password-reset,
              contact, review and consulate report forms and on the lists and
              searches that read our data, email routing for @permtracker.app addresses,
              Workers AI for the spam check on that email and contact form
              messages (see Section 9), and R2 storage for our nightly backups
              (see Section 5)
            </li>{" "}
            <li>
              <strong>GitHub:</strong> runs our automated jobs (GitHub Actions).
              The nightly backup of the app&apos;s database is made on one of
              its runners, which holds the copy unsealed for the few minutes that
              takes (see Section 5)
            </li>{" "}
              <li>
                <strong>Resend:</strong> Transactional email delivery
                (notifications, OTP verification, password resets) and product
                update emails. For product updates we give Resend the email
                address and first name of each account holder, and of each person
                without an account who asked for them; Resend keeps whether
                you&apos;ve turned them off (see Product Update Emails in Section
                2)
              </li>{" "}
              <li>
                <strong>Google:</strong> sign-in with Google, the Calendar API,
                and Gmail, which receives a copy of every message sent to an
              @permtracker.app address and every contact-form message, so we can
              read and answer them, and our own notices about a new review, a
              law firm&apos;s claim or a locked account, which carry that
              person&apos;s details
              </li>{" "}
              <li>
                <strong>Zoho Mail:</strong> the mailbox our press address runs on.
                When we write to you by hand from it, such as a note after DOL
                certifies a case you watched or a reply to a message you sent,
                the message and your address are kept in that mailbox
              </li>{" "}
              <li>
                <strong>Telegram:</strong> delivers the alerts you ask for in Telegram. It receives the chat ID and
                each message&apos;s text
              </li>{" "}
              <li>
                <strong>Senja:</strong> the review form we used before October 23,
                2026. Some emails we sent before then link to it. Reviews left
                there are copied once a day into our own reviews, where they wait
                for approval like any other. Senja keeps its own copy under its
                own policy
              </li>{" "}
              <li>
                <strong>PostHog:</strong> Product analytics and event tracking
                (see Section 7)
              </li>{" "}
              <li>
                <strong>Sentry:</strong> Error tracking and performance
                monitoring (see Section 8)
              </li>{" "}
              <li>
                <strong>Ahrefs Web Analytics:</strong> Cookieless, aggregate
                page-view analytics loaded on every page except a recruitment
                record shared by link. It sets no cookies,
                stores no identifiers on your device and collects no personal
                data; we see page counts and referrers, not people.
              </li>{" "}
              <li>
                <strong>AI Providers:</strong> Google Gemini, Groq and
                OpenRouter for AI chat assistance (see Section 6)
              </li>{" "}
              <li>
                <strong>Search Providers:</strong> Tavily and Brave Search for AI
                web search capabilities (see Section 6)
              </li>{" "}
            <li>
                <strong>Browser Push Services:</strong> Google FCM, Mozilla Push
                Service, Microsoft Windows Push Notification Services and Apple
                APNs, for browser notifications (see Section 10)
              </li>{" "}
              <li>
                <strong>USCIS (U.S. Citizenship and Immigration Services):</strong>{" "}
                the Case Status API behind the USCIS receipt lookup, once USCIS
                has granted access. What is sent and what is stored is in
                Section 18.
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              Each of these services has their own privacy policies. Two follow their own terms with what they
              receive: the AI providers that may use chat text to improve their services (Section 6), and Senja, which
              keeps its own copy of the reviews sent through its form before October 23, 2026. We recommend
              reviewing their policies for additional information. Convex
              maintains a public list of sub-processors at{" "}
              <a
                href="https://www.convex.dev/legal/subprocessors"
                target="_blank"
                rel="noopener noreferrer"
                className="link"
              >
                convex.dev/legal/subprocessors
              </a>
              .
            </p>{" "}

            <div className="bg-tint p-4 mt-4 border-2 border-black shadow-hard-sm">
              <p className="text-soft leading-relaxed font-medium">
                <strong>
                  We don’t sell or share your personal information.
                </strong>{" "}
                No data is sold, for money or anything else.{" "}
                We have never sold your data, and we don’t share it for
                cross-context behavioral advertising, as those terms are defined
                under the California Consumer Privacy Act (CCPA). We disclose
                personal information only to the service providers listed above,
                to run the site. Each handles it only to do its part for us,
                under contracts that require it to protect your information
                consistently with this policy. No one else may use or disclose
                your information, de-identified or anonymized copies included,
                without your active consent. The uses beyond running the site are
                ones you agree to: the chat&apos;s AI providers may use what you
                send the chat as Section 6 describes for each, and the chat asks
                you to agree to that before your first message; Senja keeps its
                own copy of a review you chose to leave on its form. Cloudflare
                also uses aggregated signals from its bot check to improve that
                check (Section 9). We run no third-party advertising trackers.
              </p>
            </div>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="data-retention-deletion" className={`m-0 ${SECTION_TITLE}`}>14. Data Retention &amp; Deletion</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                We keep your account and its data until you delete it, even if
                you stop signing in: an account isn&apos;t deleted for being unused
              </li>{" "}
              <li>
                You may request deletion of your account and all associated data
                at any time from Settings
              </li>{" "}
              <li>
                When you ask to delete your account, it enters a 30-day grace
                period during which you can cancel, or you can choose to delete
                it at once. Then your account, your cases and the rest of your
                account&apos;s data are permanently deleted, and the email alerts
                sent to its address stop. Copies in our backups leave them within
                about a month (see Section 5)
              </li>{" "}
              <li>
                <strong>Changing your email:</strong> when you change your
                account&apos;s email in Settings, we keep the old address for 7
                days so the change can be undone from a link we send there. Then
                we delete it from our record of the change, and keep only the day
                you changed it while a Google sign-in from before the change
                still opens your account.
              </li>{" "}
              <li>
                <strong>What deleting an account doesn&apos;t remove:</strong>{" "}
                reviews you wrote, emails you sent to our support address,
                messages you sent through the contact form, star ratings you
                tapped in an alert email, a law firm&apos;s page you claimed with
                what you wrote on it, and our note that an address opted out of
                an email. These aren&apos;t part of your account:
                they&apos;re records of what was published on the site or said to
                us, so we keep them, with the email address they came from if
                they had one, after the account is gone. A note we sent you by hand stays in the
                mailbox it was sent from. Our own error records, which carry
                your account&apos;s number, are deleted after 180 days. To have any of them removed, write to{" "}
                <a href="mailto:support@permtracker.app" className="link">
                  support@permtracker.app
                </a>{" "}
                with the address you used
              </li>{" "}
              <li>
                <strong>Usage analytics:</strong> when your account is deleted, we also ask PostHog to delete the
                events and recordings kept under your account&apos;s number. PostHog removes them in the background, so
                it can take a while after the account is gone.
              </li>{" "}
              <li>
                <strong>Deleted cases:</strong> when you delete a case, or replace it by importing a file, we keep a
                copy of it for {DELETED_CASE_DAYS} days so you can restore it from Settings. Then it&apos;s erased,
                along with our record of the changes made to it. After the copy is erased, we keep a record that your
                account deleted the case and when and, if you restored it, when you did. We keep that record until you
                delete your account. Its documents and recruitment log are deleted when you delete the case or replace
                it
              </li>{" "}
              <li>
                <strong>Email alert sign-ups</strong> you never confirm are
                deleted after 30 days
              </li>{" "}
              <li>
                <strong>An invitation to a case&apos;s deadline reminders</strong> that isn&apos;t confirmed is
                deleted, with its address, after 30 days
              </li>{" "}
              <li>
                <strong>Addresses that asked not to get a case&apos;s deadline reminders</strong> are kept as a keyed
                one-way hash. One that said not to be invited again is kept with no time limit, so no account can
                invite it again. One that stopped an account&apos;s reminders is kept until that account is deleted,
                so that account can&apos;t invite it again
              </li>{" "}
              <li>
                <strong>AI conversation data</strong> is automatically deleted
                after 90 days of inactivity, even if your account remains active
              </li>{" "}
              <li>
                <strong>Read notifications</strong> older than 90 days are
                automatically cleaned up
              </li>{" "}
              <li>
                <strong>Rate limit records</strong> are automatically cleaned up
                after 24 hours
              </li>{" "}
              <li>
                <strong>USCIS case-status lookups</strong> are deleted twelve
                months after the last lookup of that receipt (see Section 18)
              </li>{" "}
              <li>Some data may be retained longer if required by law</li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              AI Provider Retention
            </h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>
                Google Gemini: under Google&apos;s terms for unpaid use, Google
                may keep what is sent and use it to improve its products (see AI
                Service Providers above)
              </li>{" "}
              <li>
                Groq: not kept by default; it may be logged for up to 30 days to
                fix errors or investigate abuse
              </li>{" "}
              <li>
                OpenRouter: decided by the policy of the model&apos;s own
                provider, which may keep a request or use it for training
              </li>
            </ul>{" "}

            <p className="text-soft leading-relaxed mt-4">
              To request data deletion, please email us at{" "}
              <a
                href="mailto:support@permtracker.app"
                className="link"
              >
                support@permtracker.app
              </a>
              .
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="your-rights" className={`m-0 ${SECTION_TITLE}`}>15. Your Rights</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              Depending on your location, you may have the following rights
              regarding your personal data:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Access:</strong> Download all your data at any time via
                the &quot;Download everything (.json)&quot; button in Settings, or request a copy by
                contacting us
              </li>{" "}
              <li>
                <strong>Correction:</strong> Request correction of inaccurate data
              </li>{" "}
              <li>
                <strong>Deletion:</strong> Request deletion of your data
              </li>{" "}
              <li>
                <strong>Portability:</strong> Request your data in a portable
                format
              </li>{" "}
              <li>
                <strong>Objection:</strong> Object to certain processing of your
                data
              </li>{" "}
              <li>
                <strong>AI Opt-Out:</strong> Choose not to use AI chat features
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              To exercise any of these rights, please contact us at{" "}
              <a
                href="mailto:support@permtracker.app"
                className="link"
              >
                support@permtracker.app
              </a>
              . We’ll respond within 30-45 days.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              These rights cover the information you give us and the data your
              account holds. The case records and employer names the site shows
              from the Department of Labor’s disclosure files and other federal
              sources are public government records, not data you gave us. To
              ask about one, write to the same address.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              If you&apos;re named in the Department of Labor&apos;s records and
              would like your name off our pages, email{" "}
              <a href="mailto:support@permtracker.app" className="link">
                support@permtracker.app
              </a>
              . We can show a neutral label in its place, such as &ldquo;Law firm
              1&rdquo; or &ldquo;Employer 1&rdquo;. The Department of
              Labor&apos;s own records stay public on its website.
            </p>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              California Residents (CCPA/CPRA)
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              If you’re a California resident, you have the right to know what
              personal information we collect and how we use it, to access and
              delete it, to correct inaccurate information, to opt out of the
              sale or sharing of personal information, and to limit the use of
              sensitive personal information. We won’t discriminate against
              you for exercising these rights.
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>
                  We don’t sell or share your personal information
                </strong>{" "}
                (including for cross-context behavioral advertising), so there’s
                nothing to opt out of, but we still honor opt-out signals.
              </li>{" "}
              <li>
                <strong>Global Privacy Control (GPC):</strong> we detect and
                honor the GPC browser signal; when it’s present, we disable
                analytics and session replay for your session.
              </li>{" "}
              <li>
                <strong>Sensitive information:</strong> the case data you enter
                may relate to immigration status. We use it only to provide the
                service and never for advertising.
              </li>{" "}
              <li>
                To exercise any California right, email{" "}
                <a
                  href="mailto:support@permtracker.app"
                  className="link"
                >
                  support@permtracker.app
                </a>{" "}
                (no account changes are required, and you may use an authorized agent).
              </li>
            </ul>{" "}

            <h3 className="font-heading text-lg font-bold mt-6 mb-3">
              EEA, UK &amp; Switzerland (GDPR / UK GDPR)
            </h3>{" "}
            <p className="text-soft leading-relaxed">
              If you’re located in the European Economic Area, the United
              Kingdom, or Switzerland, you have the rights of access,
              rectification, erasure, restriction, portability, and objection,
              and the right to withdraw consent at any time. Our legal bases for
              processing are:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Performance of a contract</strong>: to provide the
                case-tracking service you sign up for.
              </li>{" "}
              <li>
                <strong>Legitimate interests</strong>: to secure the service,
                prevent abuse, and improve the product (including analytics),
                and to send account holders occasional product updates, which
                you can turn off at any time.
              </li>{" "}
              <li>
                <strong>Consent</strong>: for optional features such as product
                updates for people without an account, which you can withdraw at
                any time.
              </li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              You also have the right to lodge a complaint with your local data
              protection authority (in the UK, the Information
              Commissioner&apos;s Office). International transfers of your data to
              the United States rely, where a provider offers them, on Standard
              Contractual Clauses (see Section 16). We don’t engage in solely-automated decision-making that
              produces legal or similarly significant effects.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="international-data-transfers" className={`m-0 ${SECTION_TITLE}`}>16. International Data Transfers</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              Your data is primarily stored and processed in the United States.
              If you’re located in the European Economic Area (EEA), United
              Kingdom, or Switzerland, your data may be transferred to the United
              States by our service providers (Convex, Oracle, Cloudflare, GitHub, Resend, Google, Zoho, Sentry,
            PostHog and the AI chat and search providers).
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              Where a provider offers them, these transfers rely on the Standard
              Contractual Clauses (SCCs) approved by the European Commission,
              through that provider&apos;s data processing terms.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="childrens-privacy" className={`m-0 ${SECTION_TITLE}`}>17. Children&apos;s Privacy</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              An account requires you to be at least 18 (Terms of Service,
              Section 3). The rest of the site isn&apos;t directed to children
              under 13, and we don&apos;t knowingly collect personal information
              from them. If you learn that a child under 13 has given us personal
              information, contact us and we&apos;ll delete it.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="uscis-case-status" className={`m-0 ${SECTION_TITLE}`}>18. USCIS Case Status Lookups</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              The USCIS case status lookup lets you enter a receipt number and see what
              USCIS says about that case. It runs on USCIS&apos;s Case Status API under
              credentials issued to us, and it&apos;s available only once
              USCIS has granted that access; until then the page says so and looks
              nothing up.
            </p>{" "}
            <h3 className="font-heading text-lg font-bold mt-6 mb-3">What you give and what we send</h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>You type a receipt number (thirteen characters, such as IOE0000000000). No account is needed and no name is asked for.</li>{" "}
              <li>By looking up a receipt number, you confirm that it is your own case or that its owner has asked you to check it.</li>{" "}
              <li>We send that receipt number to USCIS over an encrypted connection with our API credentials. USCIS&apos;s own terms of use and privacy policy apply to what USCIS does with the request.</li>{" "}
              <li>USCIS answers with the form type, the current status text, and a dated history of status changes. It doesn&apos;t return your name or any other identifier.</li>
            </ul>{" "}
            <h3 className="font-heading text-lg font-bold mt-6 mb-3">What we store</h3>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4">
              <li>The receipt number, the form type, the status text, the dated history, and the time of the lookup.</li>{" "}
              <li>The page address you asked for, with the receipt number in it, also sits in our web server&apos;s request log for 14 days (Section 2).</li>{" "}
              <li>We store it so a later lookup of the same receipt can show what changed, and so we can count lookups by form type and status. Counts are published only in aggregate. A receipt number is published only as{" "}<a href="#uscis-sample" className="link">Our sample of USCIS cases</a>{" "}describes, and we never sell it or hand out a list of the numbers people look up.</li>{" "}
              <li>A receipt number identifies a case rather than a person, and we treat it as personal data anyway: it&apos;s encrypted at rest with the rest of the database, it&apos;s not sold, and it&apos;s not used for advertising.</li>{" "}
              <li>Stored lookups are deleted twelve months after the last lookup of that receipt, or sooner if you ask at <a href="mailto:support@permtracker.app?subject=USCIS%20lookup%20deletion" className="link">support@permtracker.app</a> with the receipt number.</li>{" "}
              <li>No email or notification is sent from a lookup. Receipt alerts are a separate subscription you opt in to, described next.</li>
            </ul>{" "}
            <h3 id="posts-we-read" className="font-heading text-lg font-bold mt-6 mb-3">Posts people share about their own cases</h3>{" "}
            <p className="text-soft leading-relaxed">
              <KeepWhole>
                {"We read people's posts about their own cases in public Reddit communities and in Telegram groups, " +
                  "WhatsApp groups and Discord servers about green cards, and keep only the dates, categories, offices " +
                  "and consulates they give, and whether biometrics or an interview was held, waived or reused, " +
                  "with a one-way code in place of the poster, never a name, a username, a " +
                  "phone number or the words of a post. " +
                  "We also read people’s posts about a visa held under section 221(g) in a Telegram group about them, " +
                  "for work, student and visitor visas as well as immigrant ones. From those we keep only the kind of " +
                  "visa, the consulate, the dates and the reason, chosen from a fixed list, and we publish only " +
                  "counts of five people or more. " +
                  "From a post about an asylum case we keep only the I-589’s dates, the asylum office and whether it was " +
                  "granted, sent to an immigration judge or denied. We use them only in the totals that “Timelines You " +
                  "Share” describes, and never list them. " +
                  "From a post about TPS or DACA we keep only the I-821’s or I-821D’s dates and whether it was approved " +
                  "or denied. We use them only in totals and never list them."}
              </KeepWhole>
            </p>{" "}
            <h3 id="uscis-sample" className="font-heading text-lg font-bold mt-6 mb-3">Our sample of USCIS cases</h3>{" "}
            <p className="text-soft leading-relaxed">
              Each day we check a spread of USCIS receipt numbers on USCIS&apos;s public Case Status page and keep the
              status each one shows, with the day we checked. We publish totals from this sample and, on each receipt
              block&apos;s page and in our search, the receipt numbers we checked, with the last status we saw for each
              and the day we saw it. Those pages are kept out of search engines. A receipt number typed into the lookup joins the numbers
              our sample checks each week, with the numbers around it, and is counted apart from the sample&apos;s
              random draw. Asking us to check a receipt block keeps only the block and when it was asked. Your IP
              address is used only to limit how many blocks one connection can ask for in a day. If you type a receipt number our sample has checked, the lookup shows the last status we
              saw for it and the day we saw it. Someone with a key to our API, or an AI assistant connected with
              a key or to an account, can ask the same about one receipt number at a time. The answer gives the form, the last status we saw and its
              dates, and the month USCIS received the case. It holds no name, and it doesn&apos;t repeat the number. We
              don&apos;t keep the number asked about, and asking doesn&apos;t add it to our sample. We count only how many
              lookups each account makes in a day. If you ask through an AI assistant, the company that runs it also
              receives the number and the answer, under its own privacy policy. To have a receipt number&apos;s record removed from the sample, write to{" "}
              <a href="mailto:support@permtracker.app?subject=USCIS%20sample%20removal" className="link">support@permtracker.app</a>{" "}
              with the number.
            </p>{" "}
            <h3 id="uscis-receipt-alerts" className="font-heading text-lg font-bold mt-6 mb-3">Receipt alerts</h3>{" "}
            <p className="text-soft leading-relaxed">
              You can ask us to email you when USCIS changes the status of a receipt, or puts a newer date on the same status. Apart from the one reminder to confirm, nothing else is sent until you
              confirm from the email we send you, and you can stop at any time. If you&apos;re signed in with a
              confirmed address and choose &quot;Email me changes&quot; on a receipt saved on your case, that alert
              starts at once, with the same link to stop it in every email. The same is true of receipt numbers you
              paste into your account&apos;s list.
            </p>{" "}
            <p className="text-soft leading-relaxed">
              You can also have your browser notified of a receipt&apos;s changes with no email address. We check that
              receipt with USCIS on the same schedule and send USCIS only the receipt number. Section 10 says what we keep
              for a browser notification and how it stops.
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>What we keep: your email address, the receipt numbers you ask us to watch, and a DOL case number if you add one. For each receipt we keep USCIS&apos;s newest status, when we last checked it, and the status we last emailed you about. We also keep the newest date USCIS prints under that status, and the last one we emailed you about. We also keep when you signed up and when you confirmed, which is when you agreed to this policy.</li>{" "}
              <li>While you watch a receipt, we also keep each status USCIS has shown for it and the day we first saw each one, so your emails can show how long each step took. They&apos;re deleted with the receipt when the last person watching it stops.</li>{" "}
              <li>Why: only to email you when a status or its date changes and to show you what we hold on your email preferences page. When the receipt is saved on one of your cases, the change also shows in your account&apos;s notifications.</li>{" "}
              <li>How often: we check each watched receipt with USCIS every hour, and again after USCIS&apos;s overnight updates. Only the receipt number goes to USCIS, never your email address. Each email says when we checked.</li>{" "}
              <li>How to stop: every email has a one-click link that stops the alerts, and your email preferences page turns off any one receipt. Stopping deletes the receipts you were watching, and deleting your account does the same for its email address. A watch also ends, and is deleted, a year after a final decision with nothing new.</li>{" "}
              <li>A sign-up nobody confirms is deleted after 30 days.</li>{" "}
              <li>We never publish or share the receipts you watch as yours: nothing we publish ties a receipt to you or your email address, and receipt alerts aren&apos;t counted in any figure we publish. A receipt typed into the lookup joins our sample, as{" "}<a href="#uscis-sample" className="link">&quot;Our sample of USCIS cases&quot;</a>{" "}says.</li>
            </ul>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="changes-to-this-policy" className={`m-0 ${SECTION_TITLE}`}>19. Changes to This Policy</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              We may update this Privacy Policy from time to time. We’ll notify
              you of any changes by:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>Posting the new Privacy Policy on this page</li>{" "}
              <li>Updating the &quot;Last Updated&quot; date at the top</li>{" "}
              <li>For a change that affects how we use information you have already given us, telling you when you next sign in, or inside the feature it affects, if you have an account, or by email if you receive our email alerts or digest without one</li>
            </ul>{" "}
            <p className="text-soft leading-relaxed mt-4">
              If a change affects how we use information you have already given
              us, it will not apply to that information until you actively agree
              to it. An account holder will be asked to accept it, either at their next
              sign-in or inside the feature that would use the information. Someone who receives our email alerts or
              digest without an account will get an email with a link to accept it.
              Until you accept, we will keep handling your information under the
              version you last agreed to, and you may delete your account or stop
              our emails at any time. Information that reached us with no account
              and no email address, such as a push notification subscription or a
              shared timeline, is never subject to such a change. We record which
              version you accepted and when. For email subscribers without an
              account, that record is kept under a one-way code made from your
              email address, never the address itself.
            </p>{" "}
            <p className="text-soft leading-relaxed mt-4">
              <strong>If PERM Tracker is sold or closes.</strong>{" "}
              If PERM Tracker or {LEGAL_NAME} is sold, merges with another
              company or closes, we&apos;ll email account holders and alert
              subscribers before any personal information moves. A new owner
              must keep to this policy for the information collected under it,
              and you&apos;ll be able to download or delete your data before the
              move. If the service closes, we&apos;ll delete personal information
              within 90 days.
            </p>
          </details>{" "}

          <details className="legal-section group group/fold border-b-2 border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
              <h2 id="contact-us" className={`m-0 ${SECTION_TITLE}`}>20. Contact Us</h2>{" "}
              <FoldCaret />
            </summary>{" "}
            <p className="text-soft leading-relaxed">
              If you have any questions about this Privacy Policy or our data
              practices, please contact us:
            </p>{" "}
            <ul className="list-disc list-inside text-soft space-y-2 ml-4 mt-4">
              <li>
                <strong>Email:</strong>{" "}
                <a
                  href="mailto:support@permtracker.app"
                  className="link"
                >
                  support@permtracker.app
                </a>
              </li>{" "}
              <li>
                <strong>Application:</strong> PERM Tracker
              </li>{" "}
              <li>
                <strong>Operator:</strong> {`${LEGAL_DBA}, ${LEGAL_FORM}`}
              </li>{" "}
              <li>
                <strong>Mailing address:</strong> {POSTAL_ADDRESS}
              </li>
            </ul>
          </details>
        </div>
        </SplitColumns>

        {/* Back link */}
        <div className="mt-12 text-center">
          <IntentLink
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline text-muted-foreground text-sm"
          >
            <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
            Back to Home
          </IntentLink>
        </div>
      </div>
    </div>
  );
}
