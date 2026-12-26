/**
 * What the morning's notices about a person's own case are called and say (./caseNotices.ts has the rules). Kept apart
 * from the rules so the reminder's own helpers import none of them. Each reads whole without a date: a notice is news or
 * something to do now, never a deadline with a day.
 */
import { ENTER_ON_VISA } from "../../src/lib/afterVisa";

export const CASE_NOTICE_TYPES = ["visa_issued_next", "travel_ban_added", "travel_ban_removed", "interviews_again"] as const;
export type CaseNoticeType = (typeof CASE_NOTICE_TYPES)[number];

interface NoticeWords {
  /** The notification's title and the email row's name. */
  label: string;
  /** After "For <the case>,". */
  news: string;
  /** What to do about it, or what it rests on. */
  note: string;
  /** The email's inbox preview when it holds nothing else. */
  preview: string;
  /** News rather than a reminder: an address with product updates off never gets it. */
  isNews: boolean;
}

const BAN_READ_FROM = "We read it from your country of citizenship if the case has one, and from your country of birth if not.";

export const CASE_NOTICE_WORDS: Record<CaseNoticeType, NoticeWords> = {
  visa_issued_next: {
    label: "Before you travel on your immigrant visa",
    news: "the immigrant visa has been issued",
    note: `${ENTER_ON_VISA} Once you've entered, add the day to your case and these reminders stop.`,
    preview: "USCIS's immigrant fee, and the last day on your visa",
    isNews: false,
  },
  travel_ban_added: {
    label: "A travel proclamation now lists your country",
    news: "a presidential proclamation now restricts visas for people from the country saved on it",
    note: `It goes by nationality and has exceptions, so read who it covers and from which day. ${BAN_READ_FROM}`,
    preview: "A presidential proclamation changed which countries it restricts visas for",
    isNews: true,
  },
  travel_ban_removed: {
    label: "A travel proclamation no longer lists your country",
    news: "the presidential proclamation that restricts visas no longer lists the country saved on it",
    note: `Read the new proclamation for the day the change takes effect. ${BAN_READ_FROM}`,
    preview: "A presidential proclamation changed which countries it restricts visas for",
    isNews: true,
  },
  interviews_again: {
    label: "People report interviews at your consulate again",
    news: "people report immigrant visa interviews at its consulate again",
    note: "These are people's own reports, unchecked: State publishes no list of the consulates that have restarted. Your own interview day still comes from the National Visa Center or the consulate.",
    preview: "From people's own reports. State publishes no list of its own.",
    isNews: true,
  },
};

export const isCaseNoticeType = (t: string | undefined): t is CaseNoticeType => (CASE_NOTICE_TYPES as readonly (string | undefined)[]).includes(t);

/** The notice an email row is, by the name it's shown under; null for any other row. */
export const caseNoticeOfLabel = (label: string): CaseNoticeType | null => CASE_NOTICE_TYPES.find((t) => CASE_NOTICE_WORDS[t].label === label) ?? null;
