import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { QUESTION_OPENED_ON, SEARCH_MISS_ON } from "@/lib/funnelEvents";
import { UPDATES_SEEN_ON } from "@/lib/uscis/updatesSeen";
import { CASE_LIST_CONTEXT_OPEN } from "@/lib/ai/pageForAssistant";
import { RECEIPT_LAST_STATUS_SHOWN } from "@/lib/uscisSample";
import { EMPLOYER_CHANNELS_ON, FOLLOW_PUSH_ON, MATCH_CHANNELS_ON, QUEUE_CHANNELS_ON, SEASONAL_MATCHES_OPEN, TELEGRAM_ON, TELEGRAM_RATINGS_ON, USCIS_PUSH_ON } from "@/lib/alertChannels";
import { RECEIPT_DATE_ALERT_OPEN } from "@convex/lib/receiptDateOpen";
import { RECEIPT_ALERT_ONE_CLICK } from "@convex/lib/caseReceipts";
import { OWN_ADDRESS_STARTS_AT_ONCE } from "@convex/lib/ownAddressSwitch";
import { FIRM_DAY_EMAIL_ON } from "@convex/lib/firmDayEmailSwitch";
import { JOB_SEARCH_TEXT_LIVE } from "@convex/lib/jobSearchText";
import { LISTED_SEARCH_OPEN, LISTED_SEARCH_TEXT_LIVE } from "@convex/lib/listedSearchText";
import { ALERT_NEWS_IN_APP } from "@convex/lib/receiptNotifications";
import { CONSULAR_DETAILS_OPEN, FAMILY_CASES_OPEN } from "@convex/lib/perm/greenCard";
import { WORK_VISA_CASES_OPEN } from "@convex/lib/perm/workVisa";
import { BIOMETRICS_OUTCOME_OPEN, CONSULATE_STEPS_OPEN, DENIED_DATES_OPEN, HELD_STATUS_OPEN, I130_INTERVIEW_OPEN, INTERVIEW_COVERED_OPEN, INTERVIEW_FOR_OPEN, INTERVIEW_SCHEDULED_OPEN, CONSULATE_OPEN, MORE_PAPERS_OPEN, NOID_OPEN, NVC_ROW_OPEN, NVC_TIMELINE_OPEN, PAPERS_OPEN, PRIORITY_DATE_OPEN, RFE_DAYS_OPEN, STATUS_PAPERS_OPEN, WORK_DETAILS_OPEN } from "@convex/lib/communityTimeline";
import { AFTER_CARD_OFFICE_OPEN, AFTER_CARD_TIMELINES_OPEN, OTHER_FORM_TIMELINES_OPEN, STATUS_TIMELINES_OPEN } from "@convex/lib/formTimelineSwitches";
import { ASYLUM_FROM_CASE_LINE, ASYLUM_TIMELINES_OPEN } from "@convex/lib/asylumTimeline";
import { REVIEW_EDIT_OPEN } from "@convex/lib/reviewEdit";
import { HOUSEHOLD_OPEN } from "@convex/households";
import { TELEGRAM_DAILY_ON } from "@convex/lib/telegramDailyParts";
import { telegramAccountLinkOn } from "@convex/lib/telegramAccount";
import { CLIENT_LINK_OPEN } from "@convex/lib/clientCaseLinks";
import { APPOINTMENT_SYNC_OPEN, CALENDAR_FEED_OPEN } from "@convex/lib/calendarTypes";
import { HEARING_DATES_OPEN } from "@convex/lib/courtHearings";
import { DOL_RECHECK_OPEN } from "@/lib/dolRecheck";
import { ASK_DAYS_KEPT } from "@/lib/reviews/whenToAsk";
import { SESSION_DAYS } from "@convex/lib/extensionLink";
import { LATER_DATES_COUNTED, LATER_DATES_VERSION } from "@convex/lib/countedCaseDates";
import { RETENTION_DAYS } from "@convex/retention";
import { BALCA_ANSWER_COUNTED } from "@convex/lib/countedFacts";
import { OTHER_CASE_OFFICE_OPEN } from "@convex/lib/otherForm";
import { LATER_DECISIONS_OPEN } from "@convex/lib/laterDecisions";
import { OWN_FILING_RFE_OPEN } from "@convex/lib/ownFilingRfe";
import { POLICY_CHANGE_SUMMARIES, POLICY_CONSENT_VERSION } from "@convex/lib/policyConsent";
import { GA4_COUNTS_OPEN } from "@/lib/ga4";
import { USCIS_READING_ENABLED } from "../../../extension/src/uscis/flags";
import { VISA_STATUS_READING } from "../../../extension/src/visa/flags";
import { VISA_READING_PRIVACY_LINE } from "../../../extension/src/visa/policy";
import { EXTENSION_TOKEN_PRIVACY_LINE, USCIS_READING_PRIVACY_LINE } from "../../../extension/src/uscis/policy";

/**
 * A switch that starts a new use of information is on only while the Privacy Policy describes that use. Turning one on
 * without its policy text, or cutting the text while the switch is on, fails here.
 */
const POLICY = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8");

/**
 * A sentence as the page may print it: between words a space, a line break, or a string joined across lines with +
 * (the page's KeepWhole strings); an apostrophe typed, curled or as &apos;.
 */
function phrase(text: string): RegExp {
  const word = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "(?:&apos;|'|’)");
  return new RegExp(text.split(" ").map(word).join("[\\s\"+]+"));
}
/** Two sentences of one passage, the second within `gap` characters of the first. */
function passage(first: string, second: string, gap = 1200): RegExp {
  return new RegExp(`${phrase(first).source}[\\s\\S]{0,${gap}}${phrase(second).source}`);
}

