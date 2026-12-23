import type { SavedFactUse } from "@convex/lib/savedFactUses";

/**
 * The words for each new use of saved facts (convex/lib/savedFactUses.ts): the question put once inside its feature,
 * the line that says what it takes, and the switch's name in Settings.
 */
export const SAVED_FACT_WORDS: Readonly<Record<SavedFactUse, { question: string; how: string; setting: string }>> = {
  opt: {
    question: "Email me before my OPT dates?",
    how: "We'd use the OPT dates you've saved for reminders and for any calendar you've connected.",
    setting: "OPT dates in reminders and calendars",
  },
  n400: {
    question: "Remind me before the first day I can file the N-400?",
    how: "We'd use the green card dates you've saved for reminders and for any calendar you've connected.",
    setting: "First day to file the N-400 in reminders and calendars",
  },
  inquiry: {
    question: "Email me when I can ask USCIS about a late case?",
    how: "We'd compare the receipt date with the date USCIS posts.",
    setting: "An email when you can ask USCIS about a late case",
  },
  firmName: {
    question: "Show your firm's name on the cases you share?",
    how: "Your clients would see the name from your firm's page.",
    setting: "Your firm's name on cases you share",
  },
  sharedVisa: {
    question: "Show whether a visa number is available on the cases you share?",
    how: "We'd work it out from the country of birth on each case, and never show the country.",
    setting: "Whether a visa number is available, on cases you share",
  },
  roadDays: {
    question: "Remind you before the dates on this case?",
    how: "We'd use the dates you've saved on a DACA, TPS or asylum case. Reminders come by email and in your notifications, and never go on a calendar outside this site.",
    setting: "Reminders of DACA, TPS and asylum dates",
  },
};