const SWITCHES: { name: string; on: boolean; heading: string; says: RegExp }[] = [
  // The page prints these from the switch itself, so they're held whether it's on or off.
  {
    name: "NEXT_PUBLIC_VISIT_LINKS (a visitor's cookie where the law allows, joined to the account at sign-in)",
    on: true,
    heading: "User Identification",
    says: passage("We use cookies to see how people find and use the site, so we can make it better.", "including the ones from earlier visits", 2000),
  },
  {
    name: "NEXT_PUBLIC_VISIT_LINKS (how an account found the site)",
    on: true,
    heading: "How you found us",
    says: passage("we save with it how you first reached the site", "switching usage analytics off in Settings removes everything but your answer"),
  },
  {
    name: "accountUpdates (the assistant reads each case's last saved USCIS update)",
    on: readFileSync(join(process.cwd(), "src/app/api/chat/create-tools.ts"), "utf8").includes("accountUpdates: true"),
    heading: "What Data Is Shared",
    says: phrase("the day, code and meaning of the last update you saved from a case's USCIS account"),
  },
  {
    name: "FOLLOW_PUSH_ON (browser notifications for a filing month, a posted time and policy changes)",
    on: FOLLOW_PUSH_ON,
    heading: "Without an Account",
    says: phrase(
      "If you turn on a browser notification for a filing month, a USCIS processing time or policy changes, we keep " +
        "what you follow and the address your browser gives us for notifications",
    ),
  },
  {
    name: "AFTER_CARD_TIMELINES_OPEN (an I-751 or an N-400 shared on its own)",
    on: AFTER_CARD_TIMELINES_OPEN,
    heading: "Timelines You Share",
    says: passage("You can also share an I-751 or an N-400 on its own", "the list shows days from filing, never the dates"),
  },
  {
    // Its number of people is the code's own (privacy-timelines.test.ts), so the passage ends before it.
    name: "STATUS_TIMELINES_OPEN (a TPS or a DACA case shared on its own)",
    on: STATUS_TIMELINES_OPEN,
    heading: "Timelines You Share",
    says: passage("You can also share a TPS case (Form I-821) or a DACA case (Form I-821D) on its own", "to the nearest month, once at least"),
  },
  {
    name: "OTHER_FORM_TIMELINES_OPEN (every other USCIS form shared on its own)",
    on: OTHER_FORM_TIMELINES_OPEN,
    heading: "Timelines You Share",
    says: passage("You can also share another USCIS form on its own", "counts only in totals and is never listed"),
  },
  {
    name: "OTHER_CASE_OFFICE_OPEN (the field office kept on an N-400, N-600 or N-600K case)",
    on: OTHER_CASE_OFFICE_OPEN,
    heading: "Information We Collect",
    says: phrase("The USCIS field office handling your N-400, N-600 or N-600K, if you enter it. We use it only to show you the times USCIS posts for that office"),
  },
  {
    name: "PRIORITY_DATE_OPEN (a timeline's priority date, in totals alone)",
    on: PRIORITY_DATE_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "Your priority date, if you give it. We use it only in totals over at least five people, such as how far the cases with a " +
        "priority date near yours have got. It’s never on a timeline’s row in the public lists.",
    ),
  },
  {
    name: "HELD_STATUS_OPEN (the status held while waiting, in totals alone)",
    on: HELD_STATUS_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "The status you hold while you wait, picked from a short list (such as H-1B, L-1 or F-1), if you say so. We use it only in " +
        "totals over at least five people, never on a timeline’s row.",
    ),
  },
  {
    // In the same line as the one above, so "the USCIS office" is an I-751's or an N-400's (form-timeline-reach.test.ts).
    name: "AFTER_CARD_OFFICE_OPEN (the USCIS office on an I-751's or an N-400's row)",
    on: AFTER_CARD_OFFICE_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "If you chose to show your timeline in the public lists, its row names the USCIS office only once at least five listed timelines name it.",
    ),
  },
  {
    name: "GOOGLE_SECURITY_EVENTS (Google's word that it ended a person's sessions or our access)",
    // A Convex setting (convex/googleSecurityEvents.ts), so the text stays whatever it says.
    on: true,
    heading: "4. Google OAuth Disclosure",
    says: phrase(
      "If you sign in with Google, Google can tell us when it has ended your Google sessions, found that your Google account was taken over, or been told to remove our access. " +
        "We then sign you out of PERM Tracker, and you can sign in again. If our access was removed, we also delete the Google tokens for your calendar. " +
        `We use these notices only to protect accounts, share them with nobody, and keep each notice's number for ${RETENTION_DAYS.googleSecuritySeen} days so we never act on it twice.`,
    ),
  },
  {
    name: "ASYLUM_TIMELINES_OPEN (an asylum timeline: its days, what the office decided and which one has it)",
    on: ASYLUM_TIMELINES_OPEN,
    heading: "Timelines You Share",
    says: passage("If you share an asylum timeline: the days your I-589 was filed", "An asylum timeline is never listed, even without your name"),
  },
  {
    name: "FILING_DAY_OUTSIDE_OPEN (the I-140's last day, or its filing, in /mine)",
    // A Convex setting (convex/lib/savedFactUses.ts filingDayOutside), so the text stays whatever it says.
    on: true,
    heading: "Telegram Messages",
    says: passage("For a certified PERM, /mine also shows the last day to file the I-140", "was filed and on what day"),
  },
  {
    name: "NVC_DAY_NOTICE_OPEN (the State Department's posted day reaching a case's own, and the count in the Monday summary)",
    // A Convex setting (convex/lib/nvcDayNotice.ts), so the text stays whatever it says.
    on: true,
    heading: 'id="how-we-use-your-information"',
    says: passage("If your case is waiting on the National Visa Center, we compare the day", "how many of them are waiting on the National Visa Center", 700),
  },
  {
    name: "PERM_REVIEW_FIGURES_OPEN (a PERM's audit answer, reconsideration and appeal days, in the public figures)",
    // A Convex setting (convex/lib/countedFacts.ts), so the text stays whatever it says.
    on: true,
    heading: 'id="counted-cases"',
    says: phrase(
      "For a PERM case, the day an audit was answered, and the days a reconsideration or an appeal to the Board of Alien Labor Certification Appeals was asked for and answered. " +
        "For an account made before this line was added, they count only if you say yes when we ask.",
    ),
  },
  {
    name: "ACCOUNT_UPDATES_COUNTED_OPEN (the updates saved from a USCIS account, in the public figures)",
    // A Convex setting (convex/lib/savedFactUses.ts accountUpdates), so the text stays whatever it says.
    on: true,
    heading: 'id="counted-cases"',
    says: phrase(
      "If you save updates from your USCIS account to a case, the day, form and code of each one count too, including updates with no new notice. " +
        "For an account made before this line was added, they count only if you say yes when we ask.",
    ),
  },
  {
    name: "TYPED_UPDATES_OPEN (an update of the USCIS account typed in by hand)",
    // A Convex setting (convex/uscisAccountReads.ts), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("Any update from the USCIS account behind a case that you type in: its day, its code if it had one, and the receipt number it belongs to."),
  },
  {
    name: "a paste keeps the day USCIS last updated the case (src/lib/uscis/pastedInput.ts `movedOn`)",
    on: true,
    heading: "Timelines You Share",
    says: passage(
      "It keeps only each update's day, form and code and the day USCIS last updated the case, even with no new notice",
      "each update's day, form and code and the day USCIS last updated the case, even with no new notice, and the receipt number they belong to",
      2500,
    ),
  },
  {
    name: "ASYLUM_WAIT_BESIDE_OPEN (the days since a person's own I-589 was filed, beside the shared asylum waits)",
    // A Convex setting (convex/lib/savedFactUses.ts asylumWait), so the text stays whatever it says.
    on: true,
    heading: 'id="counted-cases"',
    says: phrase(
      "If you leave it on, we also count the days since your I-589 was filed and show them beside the waits from shared asylum timelines, on your case's page alone.",
    ),
  },
  {
    name: "VISA_STATUS_OPEN (a case's visa status from the State Department's page)",
    // A Convex setting (convex/lib/visaLooks.ts), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: passage("a case's visa status from the State Department's status page", "We delete it when you remove it, or delete the case or your account", 1000),
  },
  {
    name: "ASK_DAYS_KEPT (the days the app was used and the rating box's showings, kept in the browser)",
    on: ASK_DAYS_KEPT,
    heading: "Local Storage",
    says: phrase("How many days you've used the app, counted up to three, and when we last asked you for a rating."),
  },
  {
    name: "OWN_FILING_RFE_OPEN (a request for evidence on a filing of the person's own)",
    on: OWN_FILING_RFE_OPEN,
    heading: "Case Data",
    says: passage("the day USCIS asked for more evidence, the day your answer is due, the day you sent it", "never to a calendar you connect"),
  },
  {
    name: "LATER_DECISIONS_OPEN (a notice of intent to deny or revoke, and the days decided after a filing is in)",
    on: LATER_DECISIONS_OPEN,
    heading: "Case Data",
    says: passage("a notice that USCIS means to deny a filing or take back an approval", "They're never in our public figures", 2000),
  },
  {
    // The paragraph above keeps the day the board decided out of the public figures, but for this.
    name: "BALCA_ANSWER_COUNTED (the day an appeal of a PERM denial was answered, in the public figures)",
    on: BALCA_ANSWER_COUNTED,
    heading: "Case Data",
    says: passage("the day the Department of Labor's appeals board (BALCA) decided", "the day the appeals board decided counts as", 1700),
  },
  {
    name: "the job's code, its state, and the wage level and prevailing wage, asked on a person's own PERM case",
    on: true,
    heading: "Case Data",
    says: passage("For a PERM case: the job's code and the state where the job is, if you enter them", "and the level it's likely to get"),
  },
  {
    name: "EMPLOYER_WEEK_OPEN (the employers someone follows, and those on their cases, in the Monday email)",
    // A Convex setting (convex/lib/savedFactUses.ts employerWeek), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: passage("Your Monday email can also say what DOL did that week", "which we find from their DOL case numbers"),
  },
  {
    name: "ASYLUM_USES_TEXT_LIVE (new accounts agree to the I-730's last day and the interview on a calendar)",
    // A Convex setting (convex/lib/policyConsent.ts signupPolicyVersion), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: passage("to show the last day to file a Form I-730 after a grant", "to put your interview on it", 200),
  },
  {
    name: "ASYLEE_RELATIVE_OPEN (an asylee's petition for a spouse or child)",
    // A Convex setting (convex/lib/asyleeRelative.ts asyleeRelativeOpen), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: passage("On your own asylum case, if you enter them for a spouse or child", "to show the last day to file one"),
  },
  {
    name: "STEP_DETAILS_OPEN (fingerprints, an I-130 interview and an I-907's number)",
    // A Convex setting (convex/lib/stepDetails.ts stepDetailsOpen), so the text stays whatever it says.
    on: true,
    heading: "11. Google Calendar Integration",
    says: phrase("fingerprint appointment and interview, and an I-130 interview"),
  },
  {
    name: "DOL_RECHECK_OPEN (asking DOL again about a case number we hold)",
    on: DOL_RECHECK_OPEN,
    heading: "Case Numbers You Look Up or Save",
    says: phrase("When you press the button that checks a case with DOL now"),
  },
  {
    name: "UPDATES_SEEN_ON (which USCIS updates this browser has shown)",
    on: UPDATES_SEEN_ON,
    heading: "Case Numbers You Look Up or Save",
    says: phrase("your browser keeps the days and codes it showed you last time"),
  },
  {
    name: "PAUSE_COUNT_OPEN (State's monthly visa count for the case's country)",
    // A Convex setting (convex/myRoad.ts pauseCountOpen), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("to show how many visas the State Department issued for that country in its newest month"),
  },
  {
    name: "H1B_FOLLOW_OPEN (emails about an employer's H-1B filings)",
    // A Convex setting (convex/lib/h1bFollow.ts), so the text stays whatever it says.
    on: true,
    heading: 'id="email-alerts"',
    says: phrase("If you follow an employer's H-1B filings, we keep your email address and the employer"),
  },
  {
    name: "OWN_JOB_DESCRIPTION_OPEN (the job's description on a person's own PERM case)",
    // A Convex setting (convex/lib/ownJobDescription.ts), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("For a PERM case: the job's description, if you add one. We use it to show it on your case, and never in the public figures."),
  },
  {
    name: "I485_FOLLOW_OPEN (an email when USCIS posts a new count of pending I-485s)",
    // A Convex setting (convex/lib/policyAlerts.ts), so the text stays whatever it says.
    on: true,
    heading: 'id="email-alerts"',
    says: phrase(
      "If you ask to hear when USCIS posts a new count of pending I-485s, we keep your email address and email you each time USCIS posts one, until you stop.",
    ),
  },
  {
    name: "JOBS_FOLLOW_OPEN (emails about an employer's open jobs)",
    // A Convex setting (convex/lib/jobsFollow.ts), so the text stays whatever it says.
    on: true,
    heading: 'id="email-alerts"',
    says: phrase(
      "If you follow an employer's open jobs, we keep your email address, the employer, how often you want to hear, and the job title and state if you pick them, " +
        "to email you when it posts new ones. You can stop it from any email or your email settings.",
    ),
  },
  {
    name: "JOB_SEARCH_TEXT_LIVE (emails about a followed search of open jobs; its Convex setting waits for this)",
    on: JOB_SEARCH_TEXT_LIVE,
    heading: 'id="email-alerts"',
    says: phrase(
      "If you follow a search of open jobs, we keep your email address, the job title, state and sponsorship choice you searched with, and how often you want to hear, " +
        "to email you when an employer posts a job that matches. You can stop it from any email or your email settings.",
    ),
  },
  {
    name: "LISTED_SEARCH_TEXT_LIVE (listed timelines as rows in the site's search)",
    on: LISTED_SEARCH_TEXT_LIVE || LISTED_SEARCH_OPEN,
    heading: "Timelines You Share",
    says: phrase("it's listed on the green card timelines page and on its USCIS office's page, and can be found in our search,"),
  },
  {
    name: "TEAM_OPEN (colleagues who work on an account's cases)",
    // A Convex setting (convex/lib/team.ts), so the text stays whatever it says.
    on: true,
    heading: 'id="colleagues"',
    says: phrase(
      "they sign in with their own account and can see and change every case you keep, except any you've marked as your own. " +
        "Everyone on the team sees each other's names, or the email address of an account with no name, and which of them has each case. " +
        "We keep the email address you invite, who each case is given to, and a record of who added or changed it. " +
        "They can't see your settings or your password, or delete a case.",
    ),
  },
  {
    name: "TODO_REMINDERS_OPEN (a to-do's words and day in reminders, the Monday email and calendar addresses)",
    // A Convex setting (convex/lib/savedFactUses.ts), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("If you give a to-do on a case a day, we put its words and that day in your reminders, by email and push, and in your Monday email."),
  },
  {
    name: "H4_STATUS_OPEN (a spouse's or child's H-4 status beside the H-1B)",
    // A Convex setting (convex/lib/h4Status.ts), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("For your spouse's or child's H-4 status, if you add it beside your H-1B"),
  },
  {
    name: "CASE_OUTCOMES_OPEN (how a case was decided, and the Notice to Appear)",
    // A Convex setting (convex/lib/caseOutcomes.ts caseOutcomesOpen), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("How a case was decided, if you enter it"),
  },
  {
    name: "COURT_FOLLOW_OPEN (emails about one immigration court)",
    // A Convex setting (convex/lib/courtFollow.ts), so the text stays whatever it says.
    on: true,
    heading: 'id="email-alerts"',
    says: phrase("If you follow an immigration court, we keep your email address, the court and the figures we last sent you for it"),
  },
  {
    name: "VISA_REFUSAL_OPEN (a visa refused at the consulate, and its ground)",
    // A Convex setting (convex/lib/visaRefusal.ts visaRefusalOpen), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("For an immigrant visa refused at a consulate, if you enter them"),
  },
  {
    name: "CLIENT_SUGGESTS_OPEN (a date a client suggests on a case their firm shares)",
    // A Convex setting (convex/lib/suggestedDates.ts clientSuggestsOpen), so the text stays whatever it says.
    on: true,
    heading: "A Case a Law Firm Shares With You",
    says: passage("You can also suggest a date that's missing from that case.", "We delete a suggestion when the firm accepts it, when you take it back or when the link ends"),
  },
  {
    name: "SHARED_DATES_OPEN (a case a firm shares, in the client's own calendar, Monday email and search)",
    // A Convex setting (convex/lib/clientCaseLinks.ts sharedDatesOpen), so the text stays whatever it says.
    on: true,
    heading: "A Case a Law Firm Shares With You",
    says: passage("Once you accept, that case's dates also show in your own calendar, your Monday email and your account's search.", "Only you see them there, and you can turn the Monday email off in Settings"),
  },
  {
    name: "PETITION_KIND_OPEN (which kind of petition an EB-4 or H-1B case is)",
    // A Convex setting (convex/lib/petitionKind.ts petitionKindOpen), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: passage("For an EB-4 or H-1B case, which kind of petition it is", "never in the public figures, in a firm's client page or in the assistant."),
  },
  {
    name: "DOL_REVIEW_STEPS_OPEN (a wage review and supervised recruitment)",
    // A Convex setting (convex/lib/dolReviewSteps.ts), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("the days a redetermination, a Center Director review or a BALCA review of the wage was asked for and answered"),
  },
  {
    name: "PRIORITY_DATE_OUTSIDE_OPEN (the priority date in Telegram and the extension)",
    // A Convex setting (convex/lib/savedPriorityDate.ts priorityDateOutsideOpen), so the text stays whatever it says.
    on: true,
    heading: "Telegram Messages",
    says: phrase("with the priority date you're waiting on"),
  },
  {
    name: "CLIENT_ASKS_OPEN (a law firm asks its client for something on a shared case)",
    // A Convex setting (convex/lib/clientAsks.ts), so the text stays whatever it says.
    on: true,
    heading: "A Case a Law Firm Shares With You",
    says: passage("If your law firm asks you for something on a case it shares with you", "A request is deleted 30 days after you tick it, or when the sharing ends"),
  },
  {
    name: "VISA_WAIT_FOLLOW_OPEN (an email when a consulate's visa interview wait changes)",
    // A Convex setting (convex/lib/visaWaitFollows.ts), so the text stays whatever it says.
    on: true,
    heading: "Email Alerts Without an Account",
    says: phrase("If you follow a consulate's visa interview wait, we keep your email address, the consulate and visa you follow and the last wait we told you"),
  },
  {
    name: "OTHER_ROAD (any other USCIS form tracked as a case of its own)",
    // A Convex setting (convex/lib/roadSwitches.ts), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("For another USCIS form tracked as its own case (an I-90, I-129, I-131, I-290B, I-526E, I-539, I-601, I-601A, I-730, I-824, I-829, N-336, N-565, N-600 or N-600K), if you enter them"),
  },
  {
    name: "FIRM_ROAD_ESTIMATES_OPEN (an estimate on a firm's client's asylum, TPS or other such case)",
    // A Convex setting (convex/lib/savedFactUses.ts clientEstimates), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("and when each step may be decided"),
  },
  {
    name: "TELEGRAM_MONTH_OPEN (a form and filing month followed in Telegram)",
    // A Convex setting, so the text stays whatever it says (convex/lib/monthAlerts.ts telegramMonthOpen).
    on: true,
    heading: "Telegram Messages",
    says: phrase("a USCIS form and the month you filed it"),
  },
  {
    name: "RECEIPT_PASTE_OPEN (many receipt numbers followed from one paste)",
    // A Convex setting (convex/lib/receiptPaste.ts receiptPasteOpen).
    on: true,
    heading: "Receipt alerts",
    says: phrase("The same is true of receipt numbers you paste into your account's list"),
  },
  {
    name: "CASE_NAME_IN_TITLES_OPEN (the name a person gave a case, in its alerts' titles)",
    // A Convex setting (convex/lib/caseNameInTitles.ts).
    on: true,
    heading: "Case Data",
    says: phrase("If you gave a case a name, that name is in the emails and notifications we send you about it, including the subject line and a notification's title, which can show on a locked screen"),
  },
  {
    name: "ESTIMATE_MOVED_OPEN (the Monday email says an estimate moved)",
    // A Convex setting (convex/lib/emailedEstimate.ts).
    on: true,
    heading: "Case Data",
    says: phrase("We also keep the last estimate your Monday email gave for each case"),
  },
  {
    name: "ROAD_DAYS_REMINDERS_OPEN (reminders of a DACA, TPS or asylum case's dates)",
    // A Convex setting too (convex/lib/roadDays.ts).
    on: true,
    heading: "Case Data",
    says: phrase("On a DACA, TPS or asylum case, the dates you entered, to remind you before your recommended DACA renewal window opens"),
  },
  {
    name: "ASYLUM_FEE_REMINDER_OPEN and ASYLUM_FEE_TEXT_LIVE (a reminder before the annual asylum fee falls due)",
    // Convex settings (convex/lib/asylumFee.ts and policyConsent.ts), so the text stays whatever they say.
    on: true,
    heading: "Case Data",
    says: phrase("before your annual asylum fee falls due"),
  },
  {
    name: "VISA_ISSUED_REMINDER_OPEN and VISA_ISSUED_TEXT_LIVE (reminders after an immigrant visa is issued)",
    // Convex settings (convex/lib/caseNotices.ts and policyConsent.ts), so the text stays whatever they say.
    on: true,
    heading: "Case Data",
    says: phrase("The day your immigrant visa was issued and the day you entered the United States. We use them to remind you, in the app and by email, to pay USCIS's immigrant fee and to travel before the visa expires. You can turn the reminder off in Settings."),
  },
  {
    name: "TRAVEL_BAN_NOTICE_OPEN and TRAVEL_BAN_TEXT_LIVE (a travel proclamation adds or removes the country on a case)",
    // Convex settings (convex/lib/caseNotices.ts and policyConsent.ts), so the text stays whatever they say.
    on: true,
    heading: "Case Data",
    says: phrase("The country of citizenship or birth on your own case. We use it to email you when a presidential proclamation that restricts visas adds or removes that country. You can turn this off in Settings."),
  },
  {
    name: "INTERVIEWS_AGAIN_NOTICE_OPEN and INTERVIEWS_AGAIN_TEXT_LIVE (people report interviews at a case's consulate again)",
    // Convex settings (convex/lib/caseNotices.ts and policyConsent.ts), so the text stays whatever they say.
    on: true,
    heading: "Case Data",
    says: phrase("The consulate on your case. We use it to email you when people report immigrant visa interviews there again. You can turn this off in Settings."),
  },
  {
    name: "ASYLUM_RECEIPT_ALERTS_OPEN (the status alert for a person's own I-589)",
    // A Convex setting (convex/lib/caseReceipts.ts asylumReceiptAlertsOpen), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("if you turn it on for that case, to check its status with USCIS every hour and email you when it changes"),
  },
  {
    name: "ACCOUNT_TIMELINE_OPEN (updates the extension saved, added to a timeline the person shares)",
    // A Convex setting (convex/uscisAccountReads.ts forTimeline), so the text stays whatever it says.
    on: true,
    heading: "Timelines You Share",
    says: phrase("never the receipt number, and only when you tick the box for it and press Save"),
  },
  {
    name: "TPS_FOLLOW_OPEN (emails about one country's TPS)",
    // A Convex setting, so the text stays whatever it says (convex/lib/policyAlerts.ts tpsFollowOpen).
    on: true,
    heading: "Email Alerts Without an Account",
    says: phrase("If you follow one country's TPS, we keep your email address and the country"),
  },
  {
    name: "CASE_CONSULATE_STEPS_OPEN (people's reported times at a case's own consulate)",
    // A Convex setting (convex/lib/savedFactUses.ts consulateTimes), so the text stays whatever it says.
    on: true,
    heading: "Case Data",
    says: phrase("and to show you how long people there reported each step took"),
  },
  {
    name: "REVIEW_EDIT_OPEN (changing the words of a review already sent)",
    on: REVIEW_EDIT_OPEN,
    heading: "Reviews",
    says: phrase("This browser keeps a key for the last review you sent from it, so you can change its words later."),
  },
  {
    name: "SEARCH_MISS_ON",
    on: SEARCH_MISS_ON,
    heading: "What people search for",
    says: /we record the words typed \(up to 60 characters\)/,
  },
  {
    name: "QUESTION_OPENED_ON (which listed question a search opened)",
    on: QUESTION_OPENED_ON,
    heading: "What people search for",
    says: phrase("we count which question on our list it was. We never record your words, or a date, form or place you typed with them."),
  },
  {
    name: "typed numbers watched (TypedReceiptBeacon)",
    on: true,
    heading: "Our sample of USCIS cases",
    says: /A receipt number typed into the lookup joins the numbers\s+our sample checks each week, with the numbers around it/,
  },
  {
    name: "block pages list their numbers (uscis-receipt-blocks/[block]/numbers)",
    on: true,
    heading: "Our sample of USCIS cases",
    says: /on each receipt\s+block&apos;s page and in our search, the receipt numbers we checked[\s\S]{0,120}Those pages are kept out of search engines/,
  },
  {
    // Dec 9 2026: the search lists the receipts the sample checked (src/lib/search/plan.ts, the receipts' table).
    name: "the search lists the sample's receipts (/case-search?programs=uscis)",
    on: true,
    heading: "Our sample of USCIS cases",
    says: /and in our search, the receipt numbers we checked, with the last status we saw for each\s+and the day we saw it\. Those pages are kept out of search engines\./,
  },
  {
    name: "USCIS_PUSH_ON (browser notifications for receipts and blocks)",
    on: USCIS_PUSH_ON,
    heading: "Without an Account",
    says: /USCIS\s+changes\s+one\s+receipt(?:&apos;|'|’)s\s+status[\s\S]{0,120}news\s+about\s+one\s+USCIS\s+receipt\s+block[\s\S]{0,600}receipt\s+number,\s+receipt\s+block\s+and\s+form/,
  },
  {
    name: "USCIS_PUSH_ON (the receipt alerts section)",
    on: USCIS_PUSH_ON,
    heading: "Receipt alerts",
    says: /have\s+your\s+browser\s+notified\s+of\s+a\s+receipt(?:&apos;|'|’)s\s+changes\s+with\s+no\s+email\s+address/,
  },
  {
    name: "USCIS_PUSH_ON (how a receipt's browser notification stops)",
    on: USCIS_PUSH_ON,
    heading: "Without an Account",
    says: /receipt\s+notification\s+stops\s+a\s+year\s+after\s+USCIS\s+decides\s+the\s+case\s+with\s+nothing\s+new/,
  },
  {
    name: "RECEIPT_ALERT_ONE_CLICK (a saved receipt's alert starts at once)",
    on: RECEIPT_ALERT_ONE_CLICK,
    heading: "Receipt alerts",
    says: /signed\s+in\s+with\s+a\s+confirmed\s+address\s+and\s+choose\s+&quot;Email\s+me\s+changes&quot;\s+on\s+a\s+receipt\s+saved\s+on\s+your\s+case,\s+that\s+alert\s+starts\s+at\s+once/,
  },
  {
    name: "OWN_ADDRESS_STARTS_AT_ONCE (a follow at the account's own proved address starts at once)",
    on: OWN_ADDRESS_STARTS_AT_ONCE,
    heading: "Email Alerts Without an Account",
    says: /signed\s+in\s+with\s+a\s+confirmed\s+address\s+and\s+ask\s+to\s+follow\s+something\s+at\s+that\s+same\s+address,\s+it/,
  },
  {
    name: "FIRM_DAY_EMAIL_ON (case updates on, once a day, for a new account that manages cases)",
    on: FIRM_DAY_EMAIL_ON,
    heading: "Information We Collect",
    says: /we\s+email\s+you\s+once\s+a\s+day\s+at\s+most\s+when\s+DOL\s+or\s+USCIS\s+changes\s+a\s+case\s+in\s+your\s+account/,
  },
  {
    name: "ALERT_NEWS_IN_APP (a receipt's change in the app's notifications)",
    on: ALERT_NEWS_IN_APP,
    heading: "Receipt alerts",
    says: /When\s+the\s+receipt\s+is\s+saved\s+on\s+one\s+of\s+your\s+cases,\s+the\s+change\s+also\s+shows\s+in\s+your\s+account(?:&apos;|'|’)s\s+notifications/,
  },
  {
    name: "ALERT_NEWS_IN_APP (a followed block's news in the app's notifications)",
    on: ALERT_NEWS_IN_APP,
    heading: "Email Alerts Without an Account",
    says: /If\s+you(?:&apos;|'|’)re\s+signed\s+in,\s+the\s+news\s+about\s+a\s+receipt\s+block\s+you\s+follow\s+also\s+shows\s+in\s+your\s+account(?:&apos;|'|’)s\s+notifications/,
  },
  {
    name: "FAMILY_CASES_OPEN (what a family-based case keeps)",
    on: FAMILY_CASES_OPEN,
    heading: "Case Data",
    says: /For\s+a\s+family-based\s+case,\s+if\s+you\s+enter\s+them:\s+the\s+family\s+category[\s\S]{0,160}the\s+dates\s+of\s+the\s+I-130\.\s+We\s+use\s+the\s+category\s+only\s+"?\s*\+?\s*"?to\s+name\s+the\s+family\s+visa\s+bulletin\s+line/,
  },
  {
    name: "FAMILY_CASES_OPEN (the I-130's receipt number)",
    on: FAMILY_CASES_OPEN,
    heading: "Case Data",
    says: /USCIS\s+receipt\s+numbers\s+you\s+enter\s+for\s+the\s+I-130,\s+the\s+I-485/,
  },
  {
    name: "WORK_VISA_CASES_OPEN (the H-1B and H-2 kinds and their fields)",
    on: WORK_VISA_CASES_OPEN,
    heading: "Case Data",
    says: phrase(
      "For an H-1B or H-2 case, if you enter them: the labor condition application's or the temporary labor certification's case number and dates",
    ),
  },
  {
    // Off until the owner approves this line: the Case Data list names the dates of the National Visa Center, the
    // DS-260, the interview and the card, but no consulate, visa or entry.
    name: "CONSULAR_DETAILS_OPEN (the consulate, the visa issued and the entry to the US)",
    on: CONSULAR_DETAILS_OPEN,
    heading: "Case Data",
    // Between words: a space, a line break, or a string joined across lines with + (the page's KeepWhole strings).
    says: /The[\s"+]+consulate[\s"+]+handling[\s"+]+your[\s"+]+immigrant[\s"+]+visa,[\s"+]+the[\s"+]+day[\s"+]+the[\s"+]+visa[\s"+]+was[\s"+]+issued[\s"+]+and[\s"+]+the[\s"+]+day[\s"+]+you[\s"+]+entered[\s"+]+the[\s"+]+US,[\s"+]+if[\s"+]+you[\s"+]+enter[\s"+]+them\.[\s"+]+We[\s"+]+use[\s"+]+the[\s"+]+consulate[\s"+]+only[\s"+]+to[\s"+]+estimate[\s"+]+when[\s"+]+your[\s"+]+interview[\s"+]+should[\s"+]+be[\s"+]+scheduled/,
  },
  {
    name: "HOUSEHOLD_OPEN (a family's cases in one view)",
    on: HOUSEHOLD_OPEN,
    heading: "Case Data",
    says: /link\s+them\s+into\s+one\s+family\s+view[\s\S]{0,200}unlinking\s+or\s+deleting\s+a\s+case\s+removes\s+it\s+from\s+the\s+view/,
  },
  {
    // On while the policy's section 2 names it (since Dec 7 2026), word for word as approved.
    name: "CLIENT_LINK_OPEN (a law firm sharing a case with its client's account)",
    on: CLIENT_LINK_OPEN,
    heading: "A Case a Law Firm Shares With You",
    says: new RegExp(
      [
        phrase("If a law firm's account invites you to see a case it keeps for you, we store your email address with the invitation."),
        phrase("Once you accept, you see that case in your own account, read-only, and you can turn on its alerts."),
        phrase("You or the firm can end the link at any time, and ending it removes the case from your account."),
        phrase("The firm sees only that you accepted, unless you choose to show it what your USCIS account says about that case."),
      ]
        .map((r) => r.source)
        .join("[\\s\"+]+"),
    ),
  },
  {
    name: "CALENDAR_FEED_OPEN (a case's private calendar address)",
    on: CALENDAR_FEED_OPEN,
    heading: "11. Google Calendar Integration",
    says: /private\s+calendar\s+address\s+for\s+a\s+case[\s\S]{0,300}isn&apos;t\s+listed\s+or\s+indexed\s+anywhere/,
  },
  {
    // On while the policy's part on Timelines You Share names these steps (since Dec 7 2026).
    name: "NVC_TIMELINE_OPEN (the National Visa Center's steps on a shared timeline)",
    on: NVC_TIMELINE_OPEN,
    heading: "Timelines You Share",
    says: /For[\s"+]+a[\s"+]+case[\s"+]+finishing[\s"+]+abroad:[\s\S]{0,300}documentarily[\s"+]+complete[\s\S]{0,200}for[\s"+]+the[\s"+]+consular[\s"+]+figures/,
  },
  {
    name: "NVC_ROW_OPEN (the National Visa Center's steps on a listed timeline's row)",
    on: NVC_ROW_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "We use them for the consular figures on the site. If you chose to show your timeline in the public lists, its row " +
        "shows these days too, as days from filing, never the dates, and never with your name or a case number.",
    ),
  },
  {
    name: "CASE_LIST_CONTEXT_OPEN (the assistant told of the Cases page's search words, filters and ticked cases)",
    on: CASE_LIST_CONTEXT_OPEN,
    heading: "What Data Is Shared",
    says: phrase("the words in the search box, the filters you picked, and which cases are showing or selected"),
  },
  {
    name: "BIOMETRICS_OUTCOME_OPEN (how biometrics went, on a shared timeline)",
    on: BIOMETRICS_OUTCOME_OPEN,
    heading: "Timelines You Share",
    says: /biometrics[\s"+]+appointment[\s\S]{0,120}reused/,
  },
  {
    name: "STEP_NOTES_OPEN (a post's biometrics or interview held, waived or reused; scripts/lib_reported_cases.py)",
    // A Python switch, on since Dec 25 2026.
    on: true,
    heading: "Posts people share about their own cases",
    says: phrase("and whether biometrics or an interview was held, waived or reused"),
  },
  {
    name: "OPEN in scripts/lib_asylum_posts.py (an asylum case's days, office and outcome, from its owner's posts)",
    // A Python switch. The sentence is on the page before it goes on, so it's held to its words either way.
    on: true,
    heading: "Posts people share about their own cases",
    says: passage(
      "From a post about an asylum case we keep only the I-589's dates, the asylum office and whether it was granted, sent to an immigration judge or denied.",
      "We use them only in the totals that “Timelines You Share” describes, and never list them.",
      10,
    ),
  },
  {
    name: "OPEN in scripts/lib_protection_posts.py (the I-821's and I-821D's days and outcome, for totals alone)",
    // A Python switch, read from its file: on, the policy needs the sentence.
    on: /^OPEN = True$/m.test(readFileSync(join(process.cwd(), "scripts/lib_protection_posts.py"), "utf8")),
    heading: "Posts people share about their own cases",
    says: passage(
      "From a post about TPS or DACA we keep only the I-821's or I-821D's dates and whether it was approved or denied.",
      "We use them only in totals and never list them.",
      10,
    ),
  },
  {
    name: "INTERVIEW_COVERED_OPEN (one interview for the I-130 and the I-485, on a shared timeline)",
    on: INTERVIEW_COVERED_OPEN,
    heading: "Timelines You Share",
    says: phrase("whether the interview was held or waived, and whether one interview covered both the I-130 and the I-485"),
  },
  {
    name: "INTERVIEW_FOR_OPEN (whether one interview saw a whole family, on a shared timeline)",
    on: INTERVIEW_FOR_OPEN,
    heading: "Timelines You Share",
    says: /interview[\s"+]+was[\s"+]+held[\s"+]+or[\s"+]+waived[\s\S]{0,120}whole[\s"+]+family/,
  },
  {
    name: "RFE_DAYS_OPEN (the days of a request for evidence, on a listed timeline's row)",
    on: RFE_DAYS_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "If you add them, each request for evidence USCIS sent you: the form it was on, what it asked for, the days it came and you answered, and how it ended. " +
        "They count in the figures. If you chose to show your timeline in the public lists, its row shows the days too, as days from filing, never the dates.",
    ),
  },
  {
    name: "DENIED_DATES_OPEN (the day USCIS denied an I-140 or I-485, on a shared timeline)",
    on: DENIED_DATES_OPEN,
    heading: "Timelines You Share",
    says: passage("the day USCIS denied your I-140 or I-485", "its row shows the denial too, as days from filing, never the date", 400),
  },
  {
    name: "I130_INTERVIEW_OPEN (an interview on the I-130, on a shared timeline)",
    on: I130_INTERVIEW_OPEN,
    heading: "Timelines You Share",
    says: passage("the day of an interview on your I-130", "its row shows it too, as days from filing, never the date", 400),
  },
  {
    name: "CONSULATE_OPEN (the consulate that has a shared timeline's case)",
    on: CONSULATE_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "For a case finishing abroad, the consulate that has it, if you pick one. We use it for that consulate's figures, each " +
        "over at least five cases. If you chose to show your timeline in the public lists, its row names the consulate only once " +
        "at least five listed timelines name it.",
    ),
  },
  {
    name: "NOID_OPEN (whether a notice on a shared timeline was a request for evidence or one of intent to deny)",
    on: NOID_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "Whether a notice from USCIS was a request for evidence or a notice of intent to deny, if you say so. We count the two " +
        "apart, and if you chose to show your timeline in the public lists, its row says which it was.",
    ),
  },
  {
    name: "INTERVIEW_SCHEDULED_OPEN (the day someone was told their interview was scheduled, on a shared timeline)",
    on: INTERVIEW_SCHEDULED_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "The day USCIS or the consulate told you your interview was scheduled, if you give it. We use it for a figure of how " +
        "much notice people get. If you chose to show your timeline in the public lists, its row shows it too, as days from " +
        "filing, never the date.",
    ),
  },
  {
    name: "CONSULATE_STEPS_OPEN (a 221(g), its reason, the documents sent, the passport back and the entry, on a shared timeline)",
    on: CONSULATE_STEPS_OPEN,
    heading: "Timelines You Share",
    says: passage("the day a consulate put your visa on hold under 221(g) and why", "never with the reason", 700),
  },
  {
    name: "PAPERS_OPEN (OPT, I-539, Supplement J and PERM request dates on a shared timeline)",
    on: PAPERS_OPEN,
    heading: "Timelines You Share",
    says: /papers[\s"+]+beside[\s"+]+your[\s"+]+case:[\s\S]{0,400}request[\s"+]+for[\s"+]+information[\s\S]{0,700}premium[\s"+]+processing/,
  },
  {
    name: "MORE_PAPERS_OPEN (an I-130's evidence request, an I-129F, an O-1 petition, an I-751 and an N-400 on a shared timeline)",
    on: MORE_PAPERS_OPEN,
    heading: "Timelines You Share",
    says: /papers[\s"+]+beside[\s"+]+your[\s"+]+case:[\s\S]{0,600}request[\s"+]+for[\s"+]+evidence[\s"+]+on[\s"+]+the[\s"+]+I-130[\s\S]{0,200}I-129F[\s\S]{0,120}O-1[\s\S]{0,120}I-751[\s\S]{0,120}N-400/,
  },
  {
    name: "STATUS_PAPERS_OPEN (a work permit that rests on asylum, TPS or parole on a shared timeline)",
    on: STATUS_PAPERS_OPEN,
    heading: "Timelines You Share",
    says: /work[\s"+]+permit[\s"+]+that[\s"+]+rests[\s"+]+on[\s"+]+a[\s"+]+pending[\s"+]+asylum[\s"+]+case[\s\S]{0,80}TPS[\s\S]{0,40}parole/,
  },
  {
    name: "WORK_DETAILS_OPEN (the field of work, research or industry, and who filed, on an NIW or EB-1 timeline)",
    on: WORK_DETAILS_OPEN,
    heading: "Timelines You Share",
    says: phrase(
      "On an NIW or EB-1 timeline you may also add your field of work, whether your work is research or industry, and whether you or a lawyer filed. They're optional, shown only in totals, and never with your other dates.",
    ),
  },
  {
    name: "HEARING_DATES_OPEN (an immigration court case's court and hearings)",
    on: HEARING_DATES_OPEN,
    heading: "Case Data",
    // Between words: a space, a line break, or a string joined across lines with + (the page's KeepWhole strings).
    says: /For[\s"+]+an[\s"+]+immigration[\s"+]+court[\s"+]+case,[\s"+]+if[\s"+]+you[\s"+]+enter[\s"+]+them:[\s"+]+the[\s"+]+court,[\s"+]+and[\s"+]+the[\s"+]+date[\s"+]+and[\s"+]+kind[\s"+]+of[\s"+]+each[\s"+]+hearing\.[\s"+]+We[\s"+]+use[\s"+]+them[\s"+]+only[\s"+]+to[\s"+]+remind[\s"+]+you[\s"+]+before[\s"+]+each[\s"+]+hearing[\s"+]+and,[\s"+]+if[\s"+]+you[\s"+]+ask,[\s"+]+to[\s"+]+put[\s"+]+them[\s"+]+on[\s"+]+your[\s"+]+calendar\.[\s"+]+We[\s"+]+never[\s"+]+ask[\s"+]+for[\s"+]+your[\s"+]+A-number,[\s"+]+and[\s"+]+none[\s"+]+of[\s"+]+this[\s"+]+shows[\s"+]+on[\s"+]+any[\s"+]+public[\s"+]+page/,
  },
  {
    name: "APPOINTMENT_SYNC_OPEN (appointments on Google Calendar)",
    on: APPOINTMENT_SYNC_OPEN,
    heading: "11. Google Calendar Integration",
    says: passage(
      "case's, or an H-1B or H-2 case's), and the green card appointments you enter",
      "the dates of appointments you enter (the I-485 fingerprints and interview,",
      900,
    ),
  },
  {
    name: "APPOINTMENT_SYNC_OPEN (how we use it)",
    on: APPOINTMENT_SYNC_OPEN,
    heading: "3. How We Use Your Information",
    says: /Sync\s+deadlines\s+and\s+appointments\s+to\s+your\s+Google\s+Calendar\s+\(if\s+enabled\)/,
  },
  {
    name: "TELEGRAM_ON (alerts as Telegram messages)",
    on: TELEGRAM_ON,
    heading: "Telegram Messages",
    says: /we\s+keep\s+its\s+Telegram\s+chat\s+ID\s+and\s+what\s+you\s+asked\s+to\s+follow\.\s+We\s+also\s+keep\s+the\s+last\s+status\s+or\s+news\s+we\s+told\s+you\s+about\.\s+Telegram\s+also\s+sends\s+us\s+your\s+name\s+and\s+username,\s+which\s+we\s+don(?:&apos;|'|’)t\s+keep[\s\S]{0,400}Send\s+\/stop\s+in\s+the\s+chat\s+to\s+stop\s+every\s+alert\s+there/,
  },
  {
    // The Convex setting TELEGRAM_ACCOUNT_LINK (convex/lib/telegramAccount.ts), off until the owner approves this
    // passage and it's on the page: set it "on" here (vi.stubEnv) to check the page before turning it on in Convex.
    name: "TELEGRAM_ACCOUNT_LINK (a Telegram chat linked to an account: /link, /mine)",
    on: telegramAccountLinkOn(),
    heading: "Telegram Messages",
    says: passage(
      "If you link the chat to your PERM Tracker account (Connect Telegram in Settings, then the one-time code in the chat), we keep which account the chat belongs to and when you linked it.",
      "Send /unlink or /stop in the chat, choose Disconnect in Settings, or delete your account, and the link is deleted.",
    ),
  },
  {
    name: "TELEGRAM_RATINGS_ON (the rating buttons under a Telegram decision)",
    on: TELEGRAM_RATINGS_ON,
    heading: "Telegram Messages",
    says: phrase(
      "A 1 to 5 rating you tap under a decision in Telegram is kept with the kind of alert, the day and the time you tapped, never with your chat ID, name or case.",
    ),
  },
  {
    name: "TELEGRAM_DAILY_ON (the bot's evening message, /daily)",
    on: TELEGRAM_DAILY_ON,
    heading: "Telegram Messages",
    says: /Send\s+\/daily\s+and\s+the\s+bot\s+sends\s+the\s+day&apos;s\s+figures\s+each\s+evening,\s+the\s+parts\s+you\s+choose,\s+until\s+you\s+send\s+\/daily\s+off\s+or\s+\/stop\./,
  },
  {
    name: "MATCH_CHANNELS_ON (a browser notification for a PERM that may follow a wage request)",
    on: MATCH_CHANNELS_ON,
    heading: "Without an Account",
    says: passage(
      "or when a PERM case appears that may follow a wage request you watch.",
      "and for a wage request the PERM cases we've told you about)",
      300,
    ),
  },
  {
    name: "MATCH_CHANNELS_ON (a wage request's browser notification outlives the decision)",
    on: MATCH_CHANNELS_ON,
    heading: "Without an Account",
    says: phrase(
      "A case notification also stops when DOL decides the case, except a wage request's, which keeps looking for the PERM case that may follow it until the wage determination expires.",
    ),
  },
  {
    name: "MATCH_CHANNELS_ON (a Telegram message for a PERM that may follow a wage request, and how long it looks)",
    on: MATCH_CHANNELS_ON,
    heading: "Telegram Messages",
    says: passage(
      "For a wage request it follows, it also tells you about a PERM case that may follow it.",
      "A case's alerts stop when DOL decides the case, except a wage request's, which keeps looking for the PERM case that may follow it until the wage determination expires.",
    ),
  },
  {
    name: "SEASONAL_MATCHES_OPEN (the application that may follow an H-2B or CW-1 wage request or an H-2A job order)",
    on: SEASONAL_MATCHES_OPEN,
    heading: "Email Alerts Without an Account",
    says: passage("If you follow an H-2B or CW-1 wage request or an H-2A job order,", "so you aren't told twice", 400),
  },
  {
    name: "SEASONAL_MATCHES_OPEN (how long a browser notification looks for it)",
    on: SEASONAL_MATCHES_OPEN,
    heading: "Without an Account",
    says: phrase("An H-2B or CW-1 wage request's keeps looking for the application that may follow it for up to a year, and a job order's for 90 days"),
  },
  {
    name: "SEASONAL_MATCHES_OPEN (how long a Telegram follow looks for it)",
    on: SEASONAL_MATCHES_OPEN,
    heading: "Telegram Messages",
    says: phrase("An H-2B or CW-1 wage request's keeps looking for the application that may follow it for up to a year, and a job order's for 90 days"),
  },
  {
    name: "RECEIPT_DATE_ALERT_OPEN (an email when USCIS puts a new date on the same status)",
    on: RECEIPT_DATE_ALERT_OPEN,
    heading: "Receipt alerts",
    says: passage("or puts a newer date on the same status", "the newest date USCIS prints under that status", 2400),
  },
  {
    name: "QUEUE_CHANNELS_ON (a browser notification when DOL's queue reaches a month)",
    on: QUEUE_CHANNELS_ON,
    heading: "Without an Account",
    says: passage("It can also tell you when DOL's queue reaches the month you filed,", "bulletin line, filing month or employer,", 400),
  },
  {
    name: "QUEUE_CHANNELS_ON (a Telegram message when DOL's queue reaches a month)",
    on: QUEUE_CHANNELS_ON,
    heading: "Telegram Messages",
    says: phrase("one visa bulletin line, the month DOL's queue reaches, a USCIS form and the month you filed it, or one employer's PERM cases."),
  },
  {
    name: "EMPLOYER_CHANNELS_ON (a browser notification when DOL moves one employer's cases)",
    on: EMPLOYER_CHANNELS_ON,
    heading: "Without an Account",
    says: passage("when DOL moves cases for one employer,", "bulletin line, filing month or employer,", 400),
  },
  {
    name: "EMPLOYER_CHANNELS_ON (a Telegram message when DOL moves one employer's cases)",
    on: EMPLOYER_CHANNELS_ON,
    heading: "Telegram Messages",
    says: phrase("the month DOL's queue reaches, a USCIS form and the month you filed it, or one employer's PERM cases."),
  },
  {
    name: "TELEGRAM_ON (Telegram among the services)",
    on: TELEGRAM_ON,
    heading: "Third-Party Services",
    says: /<strong>Telegram:<\/strong>\s+delivers\s+the\s+alerts\s+you\s+ask\s+for\s+in\s+Telegram/,
  },
  {
    name: "GA4_COUNTS_OPEN (a new account and an alert, counted in Google Analytics)",
    on: GA4_COUNTS_OPEN,
    heading: "Product Analytics",
    says: phrase("We also tell Google Analytics when a visit ends in a new account or an alert, never whose or for which case."),
  },
  {
    name: "LATER_DATES_COUNTED (a saved case's steps after the I-140 in the public figures)",
    on: LATER_DATES_COUNTED,
    heading: "Your Cases in the Public Figures",
    says: phrase("the day of each step, such as filed, biometrics, interview and decided"),
  },
  {
    name: "RECEIPT_LOOKUP_API_OPEN (one receipt number's last status, by the API and an assistant with a key)",
    // Set in the site's environment (src/lib/api/receiptLookupOpen.ts), so the text stays whatever it says.
    on: true,
    heading: "Our sample of USCIS cases",
    says: passage(
      "Someone with a key to our API, or an AI assistant connected with a key or to an account, can ask the same about one receipt number at a time.",
      "We don't keep the number asked about, and asking doesn't add it to our sample.",
      400,
    ),
  },
  {
    name: "CONNECTOR_SIGN_IN_OPEN (an AI app connected to an account)",
    // Set in Convex's environment (convex/lib/connectorOpen.ts), so the text stays whatever it says.
    on: true,
    heading: "API Keys",
    says: passage(
      "If you connect an AI app to your account, such as ChatGPT or Claude, we keep which app it is and when you connected it.",
      "The record goes when you remove the app in Settings, after 60 days without use, or when you delete your account",
      600,
    ),
  },
  {
    name: "RECEIPT_LAST_STATUS_SHOWN",
    on: RECEIPT_LAST_STATUS_SHOWN,
    heading: "Our sample of USCIS cases",
    says: /the lookup shows the last status we\s+saw for it and the day we saw it/,
  },
];

describe("a switch is on only while the Privacy Policy describes it", () => {
  for (const s of SWITCHES) {
    it(`${s.name} has its policy text when on`, () => {
      if (!s.on) return;
      expect(POLICY, `${s.name} is on, so the policy needs "${s.heading}"`).toContain(s.heading);
      expect(POLICY).toMatch(s.says);
    });
  }

  it("the later dates count only under a policy version people are asked to accept", () => {
    if (!LATER_DATES_COUNTED) return;
    expect(POLICY_CONSENT_VERSION >= LATER_DATES_VERSION, "POLICY_CONSENT_VERSION moves to LATER_DATES_VERSION").toBe(true);
    expect(POLICY_CHANGE_SUMMARIES[LATER_DATES_VERSION], "the version says what changed").toMatch(/I-485/);
  });

  it("a saved asylum case fills the share form under the approved sentence, on each of the three lines that hold its facts", () => {
    expect(ASYLUM_FROM_CASE_LINE).toBe(
      "If you choose to share an asylum timeline, we copy the ones you pick into its form for you to check, and nothing is shared until you press Save",
    );
    // Printed with the switch, so neither goes live without the other.
    expect(POLICY).toContain('const SHARED_PICKS = ASYLUM_FROM_CASE_OPEN ? `. ${ASYLUM_FROM_CASE_LINE}` : "";');
    const items = POLICY.split("<li>").filter((li) => li.includes("+ SHARED_PICKS}"));
    expect(items).toHaveLength(3);
    for (const [i, first] of ["For an asylum case, if you enter them: the day your I-589 was filed", "If you enter them: the day of your fingerprint appointment on an asylum case", "How a case was decided, if you enter it: for an asylum case"].entries()) {
      expect(items[i]).toMatch(phrase(first));
    }
  });

  it("the search words the policy names match the code's cap", async () => {
    const { SEARCH_MISS_MAX } = await import("@/lib/funnelEvents");
    expect(POLICY).toContain(`(up to ${SEARCH_MISS_MAX} characters)`);
  });
});

describe("the Chrome extension's lines, printed from one place", () => {
  const EXTENSION_PAGE = readFileSync(join(process.cwd(), "src/app/(site)/(public)/extension/page.tsx"), "utf8");
  const part = POLICY.slice(POLICY.indexOf('id="chrome-extension"'), POLICY.indexOf('id="how-we-use-your-information"'));

  it("has its own part in section 2, printing both lines", () => {
    expect(POLICY.indexOf('id="chrome-extension"')).toBeGreaterThan(POLICY.indexOf('id="information-we-collect"'));
    expect(part).toContain("{EXTENSION_TOKEN_PRIVACY_LINE}");
    expect(part).toContain("{USCIS_READING_PRIVACY_LINE}");
    expect(part).toContain('href="/extension#privacy"');
  });

  it("VISA_STATUS_READING is on only while the policy and /extension#privacy carry its line", () => {
    if (!VISA_STATUS_READING) return;
    expect(/VISA_READING_PRIVACY_LINE/.test(POLICY) || phrase(VISA_READING_PRIVACY_LINE).test(POLICY)).toBe(true);
    expect(EXTENSION_PAGE).toContain("VISA_READING_PRIVACY_LINE");
  });

  it("USCIS_READING_ENABLED is on only while the policy and /extension#privacy carry the reading line", () => {
    if (!USCIS_READING_ENABLED) return;
    expect(USCIS_READING_PRIVACY_LINE).toMatch(/^If you turn on USCIS account reading in our Chrome extension, it reads the case information/);
    expect(USCIS_READING_PRIVACY_LINE).toContain("It never sees or stores your password, and it never signs in for you.");
    expect(USCIS_READING_PRIVACY_LINE).toContain("after removing your name, A-Number, date of birth, address and other identifying details in your browser");
    expect(USCIS_READING_PRIVACY_LINE).toContain("the dates and times USCIS updated each case");
    expect(USCIS_READING_PRIVACY_LINE).toContain("including updates USCIS makes without a new notice, and discard the rest");
    expect(EXTENSION_PAGE).toContain('["Your USCIS account", USCIS_READING_PRIVACY_LINE]');
  });

  it("/extension#privacy carries the sign-in token line, with the lifetime the code keeps", () => {
    expect(EXTENSION_TOKEN_PRIVACY_LINE).toContain(`until you sign out or ${SESSION_DAYS} days pass.`);
    expect(EXTENSION_TOKEN_PRIVACY_LINE).toMatch(/its SHA-256 hash\), the extension it went to and when it stops, until you sign out or 180 days pass\.$/);
    expect(EXTENSION_PAGE).toContain("${EXTENSION_TOKEN_PRIVACY_LINE}");
  });
});

describe("the pages the policy keeps out of search engines", () => {
  it("a block's list of numbers is noindex", () => {
    const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/uscis-receipt-blocks/[block]/numbers/page.tsx"), "utf8");
    expect(page).toMatch(/robots: \{ index: false, follow: true \}/);
  });

  // The headers and the page's own tag are checked whole in src/app/__tests__/receipt-search-noindex.test.ts and
  // MasterSearch.test.tsx; here, that each is still there.
  it("a search that lists receipts is noindex, by its address, its page and its answers", () => {
    const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
    expect(read("next.config.ts")).toMatch(/\.\.\.RECEIPT_SEARCH_KEYS\.map\(\(has\) => \(\{\s+source: "\/case-search"/);
    expect(read("src/components/search/MasterSearch.tsx")).toContain('{readsReceipts || caseKind ? <meta name="robots" content="noindex, follow" /> : null}');
    expect(read("src/app/api/search/route.ts")).toContain('tablesFor(query).includes("uscis_receipts") ? { "X-Robots-Tag": "noindex" } : {}');
  });
});

describe("the case details the Privacy Policy names (Dec 9 2026)", () => {
  // The schema keeps these fields; the page must name each before anyone can save one.
  it.each([
    ["an asylum case", passage("For an asylum case, if you enter them: the day your I-589 was filed", "remind you before your interview")],
    ["the I-485 field office", phrase("The USCIS field office handling your I-485")],
    ["the NVC case number", passage("Your National Visa Center case number", "We never look it up anywhere")],
  ])("names %s", (_name, says) => {
    expect(POLICY).toMatch(says);
  });
});
